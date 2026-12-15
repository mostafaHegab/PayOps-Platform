import { applyDecorators } from '@nestjs/common';
import { ApiBadRequestResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { WebhookEventStatsDto } from '../dto';

export const ApiGetWebhookEventStatsDocs = (): MethodDecorator =>
  applyDecorators(
    ApiOperation({
      summary: 'Count stored webhook events by status',
      description:
        'Takes the same filters as the list, so the counts describe the same events. Counted ' +
        'per request: give a received range on a large table. For operations staff (ops ' +
        'host); no authentication yet.',
    }),
    ApiOkResponse({ type: WebhookEventStatsDto }),
    ApiBadRequestResponse({ description: 'Invalid filter.' }),
  );
