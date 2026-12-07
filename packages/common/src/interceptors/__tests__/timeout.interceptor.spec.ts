import {
  type CallHandler,
  type ExecutionContext,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  delay,
  firstValueFrom,
  interval,
  lastValueFrom,
  of,
  take,
  throwError,
  toArray,
} from 'rxjs';
import { TimeoutInterceptor } from '../timeout.interceptor';

const context = {
  switchToHttp: () => ({ getRequest: () => ({ method: 'POST', path: '/webhooks/mockpay' }) }),
} as unknown as ExecutionContext;

const handler = (source: CallHandler['handle']): CallHandler => ({ handle: source });

describe('TimeoutInterceptor', () => {
  const interceptor = new TimeoutInterceptor(50);
  let warn: jest.SpyInstance;

  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => warn.mockRestore());

  it('passes a response that arrives in time', async () => {
    const result = interceptor.intercept(
      context,
      handler(() => of('ok').pipe(delay(5))),
    );
    await expect(firstValueFrom(result)).resolves.toBe('ok');
    expect(warn).not.toHaveBeenCalled();
  });

  it('fails a slow handler with 503 and logs it', async () => {
    const result = interceptor.intercept(
      context,
      handler(() => of('late').pipe(delay(500))),
    );
    const error = await firstValueFrom(result).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect((error as ServiceUnavailableException).getStatus()).toBe(503);
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ method: 'POST', path: '/webhooks/mockpay', timeoutMs: 50 }),
      'handler timed out',
    );
  });

  it("doesn't turn the handler's own error into 503", async () => {
    const boom = new Error('db down');
    const result = interceptor.intercept(
      context,
      handler(() => throwError(() => boom)),
    );
    await expect(firstValueFrom(result)).rejects.toBe(boom);
  });

  it('only bounds the first emission, so a stream keeps flowing after it starts', async () => {
    // First value at ~30 ms (< 50), later ones at ~60, ~90 ms (> 50 since start).
    const result = interceptor.intercept(
      context,
      handler(() => interval(30).pipe(take(3))),
    );
    await expect(lastValueFrom(result.pipe(toArray()))).resolves.toEqual([0, 1, 2]);
  });
});
