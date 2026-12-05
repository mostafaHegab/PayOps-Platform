import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  Logger,
  type NestInterceptor,
  ServiceUnavailableException,
} from '@nestjs/common';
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
 * still commit after the client got 503. That is safe only because webhook processing is
 * idempotent: the provider retries and the duplicate is detected on
 * (provider, provider_event_id). Real cancellation needs an AbortSignal passed down.
 *
 * Why 503: it tells the provider "temporary, retry later". 408 means the *client* was too
 * slow to send the request (Node's http.Server timeouts cover that), and 504 is for gateways.
 */
@Injectable()
export class TimeoutInterceptor implements NestInterceptor {
  private readonly logger = new Logger(TimeoutInterceptor.name);

  constructor(private readonly ms: number) {}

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
