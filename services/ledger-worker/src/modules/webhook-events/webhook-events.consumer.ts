import { randomUUID } from 'node:crypto';
import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import {
  type ConsumedMessage,
  RabbitmqService,
  isMoneyMovingEvent,
  webhookMessageId,
} from '@payops/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { LedgerService, type MoneyMovingEvent } from '../ledger/ledger.service';
import { WebhookEventMessageDto } from './dto';
import {
  DEAD_LETTER_ID_HEADER,
  DEAD_LETTER_REASON_HEADER,
  InvalidMessageError,
  LAST_ERROR_HEADER,
  MAX_DELIVERY_ATTEMPTS,
  REQUEUED_FROM_HEADER,
  RETRY_ATTEMPT_HEADER,
  describeError,
  failedAttempts,
  isRetryable,
  retryDelayMs,
} from './message-failures';
import {
  LEDGER_WEBHOOK_EVENTS_DLQ,
  LEDGER_WEBHOOK_EVENTS_QUEUE,
  LEDGER_WEBHOOK_EVENTS_RETRY_QUEUE,
} from './webhook-events.queue';

/** Log fields shared by every line about one delivery: identifiers only, never amounts. */
interface DeliveryLog {
  correlation_id: string | undefined;
  message_id: string | undefined;
  routing_key: string;
  redelivered: boolean;
  attempt: number;
}

/**
 * Consumes money-moving webhook events and records each in the ledger exactly once.
 *
 * Per delivery: validate the body, check the message id, record (LedgerService: inbox,
 * transaction and postings in one database transaction), then resolve so the message is
 * acked. A failure never loses the message:
 * - retryable (database down, deadlock, timeout): re-published to the retry queue with a
 *   backoff TTL, which dead-letters it back here; after MAX_DELIVERY_ATTEMPTS, to the DLQ;
 * - not retryable (invalid message, constraint violation): to the DLQ at once;
 * - and if that publish fails too, the handler rejects: RabbitmqService nacks the message
 *   and the queue dead-letters it to the DLQ.
 * The copy is confirmed by the broker before the original is acked. A crash in between
 * delivers both; the inbox makes the second a duplicate.
 */
@Injectable()
export class WebhookEventsConsumer implements OnApplicationBootstrap {
  private readonly logger = new Logger(WebhookEventsConsumer.name);

  /**
   * @param rabbitmq Shared connection (global RabbitmqModule).
   * @param ledger Writes the ledger entries.
   */
  constructor(
    private readonly rabbitmq: RabbitmqService,
    private readonly ledger: LedgerService,
  ) {}

  /**
   * Starts consuming once every module has initialised: RabbitmqService connects and declares
   * the queues in its onModuleInit, which has run by the time this hook is called.
   */
  async onApplicationBootstrap(): Promise<void> {
    await this.rabbitmq.consume(LEDGER_WEBHOOK_EVENTS_QUEUE.name, (message) =>
      this.handle(message),
    );
  }

  /**
   * Processes one delivery; see the class comment.
   *
   * @param message The delivered message; its body should be a WebhookEventMessage.
   * @returns Resolves when the message is recorded, a duplicate, ignored, or handed to the
   *   retry queue or DLQ, so it is acked.
   * @throws When handing a failed message on fails as well; the message is then nacked and
   *   dead-lettered by the queue.
   */
  async handle(message: ConsumedMessage): Promise<void> {
    const failedBefore = failedAttempts(message.headers);
    const correlationId = message.headers['x-correlation-id'];
    const log: DeliveryLog = {
      correlation_id: typeof correlationId === 'string' ? correlationId : undefined,
      message_id: message.messageId,
      routing_key: message.routingKey,
      redelivered: message.redelivered,
      attempt: failedBefore + 1,
    };

    try {
      const { event, messageId } = await this.parse(message);
      if (!isMoneyMovingEvent(event)) {
        // webhook-api publishes only money-moving events; this is an older message or a
        // publisher bug. Nothing to record, and retrying won't change that.
        this.logger.warn(
          { ...log, operation: event.operation, status: event.status },
          'webhook event moves no money; ignored',
        );
        return;
      }
      const { outcome, ledgerTransactionId } = await this.ledger.recordWebhookEvent(
        event as MoneyMovingEvent,
        messageId,
      );
      this.logger.log(
        { ...log, outcome, ledger_transaction_id: ledgerTransactionId },
        'webhook event processed',
      );
    } catch (err) {
      await this.handleFailure(message, err, failedBefore + 1, log);
    }
  }

