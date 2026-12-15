/**
 * Exponential backoff with full jitter: a random delay in [0, min(maxMs, baseMs * 2^attempt)].
 *
 * The ceiling doubles per attempt so a struggling dependency gets more breathing room each
 * time; the randomness spreads out many clients (pods) that lost the same dependency, so
 * they don't all retry at the same moments and knock it over again.
 *
 * Shared by the RabbitMQ and Redis reconnects, and exported for services (ledger-worker's
 * message retries).
 *
 * @param attempt 0 for the first retry.
 * @param baseMs Ceiling of the first retry.
 * @param maxMs Ceiling never exceeded, however many attempts.
 * @returns Delay in milliseconds.
 */
export function fullJitterDelayMs(attempt: number, baseMs: number, maxMs: number): number {
  const ceiling = Math.min(maxMs, baseMs * 2 ** attempt);
  return Math.random() * ceiling;
}
