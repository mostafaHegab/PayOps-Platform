import { HealthController } from '../health.controller';

describe('HealthController', () => {
  const controller = new HealthController();

  it('reports liveness', () => {
    expect(controller.healthz()).toEqual({ status: 'ok' });
  });

  it('reports readiness', () => {
    expect(controller.readyz()).toEqual({ status: 'ok' });
  });
});
