import { type RabbitmqQueue, WEBHOOK_EVENTS_EXCHANGE } from '@payops/common';

const QUEUE = 'ledger-worker.webhook-events';

/** How long a dead letter that couldn't be stored waits in the hold queue before trying again. */
export const DLQ_HOLD_TTL_MS = 30_000;

const DLQ = `${QUEUE}.dlq`;

/**
 * Hold queue for the DLQ: no consumer. When storing a dead letter fails (the database is
 * down), the DLQ consumer nacks it and the DLQ dead-letters it here; after DLQ_HOLD_TTL_MS it
 * goes back to the DLQ for another try. Without it, a nack on the DLQ would delete the message.
 * The TTL is per queue (x-message-ttl), so every message waits the same time and none is held
 * up behind a longer one.
 */
export const LEDGER_WEBHOOK_EVENTS_DLQ_HOLD: RabbitmqQueue = {
  name: `${DLQ}.hold`,
  bindings: [],
  arguments: {
    'x-message-ttl': DLQ_HOLD_TTL_MS,
    'x-dead-letter-exchange': '',
    'x-dead-letter-routing-key': DLQ,
  },
};

/**
 * Dead-letter queue: messages that can't be processed (invalid, or still failing after
 * MAX_DELIVERY_ATTEMPTS). DeadLettersConsumer moves each one into the failed_messages table,
 * where operations staff inspect and requeue it (GET/POST /dead-letters). Fed through the
 * default exchange (routing key = queue name), so it needs no binding.
 */
export const LEDGER_WEBHOOK_EVENTS_DLQ: RabbitmqQueue = {
  name: DLQ,
  bindings: [],
  arguments: {
    'x-dead-letter-exchange': '',
    'x-dead-letter-routing-key': LEDGER_WEBHOOK_EVENTS_DLQ_HOLD.name,
  },
};

/**
 * This service's own durable queue for webhook events. Named after the consumer, not the
 * event: every consuming service binds its own queue, so each gets its own copy of every
 * event and they don't compete for messages.
 *
 * Dead-letters to the DLQ: a message the consumer nacks (its retry or DLQ publish failed,
 * or the body isn't JSON) lands there instead of being discarded.
 */
export const LEDGER_WEBHOOK_EVENTS_QUEUE: RabbitmqQueue = {
  name: QUEUE,
  // `webhook.#`: every provider and operation (routing key `webhook.<provider>.<operation>`).
  // webhook-api publishes only money-moving events, so the queue gets nothing else.
  bindings: [{ exchange: WEBHOOK_EVENTS_EXCHANGE.name, pattern: 'webhook.#' }],
  arguments: {
    'x-dead-letter-exchange': '',
    'x-dead-letter-routing-key': LEDGER_WEBHOOK_EVENTS_DLQ.name,
  },
};

/**
 * Retry queue: a parking place with no consumer. The consumer re-publishes a failed message
 * here with a per-message TTL (the backoff); when it expires, RabbitMQ dead-letters it back
 * to the main queue for another attempt. RabbitMQ has no delayed nack, so this is how a
 * retry waits.
 */
export const LEDGER_WEBHOOK_EVENTS_RETRY_QUEUE: RabbitmqQueue = {
  name: `${QUEUE}.retry`,
  bindings: [],
  arguments: {
    'x-dead-letter-exchange': '',
    'x-dead-letter-routing-key': QUEUE,
  },
};
