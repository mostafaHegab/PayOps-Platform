/**
 * Currencies the lists can be filtered by (ISO 4217). It doesn't limit what the ledger
 * records: webhook-api decides which currencies are accepted.
 */
export enum Currency {
  USD = 'USD',
  GBP = 'GBP',
  EUR = 'EUR',
  EGP = 'EGP',
}
