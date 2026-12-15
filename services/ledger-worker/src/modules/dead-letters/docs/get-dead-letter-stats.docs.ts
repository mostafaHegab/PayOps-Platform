import { applyDecorators } from '@nestjs/common';
import { ApiBadRequestResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { DeadLetterStatsDto } from '../dto';

export const ApiGetDeadLetterStatsDocs = (): MethodDecorator =>
  applyDecorators(
    ApiOperation({
      summary: 'Count dead letters per status',
      description:
        'Takes the same filters as the list, so it describes the same messages. No ' +
        'authentication yet.',
    }),
    ApiOkResponse({ type: DeadLetterStatsDto }),
    ApiBadRequestResponse({ description: 'Invalid filter.' }),
  );
