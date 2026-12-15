import { createServer } from 'node:http';
import type { NestApplicationOptions } from '@nestjs/common';
import { ExpressAdapter } from '@nestjs/platform-express';

/**
 * How often Node sweeps open connections to enforce headersTimeout / requestTimeout.
 * Node's default is 30 s, which turns a configured 10 s headers timeout into 10-40 s in
 * practice. A sweep is cheap (it walks the connection list), so 1 s keeps the limits honest.
 */
export const CONNECTIONS_CHECKING_INTERVAL_MS = 1_000;

/**
 * Nest's ExpressAdapter calls `http.createServer(app)` with no options, and
 * connectionsCheckingInterval can only be set at creation time. This adapter recreates the
 * plain-HTTP server with that option after the base setup has run.
 */
export class TimedExpressAdapter extends ExpressAdapter {
  /**
   * Lets Nest create its server, then replaces the plain-HTTP server with one that sweeps
   * connections every CONNECTIONS_CHECKING_INTERVAL_MS. HTTPS servers are left as Nest made them.
   * @param options Nest application options passed to NestFactory.create.
   * @throws Error if `forceCloseConnections` is set (unsupported, see the comment inside).
   */
  override initHttpServer(options: NestApplicationOptions): void {
    if (options?.forceCloseConnections) {
      // The base class attaches connection tracking to the server it created; we'd replace
      // that server and silently lose it. We don't use the option, so refuse it loudly.
      throw new Error('TimedExpressAdapter does not support forceCloseConnections');
    }
    super.initHttpServer(options);
    if (options?.httpsOptions) return; // TLS is terminated by the load balancer; keep Nest's.

    this.httpServer = createServer(
      { connectionsCheckingInterval: CONNECTIONS_CHECKING_INTERVAL_MS },
      this.getInstance(),
    );
  }
}
