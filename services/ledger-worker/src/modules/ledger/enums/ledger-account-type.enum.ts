/**
 * Kinds of ledger account. Each merchant has one of each per currency.
 *
 * - provider_clearing (asset): money the payment provider holds for us and will settle.
 * - merchant_payable (liability): money we owe the merchant.
 *
 * Postings are signed: positive = debit, negative = credit. An asset grows with debits and
 * a liability with credits, so a merchant's payable balance is the negated sum of its
 * postings.
 */
export enum LedgerAccountType {
  ProviderClearing = 'provider_clearing',
  MerchantPayable = 'merchant_payable',
}
