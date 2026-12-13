import { MONEY_MOVING_OPERATIONS, isMoneyMovingEvent } from '../webhook-events';

describe('isMoneyMovingEvent', () => {
  it.each(MONEY_MOVING_OPERATIONS)('is true for a succeeded %s with an amount', (operation) => {
    expect(isMoneyMovingEvent({ operation, status: 'succeeded', amountMinor: 1 })).toBe(true);
  });

  it.each(['authorize', 'void'])('is false for %s, which only holds or releases', (operation) => {
    expect(isMoneyMovingEvent({ operation, status: 'succeeded', amountMinor: 15000 })).toBe(false);
  });

  it.each(['pending', 'failed'])('is false for a %s purchase', (status) => {
    expect(isMoneyMovingEvent({ operation: 'purchase', status, amountMinor: 15000 })).toBe(false);
  });

  it('is false for a zero amount', () => {
    expect(isMoneyMovingEvent({ operation: 'purchase', status: 'succeeded', amountMinor: 0 })).toBe(
      false,
    );
  });

  it('is false for an unknown operation', () => {
    expect(
      isMoneyMovingEvent({ operation: 'transfer', status: 'succeeded', amountMinor: 15000 }),
    ).toBe(false);
  });
});
