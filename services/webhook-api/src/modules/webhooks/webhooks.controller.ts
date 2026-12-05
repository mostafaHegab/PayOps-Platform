import { Body, Controller, HttpCode, HttpStatus, Logger, Param, Post } from '@nestjs/common';
import { ApiReceiveWebhookDocs, ApiWebhooksControllerDocs } from './docs';
import { WebhookAcceptedDto } from './dto';

@ApiWebhooksControllerDocs()
@Controller('webhooks')
export class WebhooksController {
  private readonly logger = new Logger(WebhooksController.name);

  // TODO(you): protect this route with HMAC signature verification + timestamp window.
  // TODO(you): bound how long a request may take (inbound request timeout).
  // TODO(later): store the raw event and publish to RabbitMQ before returning 202.
  @Post(':provider')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiReceiveWebhookDocs()
  receive(@Param('provider') provider: string, @Body() body: unknown): WebhookAcceptedDto {
    this.logger.log({ provider, hasBody: body !== undefined }, 'webhook received');
    return { status: 'accepted' };
  }
}
