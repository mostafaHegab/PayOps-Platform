/** What the provider did to the transaction (signed field `operation`). */
export enum WebhookOperation {
  Purchase = 'purchase',
  Authorize = 'authorize',
  Capture = 'capture',
  Refund = 'refund',
  Void = 'void',
  Chargeback = 'chargeback',
}
