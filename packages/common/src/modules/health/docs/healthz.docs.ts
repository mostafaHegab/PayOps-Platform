import { applyDecorators } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse } from '@nestjs/swagger';
import { HealthStatusDto } from '../dto';

export const ApiHealthzDocs = (): MethodDecorator =>
  applyDecorators(
    ApiOperation({
      summary: 'Liveness probe',
      description:
        'The process is up and working. Does not check whether dependencies are up; fails ' +
        'only when a restart is the fix (e.g. RabbitMQ reconnecting gave up).',
    }),
    ApiOkResponse({ type: HealthStatusDto }),
    ApiServiceUnavailableResponse({ description: 'Restart needed.' }),
  );
