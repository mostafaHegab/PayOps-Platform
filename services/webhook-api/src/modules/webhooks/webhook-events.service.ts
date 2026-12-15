import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository, decodeCursor, encodeCursor } from '@payops/common';
import type { Repository, SelectQueryBuilder } from 'typeorm';
import {
  type DailyWebhookEventsDto,
  type DailyWebhookEventsQueryDto,
  DEFAULT_PAGE_SIZE,
  type ListWebhookEventsQueryDto,
  type ListWebhookEventsResponseDto,
  type WebhookEventDetailDto,
  type WebhookEventFiltersDto,
  type WebhookEventStatsDto,
  type WebhookEventSummaryDto,
} from './dto';
import { WebhookEventEntity } from './entities';
import { WebhookStatus } from './enums';

/**
 * Read side of webhook_events, for operations staff. Separate from WebhooksService so the
 * ingestion path stays small. Read-only: never writes, so it can later move to a replica.
 */
@Injectable()
export class WebhookEventsService {
  /** @param webhookEvents Repository for the webhook_events table. */
  constructor(
    @InjectRepository(WebhookEventEntity)
    private readonly webhookEvents: Repository<WebhookEventEntity>,
  ) {}

  /**
   * Lists events newest first, one page at a time, with keyset (cursor) pagination.
   *
   * Order is (received_at DESC, id DESC): id breaks ties between events stored in the same
   * microsecond, so the order is total and no row can fall between two pages. The next page
   * is "rows that sort after the last one", a row-value comparison
   * `(received_at, id) < (cursor's received_at, cursor's id)` served by the
   * (received_at, id) index, so every page costs the same however deep it is. New events
   * arrive at the top and don't shift later pages, unlike OFFSET.
   *
   * The cursor holds only the last row's id; its received_at is looked up in SQL, not sent
   * through JavaScript: a JS Date keeps milliseconds, Postgres keeps microseconds, so a
   * round-trip would truncate it and could skip rows stored within the same millisecond.
   *
   * One extra row is fetched to tell whether another page exists without a COUNT.
   *
   * @param query Validated filters, page size and cursor.
   * @returns The page and the cursor for the next one (null on the last page).
   * @throws BadRequestException when the cursor is malformed or points at no event.
   */
  async list(query: ListWebhookEventsQueryDto): Promise<ListWebhookEventsResponseDto> {
    const limit = query.limit ?? DEFAULT_PAGE_SIZE;
    const cursorId = query.cursor === undefined ? undefined : decodeCursor(query.cursor);

    const qb = this.webhookEvents
      .createQueryBuilder('e')
      // Everything but metadata: unbounded JSON that the list doesn't need.
      .select([
        'e.id',
        'e.provider',
        'e.eventId',
        'e.merchantId',
        'e.transactionId',
        'e.operation',
        'e.status',
        'e.amountMinor',
        'e.currency',
        'e.merchantOrderId',
        'e.occurredAt',
        'e.source',
        'e.receivedAt',
      ])
      .orderBy('e.receivedAt', 'DESC')
      .addOrderBy('e.id', 'DESC')
      .limit(limit + 1);

    applyFilters(qb, query);
    if (cursorId !== undefined) {
      qb.andWhere(
        '(e.receivedAt, e.id) < (SELECT c.received_at, c.id FROM webhook_events c WHERE c.id = :cursorId)',
        { cursorId },
      );
    }

    const rows = await qb.getMany();

    // An unknown cursor makes the subquery return nothing, so the comparison is NULL and the
    // page is empty, which would look like "no more events". Tell the client instead.
    if (rows.length === 0 && cursorId !== undefined) {
      const exists = await this.webhookEvents.existsBy({ id: cursorId });
      if (!exists) {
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
   * Counts the events matching the filters, per status, in one query. Counting reads every
   * matching row, so its cost grows with the range: the (received_at, id) index limits it to
   * the requested dates, but without dates it scans the whole table.
   *
   * @param filters Validated filters, the same as the list's.
   * @returns The total and the count of each status (0 when there are none).
   */
  async stats(filters: WebhookEventFiltersDto): Promise<WebhookEventStatsDto> {
    const qb = this.webhookEvents
      .createQueryBuilder('e')
      .select('e.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .groupBy('e.status');
    applyFilters(qb, filters);
    // pg returns COUNT (a bigint) as a string.
    const rows = await qb.getRawMany<{ status: WebhookStatus; count: string }>();

    // A status without events has no row.
    const countOf = (status: WebhookStatus): number =>
      Number(rows.find((row) => row.status === status)?.count ?? 0);
    const succeeded = countOf(WebhookStatus.Succeeded);
    const failed = countOf(WebhookStatus.Failed);
    const pending = countOf(WebhookStatus.Pending);
    return { total: succeeded + failed + pending, succeeded, failed, pending };
  }

  /**
   * Counts the events matching the filters per day, oldest first. Like the statistics, it
   * reads every matching row, so its cost grows with the range.
   *
   * @param query Validated filters and the time zone whose midnight starts a day.
   * @returns One entry per day that has any.
   */
  async daily(query: DailyWebhookEventsQueryDto): Promise<DailyWebhookEventsDto[]> {
    const qb = this.webhookEvents
      .createQueryBuilder('e')
      // AT TIME ZONE gives the local time there, so a day is cut at that zone's midnight, also
      // when its clocks change. As text: a JS Date would move it back to another time zone.
      .select(`to_char(e.receivedAt AT TIME ZONE :timeZone, 'YYYY-MM-DD')`, 'day')
      .addSelect('COUNT(*)', 'count')
      .setParameter('timeZone', query.timeZone)
      .groupBy('day')
      .orderBy('day');
    applyFilters(qb, query);
    const rows = await qb.getRawMany<{ day: string; count: string }>();
    return rows.map((row) => ({ day: row.day, count: Number(row.count) }));
  }

  /**
   * Returns one event with its metadata.
   *
   * @param id The event's `id` (UUID), not the provider's `eventId`.
   * @returns The event.
   * @throws NotFoundException when no event has this id.
   */
  async findById(id: string): Promise<WebhookEventDetailDto> {
    const row = await this.webhookEvents.findOneBy({ id });
    if (!row) {
      throw new NotFoundException('Webhook event not found');
    }
    return { ...this.toSummary(row), metadata: row.metadata };
  }

  /**
   * Maps an entity to the response shape, field by field, so a column added to the entity
   * is never exposed by accident.
   *
   * @param row Entity loaded with at least the summary columns.
   * @returns The summary DTO.
   */
  private toSummary(row: WebhookEventEntity): WebhookEventSummaryDto {
    return {
      id: row.id,
      provider: row.provider,
      eventId: row.eventId,
      merchantId: row.merchantId,
      transactionId: row.transactionId,
      operation: row.operation,
      status: row.status,
      amountMinor: row.amountMinor,
      currency: row.currency,
      merchantOrderId: row.merchantOrderId,
      occurredAt: row.occurredAt,
      source: row.source,
      receivedAt: row.receivedAt,
    };
  }
}

/**
 * Adds the filters that are set to a query on webhook_events, aliased `e`. Shared by the list
 * and the statistics, so both always describe the same events.
 *
 * @param qb The query to add WHERE conditions to.
 * @param filters Validated filters.
 */
function applyFilters(
  qb: SelectQueryBuilder<WebhookEventEntity>,
  filters: WebhookEventFiltersDto,
): void {
  // Parameters, never string concatenation: values come from the query string.
  if (filters.provider !== undefined) {
    qb.andWhere('e.provider = :provider', { provider: filters.provider });
  }
  if (filters.merchantId !== undefined) {
    qb.andWhere('e.merchantId = :merchantId', { merchantId: filters.merchantId });
  }
  if (filters.transactionId !== undefined) {
    qb.andWhere('e.transactionId = :transactionId', { transactionId: filters.transactionId });
  }
  if (filters.operation !== undefined) {
    qb.andWhere('e.operation = :operation', { operation: filters.operation });
  }
  if (filters.status !== undefined) {
    qb.andWhere('e.status = :status', { status: filters.status });
  }
  if (filters.source !== undefined) {
    qb.andWhere('e.source = :source', { source: filters.source });
  }
  if (filters.receivedFrom !== undefined) {
    qb.andWhere('e.receivedAt >= :receivedFrom', { receivedFrom: new Date(filters.receivedFrom) });
  }
  if (filters.receivedTo !== undefined) {
    qb.andWhere('e.receivedAt < :receivedTo', { receivedTo: new Date(filters.receivedTo) });
  }
}
