import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@payops/common';
import { WebhookEventEntity } from './entities';
import { WebhooksController } from './webhooks.controller';
import { WebhooksService } from './webhooks.service';

// RabbitmqService comes from the global RabbitmqModule registered in AppModule.
@Module({
  imports: [TypeOrmModule.forFeature([WebhookEventEntity])],
  controllers: [WebhooksController],
  providers: [WebhooksService],
})
export class WebhooksModule {}
