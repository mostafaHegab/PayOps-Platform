import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@payops/common';
import { isUUID } from 'class-validator';
import type { Repository } from 'typeorm';
import {
  DEFAULT_PAGE_SIZE,
  type ListWebhookEventsQueryDto,
  type ListWebhookEventsResponseDto,
  type WebhookEventDetailDto,
  type WebhookEventSummaryDto,
} from './dto';
import { WebhookEventEntity } from './entities';

/**
 * Turns an event id into an opaque page cursor. Opaque so clients treat it as a token, not
 * an id they build themselves, and so its contents can change later without an API change.
 *
 * @param id `id` of the last event on the page.
 * @returns base64url string, safe in a query string without escaping.
 */
export function encodeCursor(id: string): string {
  return Buffer.from(id, 'utf8').toString('base64url');
}

/**
 * Reverses encodeCursor.
 *
 * @param cursor Value of the `cursor` query parameter.
 * @returns The event id it points at.
 * @throws BadRequestException when the cursor doesn't decode to a UUID.
 */
export function decodeCursor(cursor: string): string {
  const id = Buffer.from(cursor, 'base64url').toString('utf8');
  if (!isUUID(id)) {
    throw new BadRequestException('Invalid cursor');
  }
  return id;
}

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

    // Parameters, never string concatenation: values come from the query string.
    if (query.provider !== undefined) {
      qb.andWhere('e.provider = :provider', { provider: query.provider });
    }
    if (query.merchantId !== undefined) {
      qb.andWhere('e.merchantId = :merchantId', { merchantId: query.merchantId });
    }
    if (query.transactionId !== undefined) {
      qb.andWhere('e.transactionId = :transactionId', { transactionId: query.transactionId });
    }
    if (query.operation !== undefined) {
      qb.andWhere('e.operation = :operation', { operation: query.operation });
    }
    if (query.status !== undefined) {
      qb.andWhere('e.status = :status', { status: query.status });
    }
    if (query.source !== undefined) {
      qb.andWhere('e.source = :source', { source: query.source });
    }
    if (query.receivedFrom !== undefined) {
      qb.andWhere('e.receivedAt >= :receivedFrom', { receivedFrom: new Date(query.receivedFrom) });
    }
    if (query.receivedTo !== undefined) {
      qb.andWhere('e.receivedAt < :receivedTo', { receivedTo: new Date(query.receivedTo) });
    }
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
