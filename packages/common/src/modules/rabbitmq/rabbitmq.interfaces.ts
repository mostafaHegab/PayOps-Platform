// Types for RabbitmqService and RabbitmqModule. All but ConsumerRegistration are part of
// the package's public API (re-exported from ./index.ts).

export interface RabbitmqExchange {
  name: string;
  /** topic: route by pattern (`webhook.#`); fanout: every bound queue gets every message. */
  type: 'topic' | 'fanout' | 'direct';
}

export interface RabbitmqQueueBinding {
  /** Exchange to bind to; list it in `exchanges` too so it exists before the binding. */
  exchange: string;
  /** Routing-key pattern, e.g. `webhook.#` (topic exchanges: `*` = one word, `#` = zero or more). */
  pattern: string;
}

export interface RabbitmqQueue {
  /** Durable queue name, owned by the consuming service (e.g. `ledger-worker.webhook-events`). */
  name: string;
  /** Exchange bindings; empty for queues fed through the default exchange (retry, DLQ). */
  bindings: RabbitmqQueueBinding[];
  /**
   * Queue arguments, e.g. `x-dead-letter-exchange` / `x-dead-letter-routing-key`. Fixed at
   * creation: asserting an existing queue with different arguments fails
   * (PRECONDITION_FAILED), so changing them means deleting the queue first.
   */
  arguments?: Record<string, string | number>;
}

export interface RabbitmqModuleOptions {
  /** Exchanges this service publishes to or binds queues to; asserted at startup. */
  exchanges: RabbitmqExchange[];
  /** Queues this service consumes from; asserted as durable and bound at startup. */
  queues?: RabbitmqQueue[];
  /**
   * Max unacknowledged messages the broker delivers to this process at once (consumer
   * channel). Bounds memory and in-flight work; the rest wait in the queue. Default 10.
   */
  prefetch?: number;
}

/** A delivered message, parsed. */
export interface ConsumedMessage {
  /**
   * JSON-parsed body, not validated: the handler must check its shape. With
   * `{ raw: true }` (ConsumeOptions), the body as a UTF-8 string instead, JSON or not.
   */
  body: unknown;
  routingKey: string;
  messageId: string | undefined;
  headers: Record<string, unknown>;
  /** True when the broker delivered this message before (e.g. a consumer died before acking). */
  redelivered: boolean;
}

/** Options of RabbitmqService.consume(). */
export interface ConsumeOptions {
  /**
   * Hand the handler the body as a UTF-8 string instead of parsing it as JSON. For consumers
   * that must keep every message, JSON or not (e.g. a DLQ consumer): by default a body that
   * isn't JSON is nacked before the handler sees it.
   */
  raw?: boolean;
}

/** Handles one message. Resolve to ack it; reject to nack it (see RabbitmqService.consume). */
export type MessageHandler = (message: ConsumedMessage) => Promise<void>;

export interface PublishOptions {
  /** AMQP message headers, e.g. `x-correlation-id`, or a retry attempt count. */
  headers?: Record<string, string | number>;
  /**
   * Stable id consumers deduplicate on (their inbox table). Must be the same on every
   * redelivery of the same business event, so derive it from business keys, not a random id.
   */
  messageId?: string;
  /**
   * Per-message time to live in ms. When it expires in a queue with a dead-letter exchange,
   * the message is dead-lettered (how a retry queue delays redelivery). Only the message at
   * the head of a queue is expired, so a long TTL there delays shorter ones behind it.
   */
  expirationMs?: number;
}

/** A consumer registered with consume(); kept so it can be re-subscribed after a reconnect. */
export interface ConsumerRegistration {
  queue: string;
  handler: MessageHandler;
  options: ConsumeOptions;
}
