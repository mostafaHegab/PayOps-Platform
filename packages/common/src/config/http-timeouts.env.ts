import { IsInt, Min } from 'class-validator';
import type { EnvClass } from './connections.env';

/**
 * Adds the HTTP timeout settings every service's HTTP server uses (see TimeoutInterceptor,
 * applyHttpServerTimeouts and TimedExpressAdapter). Defaults suit a service behind a load
 * balancer with a 60 s idle timeout; a service overrides a default by redeclaring the field.
 * @param Base Class to extend (usually the result of a previous mixin).
 * @returns A subclass of `Base` with HANDLER_TIMEOUT_MS and the HTTP_*_TIMEOUT_MS fields.
 */
export function HttpTimeoutsEnvironmentVariables<TBase extends EnvClass>(Base: TBase) {
  class HttpTimeoutsEnvironmentVariables extends Base {
    /**
     * Max time our code (guards excluded, handler included) may take before we answer 503,
     * so a stuck dependency fails fast and the caller retries instead of timing out on us.
     */
    @IsInt()
    @Min(1)
    HANDLER_TIMEOUT_MS: number = 5_000;

    /** Node http.Server: max time to receive the request headers (slowloris protection). */
    @IsInt()
    @Min(1)
    HTTP_HEADERS_TIMEOUT_MS: number = 10_000;

    /** Node http.Server: max time to receive the entire request, headers + body. */
    @IsInt()
    @Min(1)
    HTTP_REQUEST_TIMEOUT_MS: number = 15_000;

    /**
     * Node http.Server: how long an idle keep-alive connection stays open. Must be longer
     * than the load balancer's idle timeout, or the LB may reuse a socket we just closed (502).
     */
    @IsInt()
    @Min(1)
    HTTP_KEEP_ALIVE_TIMEOUT_MS: number = 65_000;
  }
  return HttpTimeoutsEnvironmentVariables;
}

/**
 * Cross-field rules for the HTTP timeouts, for `createEnvValidator`'s `extraChecks`.
 * @param env The validated environment.
 * @returns One message per broken rule; empty when the settings are consistent.
 */
export function checkHttpTimeouts(env: {
  HTTP_HEADERS_TIMEOUT_MS: number;
  HTTP_REQUEST_TIMEOUT_MS: number;
}): string[] {
  // Node rejects a headers timeout longer than the whole-request timeout.
  return env.HTTP_HEADERS_TIMEOUT_MS > env.HTTP_REQUEST_TIMEOUT_MS
    ? [' - HTTP_HEADERS_TIMEOUT_MS must be <= HTTP_REQUEST_TIMEOUT_MS']
    : [];
}
