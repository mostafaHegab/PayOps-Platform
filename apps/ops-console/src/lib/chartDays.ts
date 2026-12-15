import { toTimes, type DateRange } from './dateRange';

/** The longest a daily chart gets: more bars than this can't be told apart. */
export const MAX_CHART_DAYS = 90;

export interface ChartDays {
  /** Every day to show, oldest first, as YYYY-MM-DD. */
  days: string[];
  /** The times to ask the API for; `to` is not included. */
  from: string;
  to: string;
  /** The range is longer than the chart: these are only its latest days. */
  cut: boolean;
}

/**
 * Lists the days of a daily chart. It never goes past today, and an endless range ("All
 * time") gets the latest MAX_CHART_DAYS.
 *
 * @param range The chosen dates.
 * @param now The current time; only tests pass it.
 */
export function toChartDays(range: DateRange, now = new Date()): ChartDays {
  const { from, to } = toTimes(range, now);
  const tomorrow = addDays(now, 1);
  const end = to && new Date(to) < tomorrow ? new Date(to) : tomorrow; // not included
  const earliest = addDays(end, -MAX_CHART_DAYS);
  const cut = from === undefined || new Date(from) < earliest;
  const start = cut ? earliest : new Date(from);

  const days: string[] = [];
  for (let day = start; day < end; day = addDays(day, 1)) {
    days.push(toDayKey(day));
  }
  return { days, from: start.toISOString(), to: end.toISOString(), cut };
}

/** Midnight of a date, some days later. Not "plus 24 hours": a clock change makes days differ. */
function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** The local day as YYYY-MM-DD. toISOString would give the UTC day. */
function toDayKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Round numbers for a chart's axis, from 0 to at least the highest value: 23 gives
 * 0, 10, 20, 30.
 *
 * @param max The highest value, an integer.
 */
export function axisTicks(max: number): number[] {
  // The smallest of 1, 2, 5, 10, 20, 50, ... that needs at most 4 steps.
  let step = 1;
  for (let i = 0; step * 4 < max; i++) {
    step = [2, 5, 10][i % 3] * 10 ** Math.floor(i / 3);
  }
  const steps = Math.max(1, Math.ceil(max / step));
  return Array.from({ length: steps + 1 }, (_, i) => i * step);
}
