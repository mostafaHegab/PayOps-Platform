import { applyDecorators } from '@nestjs/common';
import { ApiBadRequestResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { ListDeadLettersResponseDto } from '../dto';

export const ApiListDeadLettersDocs = (): MethodDecorator =>
  applyDecorators(
    ApiOperation({
      summary: 'List dead-lettered messages',
      description:
        'Messages that failed for good, newest first, cursor-paginated. Filter by `status` ' +
        '(`pending` = waiting for a decision). No authentication yet.',
    }),
    ApiOkResponse({ type: ListDeadLettersResponseDto }),
    ApiBadRequestResponse({ description: 'Invalid filter, limit or cursor.' }),
  );
