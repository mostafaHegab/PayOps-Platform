/** The choices of the date range picker, in order. */
export const datePresets = {
  today: 'Today',
  yesterday: 'Yesterday',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  month: 'This month',
  all: 'All time',
  custom: 'Custom range…',
} as const;

export type DatePreset = keyof typeof datePresets;

export interface DateRange {
  preset: DatePreset;
  /** First and last day (YYYY-MM-DD) of a custom range; '' when not set. */
  from: string;
  to: string;
}

/**
 * Reads the chosen range from the page's URL (?range=7d, or ?range=custom&from=...&to=...).
 *
 * @param params The URL's query parameters.
 * @param fallback The preset to use when the URL has none, or one we don't know.
 */
export function readDateRange(params: URLSearchParams, fallback: DatePreset): DateRange {
  const preset = params.get('range') ?? '';
  return {
    preset: Object.hasOwn(datePresets, preset) ? (preset as DatePreset) : fallback,
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
  };
}

/**
 * Turns a range into the two times the API filters on. Days start at midnight in the user's
 * time zone.
 *
 * @param range The chosen range.
 * @param now The current time; only tests pass it.
 * @returns ISO times: `from` is included, `to` is not. undefined means no limit on that side.
 */
export function toTimes(range: DateRange, now = new Date()): { from?: string; to?: string } {
  switch (range.preset) {
    case 'today':
      return { from: startOfDay(now) };
    case 'yesterday':
      return { from: startOfDay(now, -1), to: startOfDay(now) };
    case '7d': // today and the 6 days before
      return { from: startOfDay(now, -6) };
    case '30d':
      return { from: startOfDay(now, -29) };
    case 'month':
      return { from: startOfDay(new Date(now.getFullYear(), now.getMonth(), 1)) };
    case 'all':
      return {};
    case 'custom':
      return {
        from: startOfDay(parseDay(range.from)),
        // The last day is included, so stop at the start of the next one.
        to: startOfDay(parseDay(range.to), 1),
      };
  }
}

/** A YYYY-MM-DD day at midnight local time (without the T00:00 it would be midnight UTC). */
function parseDay(day: string): Date {
  return new Date(`${day}T00:00:00`);
}

/** Midnight of a date, some days later or earlier. undefined for an empty or invalid date. */
function startOfDay(date: Date, addDays = 0): string | undefined {
  if (Number.isNaN(date.getTime())) {
    return undefined;
  }
  // setting the day, not adding 24 hours: a day with a clock change is 23 or 25 hours long.
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + addDays).toISOString();
}

/** The browser's time zone, e.g. Africa/Cairo: the one the ranges above are in. */
export function getTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}
