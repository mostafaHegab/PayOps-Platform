import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
} from '@nestjs/swagger';
import { WebhookEventDetailDto } from '../dto';

export const ApiGetWebhookEventDocs = (): MethodDecorator =>
  applyDecorators(
    ApiOperation({
      summary: 'Get one stored webhook event',
      description: 'Internal: not routed by the Ingress; no authentication yet.',
    }),
    ApiParam({ name: 'id', format: 'uuid', description: "The event's `id` (not `eventId`)." }),
    ApiOkResponse({ type: WebhookEventDetailDto }),
    ApiBadRequestResponse({ description: '`id` is not a UUID.' }),
    ApiNotFoundResponse({ description: 'No event with this id.' }),
  );
