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
  bindings: RabbitmqQueueBinding[];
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
  /** JSON-parsed body. Not validated: the handler must check its shape. */
  body: unknown;
  routingKey: string;
  messageId: string | undefined;
  headers: Record<string, unknown>;
  /** True when the broker delivered this message before (e.g. a consumer died before acking). */
  redelivered: boolean;
}

/** Handles one message. Resolve to ack it; reject to nack it (see RabbitmqService.consume). */
export type MessageHandler = (message: ConsumedMessage) => Promise<void>;

export interface PublishOptions {
  /** AMQP message headers, e.g. `x-correlation-id`. */
  headers?: Record<string, string>;
  /**
   * Stable id consumers deduplicate on (their inbox table). Must be the same on every
   * redelivery of the same business event, so derive it from business keys, not a random id.
   */
  messageId?: string;
}

/** A consumer registered with consume(); kept so it can be re-subscribed after a reconnect. */
export interface ConsumerRegistration {
  queue: string;
  handler: MessageHandler;
}
