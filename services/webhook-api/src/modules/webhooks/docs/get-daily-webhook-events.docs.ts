import { applyDecorators } from '@nestjs/common';
import { ApiBadRequestResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { DailyWebhookEventsDto } from '../dto';

export const ApiGetDailyWebhookEventsDocs = (): MethodDecorator =>
  applyDecorators(
    ApiOperation({
      summary: 'Count stored webhook events per day',
      description:
        "Oldest day first, with the list's filters. A day without any is left out. Counted per " +
        'request: give a date range on a large table. No authentication yet.',
    }),
    ApiOkResponse({ type: [DailyWebhookEventsDto] }),
    ApiBadRequestResponse({ description: 'Invalid filter, or missing or unknown time zone.' }),
  );
