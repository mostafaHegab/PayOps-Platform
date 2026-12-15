import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOperation,
} from '@nestjs/swagger';
import { CreateWebhookEventDto, CreateWebhookEventResponseDto } from '../dto';

export const ApiCreateWebhookEventDocs = (): MethodDecorator =>
  applyDecorators(
    ApiOperation({
      summary: 'Create an event the provider never delivered',
      description:
        "For operations staff, from the provider's dashboard. Stored with source `manual` and " +
        'deduplicated on (provider, eventId) like a webhook, so if the provider delivers it ' +
        'later, that webhook is a duplicate. Published for the ledger if it moves money. ' +
        'No authentication yet.',
    }),
    ApiBody({ type: CreateWebhookEventDto }),
    ApiCreatedResponse({ type: CreateWebhookEventResponseDto }),
    ApiBadRequestResponse({ description: 'The body failed validation.' }),
    ApiConflictResponse({
      description: 'Already stored; `id` is the existing event.',
      schema: {
        example: {
          statusCode: 409,
          message: 'An event with this provider and eventId is already stored',
          id: '3f0c2a8e-7b1d-4c55-9a51-0f6f1f7c2d10',
        },
      },
    }),
  );
