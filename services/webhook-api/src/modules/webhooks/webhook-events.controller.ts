import {
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  ApiCreateWebhookEventDocs,
  ApiGetDailyWebhookEventsDocs,
  ApiGetWebhookEventDocs,
  ApiGetWebhookEventStatsDocs,
  ApiListWebhookEventsDocs,
  ApiReplayWebhookEventDocs,
  ApiWebhookEventsControllerDocs,
} from './docs';
import {
  CreateWebhookEventDto,
  CreateWebhookEventResponseDto,
  DailyWebhookEventsDto,
  DailyWebhookEventsQueryDto,
  ListWebhookEventsQueryDto,
  ListWebhookEventsResponseDto,
  ReplayWebhookEventResponseDto,
  WebhookEventDetailDto,
  WebhookEventFiltersDto,
  WebhookEventStatsDto,
} from './dto';
import { WebhookEventSource } from './enums';
import { WebhookEventsService } from './webhook-events.service';
import { WebhooksService } from './webhooks.service';

// Endpoints for operations staff. The Ingress serves them on the ops host
// (ops.payops.local), never on the providers' host. NO AUTHENTICATION YET: anyone who can
// reach the ops host can create and replay events. Add authentication before a real deployment.
@ApiWebhookEventsControllerDocs()
@Controller('webhook-events')
export class WebhookEventsController {
  constructor(
    private readonly webhookEvents: WebhookEventsService,
    private readonly webhooks: WebhooksService,
  ) {}

  @Get()
  @ApiListWebhookEventsDocs()
  list(@Query() query: ListWebhookEventsQueryDto): Promise<ListWebhookEventsResponseDto> {
    return this.webhookEvents.list(query);
  }

  // Before ':id': routes match in order, and 'stats' would be taken for an id.
  @Get('stats')
  @ApiGetWebhookEventStatsDocs()
  stats(@Query() filters: WebhookEventFiltersDto): Promise<WebhookEventStatsDto> {
    return this.webhookEvents.stats(filters);
  }

  @Get('stats/daily')
  @ApiGetDailyWebhookEventsDocs()
  daily(@Query() query: DailyWebhookEventsQueryDto): Promise<DailyWebhookEventsDto[]> {
    return this.webhookEvents.daily(query);
  }

  // ParseUUIDPipe: 400 for a malformed id instead of a Postgres "invalid input syntax for
  // type uuid" error surfacing as 500.
  @Get(':id')
  @ApiGetWebhookEventDocs()
  get(@Param('id', ParseUUIDPipe) id: string): Promise<WebhookEventDetailDto> {
    return this.webhookEvents.findById(id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiCreateWebhookEventDocs()
  async create(
    @Body() body: CreateWebhookEventDto,
    @Req() req: Request,
  ): Promise<CreateWebhookEventResponseDto> {
    const { provider, ...event } = body;
    const result = await this.webhooks.store(
      provider,
      event,
      correlationIdOf(req),
      WebhookEventSource.Manual,
    );
    if (result.isDuplicate) {
      // The existing row's id, so ops can open it. Read after the INSERT conflicted, so the
      // row is committed and visible.
      const id = await this.webhooks.findIdByEventId(provider, body.eventId);
      throw new ConflictException({
        statusCode: HttpStatus.CONFLICT,
        message: 'An event with this provider and eventId is already stored',
        id,
      });
    }
    return { id: result.id, published: result.published };
  }

  @Post(':id/replay')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiReplayWebhookEventDocs()
  replay(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ): Promise<ReplayWebhookEventResponseDto> {
    return this.webhooks.replay(id, correlationIdOf(req));
  }
}

/**
 * The request's correlation id. pino-http sets req.id to x-correlation-id (or a new UUID);
 * its type also allows number | object, so narrow it.
 *
 * @param req The Express request.
 * @returns The correlation id, or 'unknown'.
 */
function correlationIdOf(req: Request): string {
  return typeof req.id === 'string' ? req.id : 'unknown';
}
