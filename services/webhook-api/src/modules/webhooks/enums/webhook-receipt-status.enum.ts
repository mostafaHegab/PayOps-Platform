/** Outcome of a webhook delivery, returned in the response body. */
export enum WebhookReceiptStatus {
  /** New event: stored and published (HTTP 202). */
  Accepted = 'accepted',
  /** (provider, event_id) was already stored: nothing re-published (HTTP 200). */
  Duplicate = 'duplicate',
}
