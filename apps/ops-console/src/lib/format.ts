/**
 * Formats an amount for display. The only place minor units become a decimal, and it's done
 * on the digits, never by dividing: money doesn't pass through floating point.
 *
 * @param amountMinor Integer amount in minor units, e.g. 15000.
 * @param currency ISO 4217 code, e.g. USD.
 * @returns For example "$150.00".
 */
export function formatMoney(amountMinor: number, currency: string): string {
  const formatter = new Intl.NumberFormat('en-US', { style: 'currency', currency });
  // 2 for USD, 0 for JPY, 3 for KWD.
  const decimals = formatter.resolvedOptions().maximumFractionDigits ?? 2;
  const sign = amountMinor < 0 ? '-' : '';
  const digits = String(Math.abs(amountMinor)).padStart(decimals + 1, '0');
  const split = digits.length - decimals;
  const decimal = decimals === 0 ? digits : `${digits.slice(0, split)}.${digits.slice(split)}`;
  // Intl formats a numeric string exactly, without turning it into a number first.
  return formatter.format(`${sign}${decimal}` as Intl.StringNumericLiteral);
}

const dateTime = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'medium' });

/**
 * @param iso ISO 8601 time from the API (UTC).
 * @returns The time in the viewer's time zone, e.g. "Dec 10, 2026, 3:57:49 PM".
 */
export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso));
}
