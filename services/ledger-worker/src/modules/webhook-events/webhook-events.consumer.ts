import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { type ConsumedMessage, RabbitmqService, type WebhookEventMessage } from '@payops/common';
import { LEDGER_WEBHOOK_EVENTS_QUEUE } from './webhook-events.queue';

/**
 * Consumes webhook events published by webhook-api and, for now, logs them. Ledger postings
 * will be made here.
 */
@Injectable()
export class WebhookEventsConsumer implements OnApplicationBootstrap {
  private readonly logger = new Logger(WebhookEventsConsumer.name);

  /** @param rabbitmq Shared connection (global RabbitmqModule). */
  constructor(private readonly rabbitmq: RabbitmqService) {}

  /**
   * Starts consuming once every module has initialised: RabbitmqService connects and declares
   * the queue in its onModuleInit, which has run by the time this hook is called.
   */
  async onApplicationBootstrap(): Promise<void> {
    await this.rabbitmq.consume(LEDGER_WEBHOOK_EVENTS_QUEUE.name, (message) =>
      this.handle(message),
    );
  }

  /**
   * Logs one webhook event: identifiers only, never amounts or other payload fields.
   * @param message The delivered message; its body follows WebhookEventMessage.
   * @returns Resolves when done, so the message is acked.
   */
  handle(message: ConsumedMessage): Promise<void> {
    const event = message.body as Partial<WebhookEventMessage>;
    const correlationId = message.headers['x-correlation-id'];
    this.logger.log(
      {
        correlation_id: typeof correlationId === 'string' ? correlationId : undefined,
        message_id: message.messageId,
        routing_key: message.routingKey,
        redelivered: message.redelivered,
        provider: event.provider,
        event_id: event.eventId,
        transaction_id: event.transactionId,
        operation: event.operation,
        status: event.status,
      },
      'webhook event received',
    );
    return Promise.resolve();
  }
}
