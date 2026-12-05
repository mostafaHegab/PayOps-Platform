import { applyDecorators } from '@nestjs/common';
import { ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { HealthStatusDto } from '../dto';

export const ApiReadyzDocs = (): MethodDecorator =>
  applyDecorators(
    ApiOperation({ summary: 'Readiness probe', description: 'The service can accept traffic.' }),
    ApiOkResponse({ type: HealthStatusDto }),
  );
