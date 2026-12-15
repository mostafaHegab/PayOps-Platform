import { api } from '../../lib/api';
import { getTimeZone } from '../../lib/dateRange';

export interface WebhookEvent {
  id: string;
  provider: string;
  eventId: string;
  merchantId: string;
  transactionId: string;
  operation: string;
  status: 'pending' | 'succeeded' | 'failed';
  /** Minor units of the currency: 15000 is $150.00. */
  amountMinor: number;
  currency: string;
  merchantOrderId: string;
  occurredAt: string | null;
  source: string;
  receivedAt: string;
}

export interface WebhookEventDetail extends WebhookEvent {
  metadata: object | null;
}

export interface WebhookEventsPageResult {
  items: WebhookEvent[];
  /** Send it back to get the next page; null on the last one. */
  nextCursor: string | null;
}

/** Number of events matching the filters. */
export interface WebhookEventStats {
  total: number;
  succeeded: number;
  failed: number;
  pending: number;
}

/** Query parameters of the list and the statistics. Axios leaves out the ones that are undefined. */
export interface WebhookEventFilters {
  provider?: string;
  merchantId?: string;
  transactionId?: string;
  operation?: string;
  status?: string;
  source?: string;
  receivedFrom?: string;
  receivedTo?: string;
}

/** Gets one page of events, newest first. */
export async function getWebhookEvents(
  filters: WebhookEventFilters,
  cursor?: string,
): Promise<WebhookEventsPageResult> {
  const response = await api.get<WebhookEventsPageResult>('/webhook-events', {
    params: { ...filters, cursor },
  });
  return response.data;
}

/** Counts the events matching the filters, per status. */
export async function getWebhookEventStats(
  filters: WebhookEventFilters,
): Promise<WebhookEventStats> {
  const response = await api.get<WebhookEventStats>('/webhook-events/stats', { params: filters });
  return response.data;
}

/** Gets one event with its metadata. The id comes from the URL, so it's encoded. */
export async function getWebhookEvent(id: string): Promise<WebhookEventDetail> {
  const response = await api.get<WebhookEventDetail>(`/webhook-events/${encodeURIComponent(id)}`);
  return response.data;
}

/** An event entered by hand. */
export interface NewWebhookEvent {
  provider: string;
  eventId: string;
  merchantId: string;
  merchantOrderId: string;
  transactionId: string;
  operation: string;
  status: string;
  /** Minor units of the currency: 15000 is $150.00. */
  amountMinor: number;
  currency: string;
  occurredAt?: string;
}

/** Stores an event, and publishes it for the ledger when it moves money. */
export async function createWebhookEvent(
  event: NewWebhookEvent,
): Promise<{ id: string; published: boolean }> {
  const response = await api.post<{ id: string; published: boolean }>('/webhook-events', event);
  return response.data;
}

/** Publishes a stored event again. */
export async function replayWebhookEvent(id: string): Promise<void> {
  await api.post(`/webhook-events/${encodeURIComponent(id)}/replay`);
}

/** Counts the events matching the filters per day; a day without any is left out. */
export async function getDailyWebhookEvents(
  filters: WebhookEventFilters,
): Promise<{ day: string; count: number }[]> {
  const response = await api.get<{ day: string; count: number }[]>('/webhook-events/stats/daily', {
    params: { ...filters, timeZone: getTimeZone() },
  });
  return response.data;
}
