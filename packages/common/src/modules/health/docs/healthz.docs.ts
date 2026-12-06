import { applyDecorators } from '@nestjs/common';
import { ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { HealthStatusDto } from '../dto';

export const ApiHealthzDocs = (): MethodDecorator =>
  applyDecorators(
    ApiOperation({
      summary: 'Liveness probe',
      description: 'The process is up. No dependency checks.',
    }),
    ApiOkResponse({ type: HealthStatusDto }),
  );
