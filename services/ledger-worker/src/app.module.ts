import { Module, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_PIPE } from '@nestjs/core';
import {
  DatabaseModule,
  HealthModule,
  MetricsModule,
  RabbitmqModule,
  WEBHOOK_EVENTS_EXCHANGE,
  createLoggerModule,
  provideTimeoutInterceptor,
} from '@payops/common';
import { validateEnv } from './config/env.validation';
import { DeadLettersModule } from './modules/dead-letters/dead-letters.module';
import { LedgerModule } from './modules/ledger/ledger.module';
import { WebhookEventsModule } from './modules/webhook-events/webhook-events.module';
import {
  LEDGER_WEBHOOK_EVENTS_DLQ,
  LEDGER_WEBHOOK_EVENTS_DLQ_HOLD,
  LEDGER_WEBHOOK_EVENTS_QUEUE,
  LEDGER_WEBHOOK_EVENTS_RETRY_QUEUE,
} from './modules/webhook-events/webhook-events.queue';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true, validate: validateEnv }),
    createLoggerModule(),
    // This service's own database (ledger_worker): the ledger and the consumer inbox.
    DatabaseModule.forRoot(),
    // Asserts the exchange webhook-api publishes to (idempotent; same settings on both sides)
    // so the binding works whichever service starts first, then this service's queues: the
    // main queue, its retry queue, its DLQ and the DLQ's hold queue.
    RabbitmqModule.forRoot({
      exchanges: [WEBHOOK_EVENTS_EXCHANGE],
      queues: [
        LEDGER_WEBHOOK_EVENTS_DLQ_HOLD,
        LEDGER_WEBHOOK_EVENTS_DLQ,
        LEDGER_WEBHOOK_EVENTS_QUEUE,
        LEDGER_WEBHOOK_EVENTS_RETRY_QUEUE,
      ],
    }),
    HealthModule,
    MetricsModule,
    LedgerModule,
    WebhookEventsModule,
    DeadLettersModule,
  ],
  providers: [
    // Validates every DTO; whitelist drops unknown properties, transform builds DTO instances
    // (so @Type conversions such as query-string numbers apply).
    { provide: APP_PIPE, useValue: new ValidationPipe({ whitelist: true, transform: true }) },
    // Global, so every HTTP route (probes, metrics) is bounded by HANDLER_TIMEOUT_MS.
    provideTimeoutInterceptor(),
  ],
})
export class AppModule {}
