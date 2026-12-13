import type { MoneyMovingOperation } from '@payops/common';
import { LedgerAccountType } from './enums';

/** One line to post: a signed amount (positive = debit, negative = credit) on an account. */
export interface PostingLine {
  accountType: LedgerAccountType;
  amountMinor: number;
}

/**
 * Debit and credit account per money-moving operation (the clearing/payable model):
 *
 *   purchase, capture    DR provider_clearing   CR merchant_payable
 *                        the provider now holds the money, and we owe it to the merchant
 *   refund, chargeback   DR merchant_payable    CR provider_clearing
 *                        money goes back to the cardholder: we owe the merchant less
 *
 * A Record over MoneyMovingOperation: adding an operation to the contract without a rule
 * here is a compile error, not a silent no-op.
 */
const RULES: Record<MoneyMovingOperation, { debit: LedgerAccountType; credit: LedgerAccountType }> =
  {
    purchase: {
      debit: LedgerAccountType.ProviderClearing,
      credit: LedgerAccountType.MerchantPayable,
    },
    capture: {
      debit: LedgerAccountType.ProviderClearing,
      credit: LedgerAccountType.MerchantPayable,
    },
    refund: {
      debit: LedgerAccountType.MerchantPayable,
      credit: LedgerAccountType.ProviderClearing,
    },
    chargeback: {
      debit: LedgerAccountType.MerchantPayable,
      credit: LedgerAccountType.ProviderClearing,
    },
  };

/**
 * The balanced postings for one money-moving event: a debit and a credit of the same
 * amount, so they sum to zero.
 *
 * @param operation A money-moving operation (see isMoneyMovingEvent).
 * @param amountMinor The event's amount in minor units; a positive integer.
 * @returns Two lines, debit first.
 * @throws Error if the amount isn't a positive safe integer (the caller validated it, so
 *   this means a bug, not bad input).
 */
export function postingsFor(operation: MoneyMovingOperation, amountMinor: number): PostingLine[] {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw new Error(`amount must be a positive integer in minor units, got ${amountMinor}`);
  }
  const { debit, credit } = RULES[operation];
  return [
    { accountType: debit, amountMinor },
    { accountType: credit, amountMinor: -amountMinor },
  ];
}
