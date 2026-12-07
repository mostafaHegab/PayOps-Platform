import {
  Body,
  Controller,
  HttpStatus,
  Logger,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ApiReceiveWebhookDocs, ApiWebhooksControllerDocs } from './docs';
import { ReceiveWebhookDto, ReceiveWebhookResponseDto } from './dto';
import { WebhookReceiptStatus } from './enums';
import { WebhookSignatureGuard } from './guards';
import { WebhooksService } from './webhooks.service';

@ApiWebhooksControllerDocs()
@Controller('webhooks')
export class WebhooksController {
  private readonly logger = new Logger(WebhooksController.name);

  constructor(private readonly webhooksService: WebhooksService) {}

  // Request flow: WebhookSignatureGuard (401) → ValidationPipe (400) → handler → store + publish.
  @Post(':provider')
  @UseGuards(WebhookSignatureGuard)
  @ApiReceiveWebhookDocs()
  async receive(
    @Param('provider') provider: string,
    @Body() event: ReceiveWebhookDto,
    // pino-http sets req.id to the request's correlation id (x-correlation-id, or a new UUID).
    @Req() req: Request,
    // passthrough: NestJS still sends the return value; we can call res.status() to override it.
    @Res({ passthrough: true }) res: Response,
  ): Promise<ReceiveWebhookResponseDto> {
    // Identifiers only: no amounts or metadata in logs.
    this.logger.log(
      {
        provider,
        event_id: event.eventId,
        transaction_id: event.transactionId,
        operation: event.operation,
        status: event.status,
      },
      'webhook received',
    );

    // createLoggerModule's genReqId always sets a string; pino-http's type also allows
    // number | object, so narrow it instead of risking "[object Object]" in the headers.
    const correlationId = typeof req.id === 'string' ? req.id : 'unknown';
    const { isDuplicate } = await this.webhooksService.store(provider, event, correlationId);

    if (isDuplicate) {
      res.status(HttpStatus.OK);
      return { status: WebhookReceiptStatus.Duplicate };
    }

    res.status(HttpStatus.ACCEPTED);
    return { status: WebhookReceiptStatus.Accepted };
  }
}
