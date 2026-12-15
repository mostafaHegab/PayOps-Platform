import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiParam,
} from '@nestjs/swagger';

export const ApiDeleteDeadLetterDocs = (): MethodDecorator =>
  applyDecorators(
    ApiOperation({
      summary: 'Delete a dead letter for good',
      description:
        'For a message that will never be requeued, whatever its status. It cannot be undone; ' +
        'only a log line with the message id remains. No authentication yet.',
    }),
    ApiParam({ name: 'id', format: 'uuid' }),
    ApiNoContentResponse({ description: 'Deleted.' }),
    ApiBadRequestResponse({ description: '`id` is not a UUID.' }),
    ApiNotFoundResponse({ description: 'No dead letter with this id.' }),
  );
