import { type RabbitmqQueue, WEBHOOK_EVENTS_EXCHANGE } from '@payops/common';

/**
 * This service's own durable queue for webhook events. Named after the consumer, not the
 * event: every consuming service binds its own queue, so each gets its own copy of every
 * event and they don't compete for messages.
 */
export const LEDGER_WEBHOOK_EVENTS_QUEUE: RabbitmqQueue = {
  name: 'ledger-worker.webhook-events',
  // `webhook.#`: every provider and operation (routing key `webhook.<provider>.<operation>`).
  bindings: [{ exchange: WEBHOOK_EVENTS_EXCHANGE.name, pattern: 'webhook.#' }],
};
