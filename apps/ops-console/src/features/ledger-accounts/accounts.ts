import type { AccountType } from './api';

export const accountNames: Record<AccountType, string> = {
  provider_clearing: 'Provider clearing',
  merchant_payable: 'Merchant payable',
};

/** The currencies to filter by: the same list as the API's Currency enum. */
export const ledgerCurrencies = ['USD', 'GBP', 'EUR', 'EGP'];

/** The operations that move money; the ledger has no others. */
export const ledgerOperations = ['purchase', 'capture', 'refund', 'chargeback'];

/**
 * Says what a balance means. A debit balance (positive) is money owed to us; a credit balance
 * (negative) is money we owe.
 *
 * @param type The account: it decides who the other side is.
 * @param balanceMinor Signed balance in minor units.
 * @returns For example "We owe the merchant".
 */
export function describeBalance(type: AccountType, balanceMinor: number): string {
  if (balanceMinor === 0) {
    return 'Nothing is owed';
  }
  const other = type === 'provider_clearing' ? 'provider' : 'merchant';
  return balanceMinor > 0 ? `The ${other} owes us` : `We owe the ${other}`;
}

/**
 * Says what a posting did to its account. A debit (positive) moves the account towards "owed
 * to us", a credit (negative) towards "owed by us".
 *
 * @param type The account.
 * @param amountMinor Signed amount in minor units, never 0.
 * @returns For example "We owe the merchant more".
 */
export function describePosting(type: AccountType, amountMinor: number): string {
  if (type === 'provider_clearing') {
    return `The provider owes us ${amountMinor > 0 ? 'more' : 'less'}`;
  }
  return `We owe the merchant ${amountMinor > 0 ? 'less' : 'more'}`;
}
