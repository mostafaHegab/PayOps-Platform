import type { AccountType } from './api';

export const accountNames: Record<AccountType, string> = {
  provider_clearing: 'Provider clearing',
  merchant_payable: 'Merchant payable',
};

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
