import { applyDecorators } from '@nestjs/common';
import { ApiBadRequestResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { ListWebhookEventsResponseDto } from '../dto';

export const ApiListWebhookEventsDocs = (): MethodDecorator =>
  applyDecorators(
    ApiOperation({
      summary: 'List stored webhook events',
      description:
        'Newest first, cursor-paginated: pass `nextCursor` back as `cursor` until it is null. ' +
        'Pages stay consistent while new events arrive (no skipped or repeated rows). ' +
        'Internal: not routed by the Ingress; no authentication yet.',
    }),
    ApiOkResponse({ type: ListWebhookEventsResponseDto }),
    ApiBadRequestResponse({ description: 'Invalid filter, limit or cursor.' }),
  );
