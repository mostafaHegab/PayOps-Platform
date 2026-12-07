import { Module, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_PIPE } from '@nestjs/core';
import {
  DatabaseModule,
  HealthModule,
  MetricsModule,
  RabbitmqModule,
  createLoggerModule,
  provideTimeoutInterceptor,
} from '@payops/common';
import { validateEnv } from './config/env.validation';
import { WEBHOOK_EVENTS_EXCHANGE } from './modules/webhooks/webhook-events.messaging';
import { WebhooksModule } from './modules/webhooks/webhooks.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true, validate: validateEnv }),
    // Never log signatures.
    createLoggerModule({ redact: ['req.headers["x-payment-signature"]'] }),
    // This service's own database (webhook_api; feature modules register their entities)
    // and the exchanges it publishes to.
    DatabaseModule.forRoot(),
    RabbitmqModule.forRoot({ exchanges: [WEBHOOK_EVENTS_EXCHANGE] }),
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
    // Global, so every route (health probes included) is bounded by HANDLER_TIMEOUT_MS.
    provideTimeoutInterceptor(),
  ],
})
export class AppModule {}
