/** How an event entered the system (column `source`). */
export enum WebhookEventSource {
  /** A signed webhook from the provider (POST /webhooks/:provider). */
  Provider = 'provider',
  /** Created by operations staff for an event the provider never delivered (POST /webhook-events). */
  Manual = 'manual',
}
