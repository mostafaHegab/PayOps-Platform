import { applyDecorators } from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiParam,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { ReplayWebhookEventResponseDto } from '../dto';

export const ApiReplayWebhookEventDocs = (): MethodDecorator =>
  applyDecorators(
    ApiOperation({
      summary: 'Publish a stored event again',
      description:
        'For an event whose processing was lost or failed. The copy keeps the original ' +
        'message id, so consumers that already processed it skip it: replaying is safe to ' +
        'repeat. No authentication yet.',
    }),
    ApiParam({ name: 'id', format: 'uuid', description: "The event's `id` (not `eventId`)." }),
    ApiAcceptedResponse({ type: ReplayWebhookEventResponseDto }),
    ApiBadRequestResponse({ description: '`id` is not a UUID.' }),
    ApiNotFoundResponse({ description: 'No event with this id.' }),
    ApiUnprocessableEntityResponse({
      description: 'The event moves no money, so it was never published and nothing consumes it.',
    }),
  );
