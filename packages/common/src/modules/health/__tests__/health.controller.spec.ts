import { ServiceUnavailableException } from '@nestjs/common';
import { ReadinessStatus } from '../enums';
import { HealthController } from '../health.controller';
import type { HealthService } from '../health.service';
import type { ReadyzResponseDto } from '../dto';

const withReadiness = (result: ReadyzResponseDto) =>
  new HealthController({ readiness: () => Promise.resolve(result) } as unknown as HealthService);

describe('HealthController', () => {
  it('reports liveness without checking dependencies', () => {
    const readiness = jest.fn();
    const controller = new HealthController({
      readiness,
      isAlive: () => true,
    } as unknown as HealthService);

    expect(controller.healthz()).toEqual({ status: 'ok' });
    expect(readiness).not.toHaveBeenCalled();
  });

  it('fails liveness with 503 when the process needs a restart', () => {
    const controller = new HealthController({ isAlive: () => false } as unknown as HealthService);

    expect(() => controller.healthz()).toThrow(ServiceUnavailableException);
  });

  it('returns the checks when ready', async () => {
    const body = { status: ReadinessStatus.Ok, checks: {} } as ReadyzResponseDto;
    await expect(withReadiness(body).readyz()).resolves.toEqual(body);
  });

  it('answers 503 with the same body when a dependency is down', async () => {
    const body = {
      status: ReadinessStatus.Unavailable,
      checks: { postgres: 'down' },
    } as ReadyzResponseDto;

    const error = await withReadiness(body)
      .readyz()
      .catch((err: unknown) => err);

    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect((error as ServiceUnavailableException).getStatus()).toBe(503);
    expect((error as ServiceUnavailableException).getResponse()).toEqual(body);
  });
});
