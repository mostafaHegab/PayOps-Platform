import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  Logger,
  type NestInterceptor,
  type Provider,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_INTERCEPTOR } from '@nestjs/core';
import type { Request } from 'express';
import { type Observable, throwError, timeout } from 'rxjs';

/**
 * Fails a request with 503 if the handler hasn't produced a response within `ms`.
 *
 * What it bounds: everything after guards (interceptors + pipes + handler). Middleware and
 * guards run before interceptors, so they are not covered.
 *
 * What it does NOT do: cancel the work. Timing out unsubscribes from the handler's
 * Observable, but a DB query or publish that's already in flight keeps running and may
 * still commit after the client got 503. That is safe only for idempotent handlers (e.g.
 * webhook ingestion, where the provider retries and the duplicate is detected on
 * (provider, event_id)). Real cancellation needs an AbortSignal passed down.
 *
 * HTTP only: it reads the Express request for its log line. Queue message handlers need
 * their own per-message timeout.
 *
 * Why 503: it tells the provider "temporary, retry later". 408 means the *client* was too
 * slow to send the request (Node's http.Server timeouts cover that), and 504 is for gateways.
 */
@Injectable()
export class TimeoutInterceptor implements NestInterceptor {
  private readonly logger = new Logger(TimeoutInterceptor.name);

  /** @param ms Time limit in milliseconds (HANDLER_TIMEOUT_MS). */
  constructor(private readonly ms: number) {}

  /**
   * Wraps the handler's Observable with a timeout on its first emission. On timeout, logs
   * the method and path and fails with 503.
   * @param context Used to read the request for the log line.
   * @param next The rest of the pipeline (pipes + handler).
   * @returns The handler's response, or an error Observable with ServiceUnavailableException.
   */
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      // `first` bounds the time to the first emission only. A plain handler emits once, so
      // this is the whole request; a streaming (SSE) handler isn't cut off after it starts.
      timeout({
        first: this.ms,
        with: () => {
          const req = context.switchToHttp().getRequest<Request>();
          this.logger.warn(
            { method: req.method, path: req.path, timeoutMs: this.ms },
            'handler timed out',
          );
          return throwError(() => new ServiceUnavailableException('Request timed out'));
        },
      }),
    );
  }
}

/**
 * Registers TimeoutInterceptor globally with the limit from HANDLER_TIMEOUT_MS
 * (HttpTimeoutsEnvironmentVariables). Add it to the root module's `providers`. A provider
 * rather than app.useGlobalInterceptors() so it gets config via DI and also applies in tests
 * that build the module.
 * @returns The APP_INTERCEPTOR provider.
 */
export function provideTimeoutInterceptor(): Provider {
  return {
    provide: APP_INTERCEPTOR,
    inject: [ConfigService],
    useFactory: (config: ConfigService) =>
      new TimeoutInterceptor(config.getOrThrow<number>('HANDLER_TIMEOUT_MS')),
  };
}
