import { applyDecorators } from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiParam,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { RequeueDeadLetterResponseDto } from '../dto';

export const ApiRequeueDeadLetterDocs = (): MethodDecorator =>
  applyDecorators(
    ApiOperation({
      summary: 'Send a dead letter back for another attempt',
      description:
        'Publishes it to the queue it failed in, with a fresh set of attempts, and marks it ' +
        'requeued. Fix the cause first. The message id is kept, so an event that was recorded ' +
        'meanwhile is not recorded twice. No authentication yet.',
    }),
    ApiParam({ name: 'id', format: 'uuid' }),
    ApiAcceptedResponse({ type: RequeueDeadLetterResponseDto }),
    ApiBadRequestResponse({ description: '`id` is not a UUID.' }),
    ApiNotFoundResponse({ description: 'No dead letter with this id.' }),
    ApiConflictResponse({ description: 'Already requeued.' }),
    ApiUnprocessableEntityResponse({
      description: 'The body is not JSON; the consumer would reject it again.',
    }),
  );
