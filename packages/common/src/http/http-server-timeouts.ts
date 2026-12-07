import type { Server } from 'node:http';
import type { ConfigService } from '@nestjs/config';

export interface HttpServerTimeouts {
  headersTimeoutMs: number;
  requestTimeoutMs: number;
  keepAliveTimeoutMs: number;
}

/**
 * Protects the server from slow or idle clients. These act at the socket level, before
 * Nest sees the request, so they complement (not replace) the handler TimeoutInterceptor.
 *
 * - headersTimeout: a client trickling headers one byte at a time (slowloris) is cut off.
 * - requestTimeout: same for the whole request including the body. Node answers 408.
 * - keepAliveTimeout: idle keep-alive sockets close after this. Keep it longer than the
 *   load balancer's idle timeout so the LB never sends a request on a socket we're closing.
 *
 * Node checks headers/request timeouts on an interval (connectionsCheckingInterval, 30 s by
 * default), so enforcement can be up to that much later than the configured value. The app
 * uses TimedExpressAdapter to bring that down to 1 s.
 */
export function applyHttpServerTimeouts(server: Server, timeouts: HttpServerTimeouts): void {
  server.headersTimeout = timeouts.headersTimeoutMs;
  server.requestTimeout = timeouts.requestTimeoutMs;
  server.keepAliveTimeout = timeouts.keepAliveTimeoutMs;
}

/**
 * Reads the HTTP_*_TIMEOUT_MS settings (HttpTimeoutsEnvironmentVariables) from config.
 * @param config The app's ConfigService; the env must include HttpTimeoutsEnvironmentVariables.
 * @returns The timeouts in the shape applyHttpServerTimeouts expects.
 * @throws Error if a setting is missing (the env class wasn't mixed in).
 */
export function readHttpServerTimeouts(config: ConfigService): HttpServerTimeouts {
  return {
    headersTimeoutMs: config.getOrThrow<number>('HTTP_HEADERS_TIMEOUT_MS'),
    requestTimeoutMs: config.getOrThrow<number>('HTTP_REQUEST_TIMEOUT_MS'),
    keepAliveTimeoutMs: config.getOrThrow<number>('HTTP_KEEP_ALIVE_TIMEOUT_MS'),
  };
}
