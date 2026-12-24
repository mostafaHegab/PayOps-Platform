/**
 * Formats an amount for display. The only place minor units become a decimal, and it's done
 * on the digits, never by dividing: money doesn't pass through floating point.
 *
 * @param amountMinor Integer amount in minor units, e.g. 15000.
 * @param currency ISO 4217 code, e.g. USD.
 * @param locale How to write it; components get it from useI18n.
 * @returns For example "$150.00".
 */
export function formatMoney(amountMinor: number, currency: string, locale = 'en-US'): string {
  const formatter = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    // Arabic gets "150.00 USD": right-to-left text would show the symbol "US$" as "$US".
    currencyDisplay: locale.startsWith('ar') ? 'code' : 'symbol',
  });
  // 2 for USD, 0 for JPY, 3 for KWD.
  const decimals = formatter.resolvedOptions().maximumFractionDigits ?? 2;
  const sign = amountMinor < 0 ? '-' : '';
  const digits = String(Math.abs(amountMinor)).padStart(decimals + 1, '0');
  const split = digits.length - decimals;
  const decimal = decimals === 0 ? digits : `${digits.slice(0, split)}.${digits.slice(split)}`;
  // Intl formats a numeric string exactly, without turning it into a number first.
  return formatter.format(`${sign}${decimal}` as Intl.StringNumericLiteral);
}

/** Turns the values of the API into texts, for one locale. */
export interface Formatters {
  /** Minor units of a currency: see formatMoney above. */
  formatMoney: (amountMinor: number, currency: string) => string;
  formatNumber: (value: number) => string;
  /** A ratio: 0.955 is "95.5%". */
  formatPercent: (ratio: number) => string;
  /** An ISO time from the API (UTC), in the viewer's time zone: "Dec 10, 2026, 3:57:49 PM". */
  formatDateTime: (iso: string) => string;
  /** Only the date of such a time: "Dec 10, 2026". */
  formatDate: (iso: string) => string;
  /** Only the time, without the seconds: "3:57 PM". */
  formatTime: (iso: string) => string;
  /** "Dec 10" */
  formatShortDay: (date: Date) => string;
  /** "Thu, Dec 10" */
  formatWeekday: (date: Date) => string;
  /** "Thursday, December 10, 2026" */
  formatLongDay: (date: Date) => string;
}

/**
 * Makes the formatters of a locale. Each Intl object is made once, not for every value: making
 * one is slow, and a table formats hundreds of values.
 */
export function createFormatters(locale: string): Formatters {
  const number = new Intl.NumberFormat(locale);
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 });
  const date = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, options);
  const dateTime = date({ dateStyle: 'medium', timeStyle: 'medium' });
  const dateOnly = date({ dateStyle: 'medium' });
  const timeOnly = date({ timeStyle: 'short' });
  const shortDay = date({ month: 'short', day: 'numeric' });
  const weekday = date({ weekday: 'short', month: 'short', day: 'numeric' });
  const longDay = date({ dateStyle: 'full' });

  return {
    formatMoney: (amountMinor, currency) => formatMoney(amountMinor, currency, locale),
    formatNumber: (value) => number.format(value),
    formatPercent: (ratio) => percent.format(ratio),
    formatDateTime: (iso) => dateTime.format(new Date(iso)),
    formatDate: (iso) => dateOnly.format(new Date(iso)),
    formatTime: (iso) => timeOnly.format(new Date(iso)),
    formatShortDay: (day) => shortDay.format(day),
    formatWeekday: (day) => weekday.format(day),
    formatLongDay: (day) => longDay.format(day),
  };
}
