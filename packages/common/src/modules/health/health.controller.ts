import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiHealthControllerDocs, ApiHealthzDocs, ApiReadyzDocs } from './docs';
import { HealthStatusDto, ReadyzResponseDto } from './dto';
import { ReadinessStatus } from './enums';
import { HealthService } from './health.service';

@ApiHealthControllerDocs()
@Controller()
export class HealthController {
  constructor(private readonly health: HealthService) {}

  /**
   * Liveness: the process works. Never checks whether dependencies are up (a DB outage must
   * not restart every pod); fails only when a restart is the fix (see HealthService.isAlive).
   */
  @Get('healthz')
  @ApiHealthzDocs()
  healthz(): HealthStatusDto {
    if (!this.health.isAlive()) {
      throw new ServiceUnavailableException();
    }
    return { status: 'ok' };
  }

  /** Readiness: every dependency the service uses answers. 503 takes the pod out of the Service. */
  @Get('readyz')
  @ApiReadyzDocs()
  async readyz(): Promise<ReadyzResponseDto> {
    const result = await this.health.readiness();
    if (result.status !== ReadinessStatus.Ok) {
      // An object argument becomes the response body as is, so 503 carries the same shape.
      throw new ServiceUnavailableException(result);
    }
    return result;
  }
}
