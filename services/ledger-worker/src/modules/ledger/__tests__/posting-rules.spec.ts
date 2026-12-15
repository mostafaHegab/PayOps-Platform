import { MONEY_MOVING_OPERATIONS } from '@payops/common';
import { LedgerAccountType } from '../enums';
import { postingsFor } from '../posting-rules';

describe('postingsFor', () => {
  it.each(['purchase', 'capture'] as const)(
    '%s: debits provider clearing, credits merchant payable',
    (operation) => {
      expect(postingsFor(operation, 15000)).toEqual([
        { accountType: LedgerAccountType.ProviderClearing, amountMinor: 15000 },
        { accountType: LedgerAccountType.MerchantPayable, amountMinor: -15000 },
      ]);
    },
  );

  it.each(['refund', 'chargeback'] as const)(
    '%s: debits merchant payable, credits provider clearing',
    (operation) => {
      expect(postingsFor(operation, 2500)).toEqual([
        { accountType: LedgerAccountType.MerchantPayable, amountMinor: 2500 },
        { accountType: LedgerAccountType.ProviderClearing, amountMinor: -2500 },
      ]);
    },
  );

  it.each(MONEY_MOVING_OPERATIONS)('%s: the lines sum to zero', (operation) => {
    const sum = postingsFor(operation, 987654321).reduce((s, l) => s + l.amountMinor, 0);
    expect(sum).toBe(0);
  });

  it('keeps the largest safe amount exact', () => {
    const [debit, credit] = postingsFor('purchase', Number.MAX_SAFE_INTEGER);
    expect(debit?.amountMinor).toBe(Number.MAX_SAFE_INTEGER);
    expect(credit?.amountMinor).toBe(-Number.MAX_SAFE_INTEGER);
  });

  it.each([[0], [-1], [1.5], [Number.MAX_SAFE_INTEGER + 1], [Number.NaN]])(
    'rejects amount %p',
    (amount) => {
      expect(() => postingsFor('purchase', amount)).toThrow('positive integer');
    },
  );
});
