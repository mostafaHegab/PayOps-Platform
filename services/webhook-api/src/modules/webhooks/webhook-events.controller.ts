import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  ApiGetWebhookEventDocs,
  ApiListWebhookEventsDocs,
  ApiWebhookEventsControllerDocs,
} from './docs';
import {
  ListWebhookEventsQueryDto,
  ListWebhookEventsResponseDto,
  WebhookEventDetailDto,
} from './dto';
import { WebhookEventsService } from './webhook-events.service';

// Read endpoints for operations staff. A separate path from /webhooks on purpose: the Ingress
// routes only /webhooks/* to the internet, so these stay inside the cluster until the ops
// console adds authentication. Don't move them under /webhooks without adding auth first.
@ApiWebhookEventsControllerDocs()
@Controller('webhook-events')
export class WebhookEventsController {
  constructor(private readonly webhookEvents: WebhookEventsService) {}

  @Get()
  @ApiListWebhookEventsDocs()
  list(@Query() query: ListWebhookEventsQueryDto): Promise<ListWebhookEventsResponseDto> {
    return this.webhookEvents.list(query);
  }

  // ParseUUIDPipe: 400 for a malformed id instead of a Postgres "invalid input syntax for
  // type uuid" error surfacing as 500.
  @Get(':id')
  @ApiGetWebhookEventDocs()
  get(@Param('id', ParseUUIDPipe) id: string): Promise<WebhookEventDetailDto> {
    return this.webhookEvents.findById(id);
  }
}