  /**
   * Validates the body and checks that the message id is the one derived from it.
   *
   * @param message The delivery.
   * @returns The validated event and its message id (`<provider>:<event_id>`).
   * @throws InvalidMessageError naming the invalid fields (never their values).
   */
  private async parse(
    message: ConsumedMessage,
  ): Promise<{ event: WebhookEventMessageDto; messageId: string }> {
    const { body } = message;
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      throw new InvalidMessageError('message body is not a JSON object');
    }
    const event = plainToInstance(WebhookEventMessageDto, body);
    const errors = await validate(event);
    if (errors.length > 0) {
      throw new InvalidMessageError(`invalid fields: ${errors.map((e) => e.property).join(', ')}`);
    }
    // The inbox key. A message id that disagrees with the body would let one event be
    // recorded twice under two ids (or two events collide under one).
    const messageId = webhookMessageId(event.provider, event.eventId);
    if (message.messageId !== undefined && message.messageId !== messageId) {
      throw new InvalidMessageError('message id does not match provider and eventId');
    }
    return { event, messageId };
  }

  /**
   * Hands a failed message on: to the retry queue with a backoff TTL while it's retryable
   * and has attempts left, otherwise to the DLQ. Both publishes wait for the broker's
   * confirm, so the original is acked only once its copy is safe.
   *
   * @param message The failed delivery.
   * @param err What processing threw.
   * @param failed Failed deliveries including this one.
   * @param log Log fields of the delivery.
   * @throws When the publish fails (the caller's rejection then dead-letters the original).
   */
  private async handleFailure(
    message: ConsumedMessage,
    err: unknown,
    failed: number,
    log: DeliveryLog,
  ): Promise<void> {
    const error = describeError(err);
    const retryable = isRetryable(err);
    const headers: Record<string, string | number> = {
      [RETRY_ATTEMPT_HEADER]: failed,
      [LAST_ERROR_HEADER]: error,
    };
    if (log.correlation_id !== undefined) {
      headers['x-correlation-id'] = log.correlation_id;
    }
    // Set by a requeue from the dead-letters API; kept so a dead letter that fails again can
    // be traced to the one it was requeued from.
    const requeuedFrom = message.headers[REQUEUED_FROM_HEADER];
    if (typeof requeuedFrom === 'string') {
      headers[REQUEUED_FROM_HEADER] = requeuedFrom;
    }

    if (retryable && failed < MAX_DELIVERY_ATTEMPTS) {
      const delayMs = retryDelayMs(failed);
      await this.rabbitmq.publish('', LEDGER_WEBHOOK_EVENTS_RETRY_QUEUE.name, message.body, {
        messageId: message.messageId,
        headers,
        expirationMs: delayMs,
      });
      this.logger.warn(
        { ...log, err: error, retry_in_ms: Math.round(delayMs) },
        'webhook event failed; retrying later',
      );
      return;
    }

    headers[DEAD_LETTER_REASON_HEADER] = retryable ? 'retries-exhausted' : 'not-retryable';
    headers[DEAD_LETTER_ID_HEADER] = randomUUID();
    await this.rabbitmq.publish('', LEDGER_WEBHOOK_EVENTS_DLQ.name, message.body, {
      messageId: message.messageId,
      headers,
    });
    this.logger.error(
      { ...log, err: error, reason: headers[DEAD_LETTER_REASON_HEADER] },
      'webhook event dead-lettered',
    );
  }
}
