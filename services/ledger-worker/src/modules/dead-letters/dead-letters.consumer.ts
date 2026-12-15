import { randomUUID } from 'node:crypto';
import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { type ConsumedMessage, InjectRepository, RabbitmqService } from '@payops/common';
import { isUUID } from 'class-validator';
import type { Repository } from 'typeorm';
import {
  DEAD_LETTER_ID_HEADER,
  DEAD_LETTER_REASON_HEADER,
  LAST_ERROR_HEADER,
  RETRY_ATTEMPT_HEADER,
} from '../webhook-events/message-failures';
import {
  LEDGER_WEBHOOK_EVENTS_DLQ,
  LEDGER_WEBHOOK_EVENTS_QUEUE,
} from '../webhook-events/webhook-events.queue';
import { FailedMessageEntity } from './entities';

/** The columns of failed_messages that come from the message's headers. */
export interface DeadLetterFields {
  id: string;
  reason: string;
  lastError: string | null;
  attempts: number | null;
}

/**
 * Moves every message of the DLQ into failed_messages, where operations staff can list,
 * inspect and requeue it (DeadLettersService). Consumes with `raw: true`: a body that isn't
 * JSON is a dead letter too and must be kept, not nacked by the JSON parser.
 *
 * Ack after the INSERT commits, so a crash in between redelivers the message; the primary key
 * (x-dead-letter-id) makes the second INSERT a no-op. If the INSERT fails (database down),
 * the handler rejects, the DLQ dead-letters the message to its hold queue, and it comes back
 * DLQ_HOLD_TTL_MS later: never lost, and no tight retry loop.
 */
@Injectable()
export class DeadLettersConsumer implements OnApplicationBootstrap {
  private readonly logger = new Logger(DeadLettersConsumer.name);

  /**
   * @param rabbitmq Shared connection (global RabbitmqModule).
   * @param failedMessages Repository for failed_messages.
   */
  constructor(
    private readonly rabbitmq: RabbitmqService,
    @InjectRepository(FailedMessageEntity)
    private readonly failedMessages: Repository<FailedMessageEntity>,
  ) {}

  /** Starts consuming the DLQ once RabbitmqService has connected and declared the queues. */
  async onApplicationBootstrap(): Promise<void> {
    await this.rabbitmq.consume(
      LEDGER_WEBHOOK_EVENTS_DLQ.name,
      (message) => this.store(message, LEDGER_WEBHOOK_EVENTS_QUEUE.name),
      { raw: true },
    );
  }

  /**
   * Stores one dead letter. Inserting an id that already exists does nothing (redelivery).
   *
   * @param message The DLQ delivery; its body is the raw text (consumed with raw: true).
   * @param sourceQueue The queue it failed in, where a requeue sends it back.
   * @throws Whatever the database throws; the message then goes to the hold queue.
   */
  async store(message: ConsumedMessage, sourceQueue: string): Promise<void> {
    const fields = deadLetterFields(message.headers);
    await this.failedMessages
      .createQueryBuilder()
      .insert()
      .values({
        ...fields,
        sourceQueue,
        messageId: message.messageId?.slice(0, 300) ?? null,
        headers: toJson(message.headers),
        body: typeof message.body === 'string' ? message.body : JSON.stringify(message.body),
      })
      // ON CONFLICT DO NOTHING: the only unique key is the id.
      .orIgnore()
      .execute();
    this.logger.warn(
      { failed_message_id: fields.id, message_id: message.messageId, reason: fields.reason },
      'dead letter stored for operations',
    );
  }
}

/**
 * Reads the failed_messages columns from a dead letter's headers. Headers come from the
 * broker and other services, so every value is type-checked and length-capped.
 *
 * @param headers AMQP headers of the DLQ delivery.
 * @returns The id (x-dead-letter-id if it's a UUID, else a new one), the reason
 *   (x-dead-letter-reason, else RabbitMQ's x-first-death-reason, else 'unknown'), the last
 *   error and the failed attempts.
 */
export function deadLetterFields(headers: Record<string, unknown>): DeadLetterFields {
  const text = (key: string): string | undefined => {
    const value = headers[key];
    return typeof value === 'string' && value !== '' ? value : undefined;
  };
  const id = text(DEAD_LETTER_ID_HEADER);
  const attempts = headers[RETRY_ATTEMPT_HEADER];
  return {
    // A message without the header was dead-lettered by RabbitMQ itself (a nack); a
    // redelivery of it is stored twice, which is rare and harmless.
    id: id !== undefined && isUUID(id) ? id : randomUUID(),
    reason: (text(DEAD_LETTER_REASON_HEADER) ?? text('x-first-death-reason') ?? 'unknown').slice(
      0,
      64,
    ),
    lastError: text(LAST_ERROR_HEADER)?.slice(0, 300) ?? null,
    attempts: typeof attempts === 'number' && Number.isInteger(attempts) ? attempts : null,
  };
}

/**
 * Turns AMQP headers into a plain JSON value for a jsonb column. amqplib decodes some header
 * types to Buffers or other objects; JSON.stringify turns those into plain data.
 *
 * @param headers The headers.
 * @returns A JSON-safe copy, or an empty object if they can't be serialised.
 */
export function toJson(headers: Record<string, unknown>): object {
  try {
    return JSON.parse(JSON.stringify(headers)) as object;
  } catch {
    return {};
  }
}
