import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
} from '@nestjs/swagger';
import { FailedMessageDetailDto } from '../dto';

export const ApiGetDeadLetterDocs = (): MethodDecorator =>
  applyDecorators(
    ApiOperation({
      summary: 'Get one dead letter with its headers and body',
      description: 'No authentication yet.',
    }),
    ApiParam({ name: 'id', format: 'uuid' }),
    ApiOkResponse({ type: FailedMessageDetailDto }),
    ApiBadRequestResponse({ description: '`id` is not a UUID.' }),
    ApiNotFoundResponse({ description: 'No dead letter with this id.' }),
  );
