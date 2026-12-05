import { randomUUID } from 'node:crypto';
import { Module, ValidationPipe } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';
import { TimeoutInterceptor } from './common/interceptors/timeout.interceptor';
import { validateEnv } from './config/env.validation';
import { HealthModule } from './modules/health/health.module';
import { MetricsModule } from './modules/metrics/metrics.module';
import { WebhooksModule } from './modules/webhooks/webhooks.module';

const CORRELATION_HEADER = 'x-correlation-id';
const SAFE_CORRELATION_ID = /^[A-Za-z0-9_-]{1,128}$/;

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true, validate: validateEnv }),
    LoggerModule.forRootAsync({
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
          // Never log signatures or auth material.
          redact: ['req.headers.authorization', 'req.headers["x-payment-signature"]'],
          autoLogging: {
            ignore: (req) => ['/healthz', '/readyz', '/metrics'].includes(req.url ?? ''),
          },
        },
      }),
    }),
    HealthModule,
    MetricsModule,
    WebhooksModule,
  ],
  providers: [
    {
      // Validates every @Body()/@Query()/@Param() against its DTO (400 on failure).
      // whitelist: strip properties without decorators (providers add fields over time; we
      //   don't reject them, we just don't let them through to handlers).
      // transform: handlers receive real DTO instances, not plain objects.
      provide: APP_PIPE,
      useValue: new ValidationPipe({ whitelist: true, transform: true }),
    },
    // Global, so every route (health probes included) is bounded. A provider rather than
    // app.useGlobalInterceptors() so it gets config via DI and also applies in e2e tests.
    {
      provide: APP_INTERCEPTOR,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new TimeoutInterceptor(config.getOrThrow<number>('HANDLER_TIMEOUT_MS')),
    },
  ],
})
export class AppModule {}
