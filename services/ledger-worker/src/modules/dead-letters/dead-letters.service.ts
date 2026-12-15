import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository, RabbitmqService, decodeCursor, encodeCursor } from '@payops/common';
import type { Repository, SelectQueryBuilder } from 'typeorm';
import {
  DEFAULT_PAGE_SIZE,
  type DeadLetterFiltersDto,
  type DeadLetterStatsDto,
  type FailedMessageDetailDto,
  type FailedMessageSummaryDto,
  type ListDeadLettersQueryDto,
  type ListDeadLettersResponseDto,
  type RequeueDeadLetterResponseDto,
} from './dto';
import { REQUEUED_FROM_HEADER } from '../webhook-events/message-failures';
import { FailedMessageEntity } from './entities';
import { FailedMessageStatus } from './enums';

/** Raw row returned by the requeue UPDATE's RETURNING clause (column names). */
interface RequeuedRow {
  source_queue: string;
  message_id: string | null;
  headers: Record<string, unknown>;
  body: string;
}

/**
 * Dead letters for operations staff: list, inspect, send back for another attempt, delete.
 * DeadLettersConsumer fills the table.
 */
@Injectable()
export class DeadLettersService {
  private readonly logger = new Logger(DeadLettersService.name);

  /**
   * @param failedMessages Repository for failed_messages.
   * @param rabbitmq Shared publisher (global RabbitmqModule).
   */
  constructor(
    @InjectRepository(FailedMessageEntity)
    private readonly failedMessages: Repository<FailedMessageEntity>,
    private readonly rabbitmq: RabbitmqService,
  ) {}

  /**
   * Lists dead letters newest first, with keyset (cursor) pagination over
   * (dead_lettered_at DESC, id DESC); the cursor's timestamp is looked up in SQL.
   *
   * @param query Validated filters, page size and cursor.
   * @returns The page and the cursor for the next one (null on the last page).
   * @throws BadRequestException when the cursor is malformed or points at nothing.
   */
  async list(query: ListDeadLettersQueryDto): Promise<ListDeadLettersResponseDto> {
    const limit = query.limit ?? DEFAULT_PAGE_SIZE;
    const cursorId = query.cursor === undefined ? undefined : decodeCursor(query.cursor);

    const qb = this.failedMessages
      .createQueryBuilder('f')
      // Everything but headers and body, which can be large.
      .select([
        'f.id',
        'f.sourceQueue',
        'f.messageId',
        'f.reason',
        'f.lastError',
        'f.attempts',
        'f.status',
        'f.deadLetteredAt',
        'f.requeuedAt',
      ])
      .orderBy('f.deadLetteredAt', 'DESC')
      .addOrderBy('f.id', 'DESC')
      .limit(limit + 1);
    applyFilters(qb, query);
    if (cursorId !== undefined) {
      qb.andWhere(
        '(f.deadLetteredAt, f.id) < (SELECT c.dead_lettered_at, c.id FROM failed_messages c WHERE c.id = :cursorId)',
        { cursorId },
      );
    }

    const rows = await qb.getMany();
    if (rows.length === 0 && cursorId !== undefined) {
      if (!(await this.failedMessages.existsBy({ id: cursorId }))) {
        throw new BadRequestException('Invalid cursor');
      }
    }

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const last = page.at(-1);
    return {
      items: page.map((row) => this.toSummary(row)),
      nextCursor: hasMore && last ? encodeCursor(last.id) : null,
    };
  }

