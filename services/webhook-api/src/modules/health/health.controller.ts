import { Controller, Get } from '@nestjs/common';
import { ApiHealthControllerDocs, ApiHealthzDocs, ApiReadyzDocs } from './docs';
import { HealthStatusDto } from './dto';

@ApiHealthControllerDocs()
@Controller()
export class HealthController {
  /** Liveness: the process is up. Never checks dependencies (a DB outage must not restart pods). */
  @Get('healthz')
  @ApiHealthzDocs()
  healthz(): HealthStatusDto {
    return { status: 'ok' };
  }

  /** Readiness: can serve traffic. Add Postgres/RabbitMQ checks here once those exist. */
  @Get('readyz')
  @ApiReadyzDocs()
  readyz(): HealthStatusDto {
    return { status: 'ok' };
  }
}
