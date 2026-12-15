import {
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  InjectRepository,
  RabbitmqService,
  WEBHOOK_EVENTS_EXCHANGE,
  type WebhookEventMessage,
  isMoneyMovingEvent,
  webhookMessageId,
  webhookRoutingKey,
} from '@payops/common';
import type { Repository } from 'typeorm';
import type { ReceiveWebhookDto } from './dto';
import { WebhookEventEntity } from './entities';
import { WebhookEventSource } from './enums';

/** The fields of a new event: a provider webhook's body, or an event entered by ops staff. */
export type NewWebhookEvent = Pick<
  ReceiveWebhookDto,
  | 'eventId'
  | 'merchantId'
  | 'transactionId'
  | 'operation'
  | 'status'
  | 'amountMinor'
  | 'currency'
  | 'merchantOrderId'
  | 'occurredAt'
  | 'metadata'
>;

export type StoreWebhookResult =
  /** (provider, event_id) was already stored: nothing written or published. */
  | { isDuplicate: true }
  /** Stored; published only if it moves money. */
  | { isDuplicate: false; id: string; published: boolean };

/**
 * Raw row returned by the INSERT's RETURNING clause, so keys are column names (snake_case),
 * not entity properties. No row when (provider, event_id) already existed.
 */
interface InsertedRow {
  id: string;
  received_at: Date;
}

@Injectable()
export class WebhooksService {
  private readonly logger = new Logger(WebhooksService.name);

  /**
   * @param webhookEvents Repository for the webhook_events table.
   * @param rabbitmq Shared publisher (global RabbitmqModule).
   */
  constructor(
    @InjectRepository(WebhookEventEntity)
    private readonly webhookEvents: Repository<WebhookEventEntity>,
    private readonly rabbitmq: RabbitmqService,
  ) {}

  /**
   * Stores a verified webhook event once per (provider, event_id) and publishes new events
   * that move money (isMoneyMovingEvent: a succeeded purchase, capture, refund or chargeback)
   * to RabbitMQ. The others (authorize, void, pending, failed, zero amounts) are stored for
   * the record and the ops console, but nothing downstream acts on them.
   *
   * Duplicates: one INSERT ... ON CONFLICT DO NOTHING RETURNING. It inserts the row or, if
   * the unique (provider, event_id) already exists, inserts nothing and returns no rows.
   * There is no SELECT first, so two concurrent deliveries can't both see "not found": the
   * second INSERT waits on the first one's uncommitted row in the unique index, then either
   * conflicts (first committed) or inserts (first rolled back).
   *
   * Publishing happens inside the same transaction, and the transaction commits only after
   * the broker confirms the message. If publishing fails, the INSERT rolls back and the
   * provider gets 500 and retries, so an event is never stored-but-unpublished (which the
   * duplicate check would then hide forever). The remaining failure is the opposite one:
   * the broker confirmed, then the COMMIT failed or the process died, so the retry
   * publishes again. That's why the message id is (provider, event_id): consumers
   * deduplicate on it. Closing this gap without holding a transaction open during a network
   * call is the transactional outbox (CLAUDE.md domain rule; planned).
   *
   * Events created by operations staff (source manual) take the same path, so they are
   * deduplicated against provider webhooks too: if the provider delivers the event later,
   * its webhook is a duplicate.
   *
   * @param provider Provider from the URL (`/webhooks/:provider`) or the ops request body.
   * @param event Validated event (signature-checked when it came from the provider).
   * @param correlationId Request's x-correlation-id, forwarded in the message headers.
   * @param source Who sent it: the provider (default) or operations staff.
   * @returns `{ isDuplicate: true }` if (provider, event_id) was already stored, otherwise the
   *   new row's id and whether it was published.
   * @throws Whatever the database or broker throws; the transaction is rolled back first.
   */
  async store(
    provider: string,
    event: NewWebhookEvent,
    correlationId: string,
    source: WebhookEventSource = WebhookEventSource.Provider,
  ): Promise<StoreWebhookResult> {
    // Identifiers only: never amounts or metadata in logs.
    const ids = {
      provider,
      event_id: event.eventId,
      transaction_id: event.transactionId,
      source,
    };

    return this.webhookEvents.manager.transaction(async (manager) => {
      const result = await manager
        .createQueryBuilder()
        .insert()
        .into(WebhookEventEntity)
        .values({
          provider,
          eventId: event.eventId,
          merchantId: event.merchantId,
          transactionId: event.transactionId,
          operation: event.operation,
          status: event.status,
          amountMinor: event.amountMinor,
          currency: event.currency,
          merchantOrderId: event.merchantOrderId,
          occurredAt: event.occurredAt ? new Date(event.occurredAt) : null,
          metadata: event.metadata ?? null,
          source,
        })
        // ON CONFLICT DO NOTHING. The only unique constraint that can conflict is
        // (provider, event_id): the primary key is a random UUID generated by the database.
        .orIgnore()
        .returning(['id', 'received_at'])
        .execute();

      // With RETURNING, Postgres returns one row per inserted row and none on conflict.
      const [inserted] = result.raw as InsertedRow[];
      if (!inserted) {
        this.logger.log(ids, 'duplicate webhook ignored');
        return { isDuplicate: true };
      }

      if (!isMoneyMovingEvent(event)) {
        this.logger.log(
          { ...ids, operation: event.operation, status: event.status },
          'webhook stored; moves no money, not published',
        );
        return { isDuplicate: false, id: inserted.id, published: false };
      }

      try {
        await this.publish(
          {
            provider,
            eventId: event.eventId,
            merchantId: event.merchantId,
            transactionId: event.transactionId,
            operation: event.operation,
            status: event.status,
            amountMinor: event.amountMinor,
            currency: event.currency,
            merchantOrderId: event.merchantOrderId,
            occurredAt: event.occurredAt ?? null,
            receivedAt: inserted.received_at.toISOString(),
          },
          { 'x-correlation-id': correlationId },
        );
      } catch (err) {
        // Rethrowing rolls the INSERT back, so the provider's retry starts from scratch.
        this.logger.error({ ...ids, err }, 'webhook publish failed; rolling back');
        throw err;
      }

      this.logger.log(ids, 'webhook stored and published');
      return { isDuplicate: false, id: inserted.id, published: true };
    });
  }