  /**
   * Counts the dead letters matching the filters, per status.
   *
   * @param filters Validated filters, the same as the list's.
   * @returns The counts; `total` is the sum of the others.
   */
  async stats(filters: DeadLetterFiltersDto): Promise<DeadLetterStatsDto> {
    const qb = this.failedMessages
      .createQueryBuilder('f')
      .select('f.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .groupBy('f.status');
    applyFilters(qb, filters);
    // pg returns COUNT as a string. A status without rows isn't in the result at all.
    const rows = await qb.getRawMany<{ status: FailedMessageStatus; count: string }>();
    const countOf = (status: FailedMessageStatus) =>
      Number(rows.find((row) => row.status === status)?.count ?? 0);
    const pending = countOf(FailedMessageStatus.Pending);
    const requeued = countOf(FailedMessageStatus.Requeued);
    return { total: pending + requeued, pending, requeued };
  }

  /**
   * Returns one dead letter with its headers and body.
   *
   * @param id The dead letter's id.
   * @returns The dead letter.
   * @throws NotFoundException when there is none with this id.
   */
  async findById(id: string): Promise<FailedMessageDetailDto> {
    const row = await this.failedMessages.findOneBy({ id });
    if (!row) {
      throw new NotFoundException('Dead letter not found');
    }
    return { ...this.toSummary(row), headers: row.headers, body: row.body };
  }

  /**
   * Sends a pending dead letter back to the queue it failed in, for another attempt (after
   * the cause is fixed: a bug deployed, the database back). The copy keeps its message id, so
   * the consumer's inbox still deduplicates it, and has no x-retry-attempt header, so it gets
   * a full set of attempts again. If it fails again, it comes back as a new dead letter.
   *
   * Exactly once per dead letter, even with concurrent requests: the UPDATE ... WHERE
   * status = 'pending' locks the row, so a second request waits, then finds it requeued (0
   * rows) and gets 409. The publish happens inside the transaction and the status change
   * commits only after the broker confirms; if the commit then fails, the row stays pending
   * and a second requeue publishes a duplicate, which the inbox drops.
   *
   * @param id The dead letter's id.
   * @param correlationId The ops request's x-correlation-id, used when the message has none.
   * @returns The new status and the queue it went to.
   * @throws NotFoundException when there is no dead letter with this id.
   * @throws ConflictException when it was already requeued.
   * @throws UnprocessableEntityException when its body isn't JSON (it would fail again).
   * @throws Whatever the database or broker throws; nothing is changed then.
   */
  async requeue(id: string, correlationId: string): Promise<RequeueDeadLetterResponseDto> {
    return this.failedMessages.manager.transaction(async (manager) => {
      // Plain SQL: TypeORM's .returning() on an UPDATE matches entity property names and
      // silently drops snake_case columns. The transaction's QueryRunner (always set inside
      // manager.transaction) can return a structured QueryResult, whose `records` are the
      // RETURNING rows for any command.
      const runner = manager.queryRunner;
      if (!runner) {
        throw new Error('requeue must run inside a transaction');
      }
      const result = await runner.query(
        `UPDATE failed_messages SET status = $2, requeued_at = now()
          WHERE id = $1 AND status = $3
          RETURNING source_queue, message_id, headers, body`,
        [id, FailedMessageStatus.Requeued, FailedMessageStatus.Pending],
        true,
      );
      const [row] = result.records as RequeuedRow[];
      if (!row) {
        if (await manager.existsBy(FailedMessageEntity, { id })) {
          throw new ConflictException('This dead letter was already requeued');
        }
        throw new NotFoundException('Dead letter not found');
      }

      let body: unknown;
      try {
        body = JSON.parse(row.body);
      } catch {
        // Throwing rolls the status change back.
        throw new UnprocessableEntityException(
          'The body is not JSON, so the consumer would reject it again',
        );
      }

      const original = row.headers['x-correlation-id'];
      await this.rabbitmq.publish('', row.source_queue, body, {
        messageId: row.message_id ?? undefined,
        headers: {
          // The original id ties the retry to the webhook that started it.
          'x-correlation-id': typeof original === 'string' ? original : correlationId,
          [REQUEUED_FROM_HEADER]: id,
        },
      });
      this.logger.log(
        { failed_message_id: id, message_id: row.message_id, queue: row.source_queue },
        'dead letter requeued',
      );
      return { id, status: FailedMessageStatus.Requeued, queue: row.source_queue };
    });
  }

  /**
   * Deletes a dead letter for good, pending or requeued. The log line is all that remains.
   *
   * Safe next to a concurrent requeue: both need the row's lock. If the requeue is first, the
   * message is already back in its queue and only the record goes; if the delete is first, the
   * requeue finds no row and answers 404.
   *
   * @param id The dead letter's id.
   * @throws NotFoundException when there is none with this id.
   */
  async delete(id: string): Promise<void> {
    const result = await this.failedMessages
      .createQueryBuilder()
      .delete()
      .where('id = :id', { id })
      .returning('message_id, status')
      .execute();
    const [row] = result.raw as { message_id: string | null; status: FailedMessageStatus }[];
    if (!row) {
      throw new NotFoundException('Dead letter not found');
    }
    this.logger.warn(
      { failed_message_id: id, message_id: row.message_id, status: row.status },
      'dead letter deleted',
    );
  }

  /**
   * Maps an entity to the summary shape, field by field.
   *
   * @param row The entity (at least the summary columns).
   * @returns The summary DTO.
   */
  private toSummary(row: FailedMessageEntity): FailedMessageSummaryDto {
    return {
      id: row.id,
      sourceQueue: row.sourceQueue,
      messageId: row.messageId,
      reason: row.reason,
      lastError: row.lastError,
      attempts: row.attempts,
      status: row.status,
      deadLetteredAt: row.deadLetteredAt,
      requeuedAt: row.requeuedAt,
    };
  }
}

/**
 * Adds the filters that are set to a query on failed_messages, aliased `f`. Shared by the
 * list and the statistics, so both always describe the same messages.
 *
 * @param qb The query to add WHERE conditions to.
 * @param filters Validated filters.
 */
function applyFilters(
  qb: SelectQueryBuilder<FailedMessageEntity>,
  filters: DeadLetterFiltersDto,
): void {
  if (filters.status !== undefined) {
    qb.andWhere('f.status = :status', { status: filters.status });
  }
  if (filters.messageId !== undefined) {
    qb.andWhere('f.messageId = :messageId', { messageId: filters.messageId });
  }
  if (filters.deadLetteredFrom !== undefined) {
    qb.andWhere('f.deadLetteredAt >= :from', { from: new Date(filters.deadLetteredFrom) });
  }
  if (filters.deadLetteredTo !== undefined) {
    qb.andWhere('f.deadLetteredAt < :to', { to: new Date(filters.deadLetteredTo) });
  }
}
