import { describe, expect, it } from 'vitest';
import { createFormatters, formatMoney } from '../format';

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

it('keeps the digits 0-9 and every minor unit in Arabic', () => {
  const { formatMoney, formatPercent } = createFormatters('ar-EG-u-nu-latn');
  expect(formatMoney(Number.MAX_SAFE_INTEGER, 'USD')).toContain('90,071,992,547,409.91');
  expect(formatMoney(1234, 'KWD')).toContain('1.234');
  expect(formatMoney(15000, 'USD')).toMatch(/150\.00\sUSD/); // not US$: see formatMoney
  expect(formatPercent(0.955)).toContain('95.5');
});
