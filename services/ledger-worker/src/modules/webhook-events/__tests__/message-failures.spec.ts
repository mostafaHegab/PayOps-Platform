import { QueryFailedError } from 'typeorm';
import {
  InvalidMessageError,
  RETRY_ATTEMPT_HEADER,
  RETRY_BASE_DELAY_MS,
  RETRY_MAX_DELAY_MS,
  describeError,
  failedAttempts,
  isRetryable,
  retryDelayMs,
} from '../message-failures';

const pgError = (code: string) =>
  new QueryFailedError('SELECT 1', [], Object.assign(new Error('pg'), { code }));

describe('isRetryable', () => {
  it('never retries an invalid message', () => {
    expect(isRetryable(new InvalidMessageError('bad'))).toBe(false);
  });

  it.each(['22P02', '23505', '23514', '42P01', '42703'])('does not retry SQLSTATE %s', (code) => {
    expect(isRetryable(pgError(code))).toBe(false);
  });

  it.each(['40001', '40P01', '57P01', '53300', '08006'])('retries SQLSTATE %s', (code) => {
    expect(isRetryable(pgError(code))).toBe(true);
  });

  it('retries errors that are not from Postgres (connection refused, timeouts)', () => {
    expect(isRetryable(new Error('connect ECONNREFUSED'))).toBe(true);
    expect(isRetryable('a string')).toBe(true);
  });
});

describe('failedAttempts', () => {
  it('is 0 without the header', () => {
    expect(failedAttempts({})).toBe(0);
  });

  it('reads a positive integer header', () => {
    expect(failedAttempts({ [RETRY_ATTEMPT_HEADER]: 3 })).toBe(3);
  });

  it.each([['3'], [-1], [1.5], [null]])('ignores a malformed header (%p)', (value) => {
    expect(failedAttempts({ [RETRY_ATTEMPT_HEADER]: value })).toBe(0);
  });
});

describe('retryDelayMs', () => {
  afterEach(() => jest.restoreAllMocks());

  it('has the base as the ceiling of the first retry, doubling after', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0.999999);
    expect(retryDelayMs(1)).toBeCloseTo(RETRY_BASE_DELAY_MS, -1);
    expect(retryDelayMs(2)).toBeCloseTo(RETRY_BASE_DELAY_MS * 2, -1);
  });

  it('never exceeds the maximum', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0.999999);
    expect(retryDelayMs(30)).toBeLessThanOrEqual(RETRY_MAX_DELAY_MS);
  });

  it('can be anything from 0 up to the ceiling (full jitter)', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0);
    expect(retryDelayMs(4)).toBe(0);
  });
});

describe('describeError', () => {
  it('gives the name and message', () => {
    expect(describeError(new TypeError('boom'))).toBe('TypeError: boom');
  });

  it('cuts long messages to 300 characters', () => {
    const text = describeError(new Error('x'.repeat(1000)));
    expect(text).toHaveLength(300);
    expect(text.endsWith('...')).toBe(true);
  });
});
