import { expect, it } from 'vitest';
import { readDateRange, toTimes, type DatePreset } from '../dateRange';

// Local times, so the tests pass in every time zone. 15 March 2026, in the afternoon.
const now = new Date(2026, 2, 15, 14, 30);
const day = (month: number, date: number) => new Date(2026, month - 1, date).toISOString();

it.each<[DatePreset, string | undefined, string | undefined]>([
  ['today', day(3, 15), undefined],
  ['yesterday', day(3, 14), day(3, 15)],
  ['7d', day(3, 9), undefined], // 9 to 15: seven days, today included
  ['30d', day(2, 14), undefined],
  ['month', day(3, 1), undefined],
  ['all', undefined, undefined],
])('turns %s into times', (preset, from, to) => {
  expect(toTimes({ preset, from: '', to: '' }, now)).toEqual({ from, to });
});

it('includes the last day of a custom range', () => {
  const range = { preset: 'custom', from: '2026-12-01', to: '2026-12-31' } as const;
  expect(toTimes(range)).toEqual({
    from: new Date(2026, 11, 1).toISOString(),
    to: new Date(2027, 0, 1).toISOString(),
  });
});

it('ignores dates that are missing or not dates', () => {
  expect(toTimes({ preset: 'custom', from: '', to: 'abc' })).toEqual({});
});

it('reads the range from the URL, and falls back when it has none or an unknown one', () => {
  const read = (query: string) => readDateRange(new URLSearchParams(query), '7d').preset;
  expect(read('range=today')).toBe('today');
  expect(read('')).toBe('7d');
  expect(read('range=toString')).toBe('7d');
});
