import { fullJitterDelayMs } from '@payops/common';
import { QueryFailedError } from 'typeorm';

/** Deliveries before a message goes to the DLQ: the first one plus 4 retries. */
export const MAX_DELIVERY_ATTEMPTS = 5;
/** Ceiling of the first retry's delay; doubles per retry. */
export const RETRY_BASE_DELAY_MS = 1_000;
/** No retry waits longer than this. */
export const RETRY_MAX_DELAY_MS = 60_000;
/** Header counting the failed deliveries so far (absent on the first delivery). */
export const RETRY_ATTEMPT_HEADER = 'x-retry-attempt';

/**
 * A unique id given to a message when it's sent to the DLQ. DeadLettersConsumer uses it as the
 * failed_messages primary key, so a DLQ message delivered twice is stored once.
 */
export const DEAD_LETTER_ID_HEADER = 'x-dead-letter-id';

/** Why a message was dead-lettered by this service: not-retryable or retries-exhausted. */
export const DEAD_LETTER_REASON_HEADER = 'x-dead-letter-reason';

/** The error that sent it to the retry queue or DLQ: name and message, without values. */
export const LAST_ERROR_HEADER = 'x-last-error';

/** The failed_messages id a message was requeued from (POST /dead-letters/:id/requeue). */
export const REQUEUED_FROM_HEADER = 'x-requeued-from';

/** A message that can never be processed as it is (bad shape, inconsistent ids): no retry. */
export class InvalidMessageError extends Error {
  override readonly name = 'InvalidMessageError';
}

/**
 * Whether trying the same message again could succeed. Retried: anything that looks
 * transient (connection lost, timeouts, deadlocks, serialization failures, Postgres
 * restarting). Not retried: invalid messages, and Postgres errors about the data or the SQL
 * itself (SQLSTATE classes 22 data exception, 23 constraint violation, 42 syntax or
 * undefined object), which fail the same way every time.
 *
 * @param err What processing threw.
 * @returns true to retry with backoff, false to dead-letter at once.
 */
export function isRetryable(err: unknown): boolean {
  if (err instanceof InvalidMessageError) {
    return false;
  }
  if (err instanceof QueryFailedError) {
    const code = (err.driverError as { code?: unknown }).code;
    if (typeof code === 'string' && ['22', '23', '42'].includes(code.slice(0, 2))) {
      return false;
    }
  }
  return true;
}

/**
 * Failed deliveries so far, from the retry header.
 *
 * @param headers The message's AMQP headers.
 * @returns 0 on the first delivery.
 */
export function failedAttempts(headers: Record<string, unknown>): number {
  const value = headers[RETRY_ATTEMPT_HEADER];
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : 0;
}

/**
 * How long to park a message before its next delivery: exponential backoff with full jitter
 * (CLAUDE.md), so many messages failing together don't all come back at the same moment.
 *
 * @param failed Failed deliveries so far, including the one that just failed (1 or more).
 * @returns Delay in milliseconds, at most RETRY_MAX_DELAY_MS.
 */
export function retryDelayMs(failed: number): number {
  return fullJitterDelayMs(failed - 1, RETRY_BASE_DELAY_MS, RETRY_MAX_DELAY_MS);
}

/**
 * A short, log- and header-safe description of an error: its name and message, cut to 300
 * characters. Never the driver's `detail`, which can contain row values.
 *
 * @param err Anything thrown.
 * @returns E.g. "QueryFailedError: connection terminated".
 */
export function describeError(err: unknown): string {
  const text = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  return text.length > 300 ? `${text.slice(0, 297)}...` : text;
}
