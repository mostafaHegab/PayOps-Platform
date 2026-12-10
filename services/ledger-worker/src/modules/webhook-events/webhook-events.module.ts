import { Module } from '@nestjs/common';
import { WebhookEventsConsumer } from './webhook-events.consumer';

/** Consumes webhook events from RabbitMQ (queue declared in AppModule's RabbitmqModule). */
@Module({
  providers: [WebhookEventsConsumer],
})
export class WebhookEventsModule {}
