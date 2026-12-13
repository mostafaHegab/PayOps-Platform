import { Module } from '@nestjs/common';
import { LedgerModule } from '../ledger/ledger.module';
import { WebhookEventsConsumer } from './webhook-events.consumer';

/**
 * Consumes money-moving webhook events from RabbitMQ and records them in the ledger. The
 * queues (main, retry, DLQ) are declared in AppModule's RabbitmqModule.
 */
@Module({
  imports: [LedgerModule],
  providers: [WebhookEventsConsumer],
})
export class WebhookEventsModule {}
