import { randomUUID } from 'node:crypto';
import type { DynamicModule } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';

export const CORRELATION_HEADER = 'x-correlation-id';
const SAFE_CORRELATION_ID = /^[A-Za-z0-9_-]{1,128}$/;

export interface LoggingOptions {
  /** Extra pino redact paths, e.g. 'req.headers["x-payment-signature"]'. */
  redact?: string[];
}

/**
 * Pino JSON logging with a top-level `correlation_id` on every line. Needs ConfigModule
 * registered globally (reads LOG_LEVEL).
 */
export function createLoggerModule(options: LoggingOptions = {}): DynamicModule {
  return LoggerModule.forRootAsync({
    inject: [ConfigService],
    useFactory: (config: ConfigService) => ({
      pinoHttp: {
        level: config.get<string>('LOG_LEVEL', 'info'),
        // Reuse the caller's correlation id (only if it looks sane: it is untrusted input that
        // ends up in every log line), otherwise mint one; echo it back on the response.
        genReqId: (req, res) => {
          const incoming = req.headers[CORRELATION_HEADER];
          const id =
            typeof incoming === 'string' && SAFE_CORRELATION_ID.test(incoming)
              ? incoming
              : randomUUID();
          res.setHeader(CORRELATION_HEADER, id);
          return id;
        },
        // Top-level `correlation_id` on every log line of the request, including Logger calls.
        customProps: (req) => ({ correlation_id: req.id }),
        // Never log auth material.
        redact: ['req.headers.authorization', ...(options.redact ?? [])],
        // Probes and scrapes are frequent and uninteresting.
        autoLogging: {
          ignore: (req) => ['/healthz', '/readyz', '/metrics'].includes(req.url ?? ''),
        },
      },
    }),
  });
}
