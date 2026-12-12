import { applyDecorators } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse } from '@nestjs/swagger';
import { ReadyzResponseDto } from '../dto';

export const ApiReadyzDocs = (): MethodDecorator =>
  applyDecorators(
    ApiOperation({
      summary: 'Readiness probe',
      description:
        'The service can accept traffic: every dependency it uses (Postgres, Redis, RabbitMQ) ' +
        'answered within its timeout. Only dependencies the service registers are checked.',
    }),
    ApiOkResponse({ type: ReadyzResponseDto }),
    ApiServiceUnavailableResponse({
      type: ReadyzResponseDto,
      description: 'At least one dependency is down; `checks` says which.',
      example: { status: 'unavailable', checks: { postgres: 'down', rabbitmq: 'up' } },
    }),
  );
