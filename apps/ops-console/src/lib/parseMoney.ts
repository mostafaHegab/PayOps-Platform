/**
 * Turns an amount typed by a person into minor units. It moves the digits, and never
 * multiplies: 1.15 * 100 is 114.99999999999999 in JavaScript.
 *
 * @param text For example "150" or "150.5", in a currency with 2 decimals.
 * @returns For example 15050, or null when it isn't an amount, or is too big to be exact.
 */
export function parseMoney(text: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!match) {
    return null;
  }
  const amountMinor = Number(match[1] + (match[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(amountMinor) ? amountMinor : null;
}
