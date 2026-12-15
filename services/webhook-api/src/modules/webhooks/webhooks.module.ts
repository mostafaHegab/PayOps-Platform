import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@payops/common';
import { WebhookEventEntity } from './entities';
import { WebhookEventsController } from './webhook-events.controller';
import { WebhookEventsService } from './webhook-events.service';
import { WebhooksController } from './webhooks.controller';
import { WebhooksService } from './webhooks.service';

// RabbitmqService comes from the global RabbitmqModule registered in AppModule.
// Two controllers: WebhooksController ingests provider webhooks (providers' host);
// WebhookEventsController serves operations staff (ops host).
@Module({
  imports: [TypeOrmModule.forFeature([WebhookEventEntity])],
  controllers: [WebhooksController, WebhookEventsController],
  providers: [WebhooksService, WebhookEventsService],
})
export class WebhooksModule {}
