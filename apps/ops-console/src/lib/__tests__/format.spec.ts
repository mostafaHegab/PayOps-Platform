import { describe, expect, it } from 'vitest';
import { formatMoney } from '../format';

describe('formatMoney', () => {
  it.each([
    [15000, 'USD', '$150.00'],
    [5, 'USD', '$0.05'],
    [0, 'USD', '$0.00'],
    [-1250, 'USD', '-$12.50'],
    [1500, 'JPY', '¥1,500'], // no minor unit
    [1234, 'KWD', 'KWD 1.234'], // three decimals
    // The largest integer the API accepts: every digit must survive.
    [Number.MAX_SAFE_INTEGER, 'USD', '$90,071,992,547,409.91'],
  ])('formats %i minor units of %s as %s', (amount, currency, expected) => {
    // Intl separates a currency code from the digits with a non-breaking space.
    expect(formatMoney(amount, currency).replace(/\s/g, ' ')).toBe(expected);
  });
});
