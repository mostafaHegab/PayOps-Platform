import { expect, it } from 'vitest';
import { axisTicks, toChartDays } from '../chartDays';

const now = new Date(2026, 11, 15, 13, 30);
const custom = (from: string, to: string) => ({ preset: 'custom' as const, from, to });

it('lists the days of a ready-made range, today included', () => {
  const { days, from, to, cut } = toChartDays({ preset: '7d', from: '', to: '' }, now);
  expect(days).toHaveLength(7);
  expect([days[0], days[6]]).toEqual(['2026-12-09', '2026-12-15']);
  expect(from).toBe(new Date(2026, 11, 9).toISOString());
  expect(to).toBe(new Date(2026, 11, 16).toISOString());
  expect(cut).toBe(false);
});

it.each([
  ['all time', { preset: 'all' as const, from: '', to: '' }],
  ['a long custom range', custom('1900-01-01', '2026-12-15')],
])('shows only the latest 90 days of %s', (_name, range) => {
  const { days, cut } = toChartDays(range, now);
  expect(days).toHaveLength(90);
  expect(days[89]).toBe('2026-12-15');
  expect(cut).toBe(true);
});

it('stops at today, and has no days for a range in the future', () => {
  expect(toChartDays(custom('2026-12-14', '2027-06-01'), now).days).toEqual([
    '2026-12-14',
    '2026-12-15',
  ]);
  expect(toChartDays(custom('2027-01-01', '2027-06-01'), now).days).toEqual([]);
});

it.each([
  [0, [0, 1]],
  [1, [0, 1]],
  [4, [0, 1, 2, 3, 4]],
  [7, [0, 2, 4, 6, 8]],
  [23, [0, 10, 20, 30]],
  [428, [0, 200, 400, 600]],
  [1234, [0, 500, 1000, 1500]],
])('gives the axis for %i round numbers', (max, ticks) => {
  expect(axisTicks(max)).toEqual(ticks);
});
