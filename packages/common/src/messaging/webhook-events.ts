/**
 * Contract for webhook events on RabbitMQ, shared by the publisher (webhook-api) and its
 * consumers (ledger-worker). Changing a field here is a breaking change for consumers.
 */
import type { RabbitmqExchange } from '../modules/rabbitmq';

/**
 * Where webhook events that move money are published (isMoneyMovingEvent); every other
 * accepted event is stored by webhook-api but not published. A topic exchange lets each consumer bind its
 * own queue with a pattern: `webhook.#` for every event, `webhook.mockpay.#` for one
 * provider, `webhook.*.refund` for one operation across providers.
 */
export const WEBHOOK_EVENTS_EXCHANGE: RabbitmqExchange = {
  name: 'webhook.events',
  type: 'topic',
};

/** Routing key for one event: `webhook.<provider>.<operation>`, e.g. `webhook.mockpay.purchase`. */
export const webhookRoutingKey = (provider: string, operation: string): string =>
  `webhook.${provider}.${operation}`;

/**
 * Message id consumers deduplicate on: the same business event always gets the same id, even
 * if it is published twice (see WebhooksService.store).
 */
export const webhookMessageId = (provider: string, eventId: string): string =>
  `${provider}:${eventId}`;

/**
 * Body of a message on WEBHOOK_EVENTS_EXCHANGE: the stored event minus `metadata`, which is
 * unsigned provider data that consumers must not act on. Keys are camelCase. `amountMinor` is an
 * integer in minor units of `currency`. Timestamps are ISO 8601 strings.
 */
export interface WebhookEventMessage {
  provider: string;
  eventId: string;
  merchantId: string;
  transactionId: string;
  operation: string;
  status: string;
  amountMinor: number;
  currency: string;
  merchantOrderId: string;
  occurredAt: string | null;
  receivedAt: string;
}

/**
 * Operations that move money once they've succeeded. authorize and void only place or
 * release a hold at the provider: no money changes hands, so the ledger records nothing.
 */
export const MONEY_MOVING_OPERATIONS = ['purchase', 'capture', 'refund', 'chargeback'] as const;

export type MoneyMovingOperation = (typeof MONEY_MOVING_OPERATIONS)[number];

/** The status of an operation that has happened (pending may still fail; failed never did). */
export const SUCCEEDED_STATUS = 'succeeded';

/**
 * Whether an event moves money, and so is published to WEBHOOK_EVENTS_EXCHANGE and posted
 * to the ledger: a succeeded purchase, capture, refund or chargeback of a non-zero amount.
 * The single definition for the publisher's filter and the consumer's check.
 *
 * @param event The event's operation, status and amount (minor units).
 * @returns true when the ledger must record it.
 */
export function isMoneyMovingEvent(
  event: Pick<WebhookEventMessage, 'operation' | 'status' | 'amountMinor'>,
): boolean {
  return (
    (MONEY_MOVING_OPERATIONS as readonly string[]).includes(event.operation) &&
    event.status === SUCCEEDED_STATUS &&
    event.amountMinor > 0
  );
}
