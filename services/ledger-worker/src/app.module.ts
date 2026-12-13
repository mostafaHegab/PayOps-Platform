import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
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
import { WebhookEventsModule } from './modules/webhook-events/webhook-events.module';
import {
  LEDGER_WEBHOOK_EVENTS_DLQ,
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
    // main queue, its retry queue and its DLQ.
    RabbitmqModule.forRoot({
      exchanges: [WEBHOOK_EVENTS_EXCHANGE],
      queues: [
        LEDGER_WEBHOOK_EVENTS_DLQ,
        LEDGER_WEBHOOK_EVENTS_QUEUE,
        LEDGER_WEBHOOK_EVENTS_RETRY_QUEUE,
      ],
    }),
    HealthModule,
    MetricsModule,
    WebhookEventsModule,
  ],
  // Global, so every HTTP route (probes, metrics) is bounded by HANDLER_TIMEOUT_MS.
  providers: [provideTimeoutInterceptor()],
})
export class AppModule {}