  /**
   * Publishes a stored event again, for an event whose processing was lost or failed (for
   * example it ended up in a consumer's DLQ, or was stored before a consumer existed).
   *
   * Safe to call any number of times: the copy has the original message id
   * (`<provider>:<event_id>`), so a consumer that already processed the event finds it in its
   * inbox and does nothing. That is also why replay needs no transaction or lock: it writes
   * nothing here, and concurrent replays just publish duplicates the consumers drop.
   *
   * Only events that move money are replayable; nothing consumes the others.
   *
   * @param id The stored event's `id` (UUID).
   * @param correlationId The ops request's x-correlation-id.
   * @returns The message id of the published copy.
   * @throws NotFoundException when no event has this id.
   * @throws UnprocessableEntityException when the event moves no money.
   * @throws Whatever the broker throws when publishing fails (nothing was changed).
   */
  async replay(id: string, correlationId: string): Promise<{ messageId: string }> {
    const row = await this.webhookEvents.findOneBy({ id });
    if (!row) {
      throw new NotFoundException('Webhook event not found');
    }
    const ids = { id, provider: row.provider, event_id: row.eventId };
    if (!isMoneyMovingEvent(row)) {
      throw new UnprocessableEntityException(
        'This event moves no money (only succeeded purchase, capture, refund and chargeback ' +
          'events with an amount are published), so there is nothing to replay',
      );
    }

    const messageId = await this.publish(
      {
        provider: row.provider,
        eventId: row.eventId,
        merchantId: row.merchantId,
        transactionId: row.transactionId,
        operation: row.operation,
        status: row.status,
        amountMinor: row.amountMinor,
        currency: row.currency,
        merchantOrderId: row.merchantOrderId,
        occurredAt: row.occurredAt?.toISOString() ?? null,
        receivedAt: row.receivedAt.toISOString(),
      },
      // x-replayed tells consumers' logs this copy was requested by a person.
      { 'x-correlation-id': correlationId, 'x-replayed': 'true' },
    );
    // An audit trail of who replayed what comes with authentication (planned).
    this.logger.log(ids, 'webhook event replayed');
    return { messageId };
  }

  /**
   * Looks up the id of a stored event by its deduplication key.
   *
   * @param provider Provider identifier.
   * @param eventId The provider's event id.
   * @returns The row's id, or undefined when it isn't stored.
   */
  async findIdByEventId(provider: string, eventId: string): Promise<string | undefined> {
    const row = await this.webhookEvents.findOne({
      select: { id: true },
      where: { provider, eventId },
    });
    return row?.id;
  }

  /**
   * Publishes an event to WEBHOOK_EVENTS_EXCHANGE and waits for the broker's confirm.
   *
   * @param message The message body.
   * @param headers AMQP headers (at least x-correlation-id).
   * @returns The message id, `<provider>:<event_id>`: consumers deduplicate on it.
   * @throws Whatever the broker throws.
   */
  private async publish(
    message: WebhookEventMessage,
    headers: Record<string, string>,
  ): Promise<string> {
    const messageId = webhookMessageId(message.provider, message.eventId);
    await this.rabbitmq.publish(
      WEBHOOK_EVENTS_EXCHANGE.name,
      webhookRoutingKey(message.provider, message.operation),
      message,
      { messageId, headers },
    );
    return messageId;
  }
}
