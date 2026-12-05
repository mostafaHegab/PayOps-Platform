import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Logger,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiReceiveWebhookDocs, ApiWebhooksControllerDocs } from './docs';
import { ReceiveWebhookDto, WebhookAcceptedDto } from './dto';
import { WebhookSignatureGuard } from './guards';

@ApiWebhooksControllerDocs()
@Controller('webhooks')
export class WebhooksController {
  private readonly logger = new Logger(WebhooksController.name);

  // Request flow: WebhookSignatureGuard (401) -> ValidationPipe on the body (400) -> handler.
  // TODO(later): store the raw event, dedupe on (provider, event_id), publish to RabbitMQ.
  @Post(':provider')
  @HttpCode(HttpStatus.ACCEPTED)
  @UseGuards(WebhookSignatureGuard)
  @ApiReceiveWebhookDocs()
  receive(
    @Param('provider') provider: string,
    @Body() event: ReceiveWebhookDto,
  ): WebhookAcceptedDto {
    // Identifiers only: no amounts or metadata in logs.
    this.logger.log(
      {
        provider,
        event_id: event.event_id,
        transaction_id: event.transaction_id,
        operation: event.operation,
        status: event.status,
      },
      'webhook received',
    );
    return { status: 'accepted' };
  }
}
