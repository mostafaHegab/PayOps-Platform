import { expect, it } from 'vitest';
import { parseMoney } from '../parseMoney';

it.each([
  ['150', 15000],
  ['150.5', 15050],
  ['1.15', 115],
  [' 0.07 ', 7],
  ['90071992547409.91', Number.MAX_SAFE_INTEGER],
])('reads %s as %i minor units', (text, expected) => {
  expect(parseMoney(text)).toBe(expected);
});

it.each(['', '-5', '1.234', '1,000', '1e3', '.5', 'abc', '90071992547409.92'])(
  'refuses "%s"',
  (text) => {
    expect(parseMoney(text)).toBeNull();
  },
);
