import { Logger } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import type { RabbitmqService } from '../../rabbitmq';
import type { RedisService } from '../../redis';
import { HealthService, READINESS_CHECK_TIMEOUT_MS } from '../health.service';

// Minimal fakes: only the members HealthService uses.
const postgres = (query: () => Promise<unknown>) => ({ query }) as unknown as DataSource;
const redis = (ping: () => Promise<string>, alive = true) =>
  ({ client: { ping }, isAlive: () => alive }) as unknown as RedisService;
const rabbitmq = (healthy: boolean, reason?: string, alive = true) =>
  ({
    isHealthy: () => healthy,
    isAlive: () => alive,
    getBrokenReason: () => reason,
  }) as unknown as RabbitmqService;

const up = () => Promise.resolve([{ '?column?': 1 }]);

describe('HealthService', () => {
  let warn: jest.SpyInstance;
  let log: jest.SpyInstance;

  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('is ok with no checks when the app registers no dependencies', async () => {
    await expect(new HealthService().readiness()).resolves.toEqual({ status: 'ok', checks: {} });
  });

  describe('isAlive', () => {
    it('is alive without RabbitMQ', () => {
      expect(new HealthService().isAlive()).toBe(true);
    });

    it('stays alive while RabbitMQ is down but still reconnecting (readiness handles that)', () => {
      expect(new HealthService(undefined, undefined, rabbitmq(false)).isAlive()).toBe(true);
    });

    it('is not alive once Redis has given up reconnecting', () => {
      const service = new HealthService(
        undefined,
        redis(() => Promise.resolve('PONG'), false),
      );
      expect(service.isAlive()).toBe(false);
    });

    it('is not alive once RabbitMQ has given up reconnecting', () => {
      const service = new HealthService(undefined, undefined, rabbitmq(false, 'gave up', false));
      expect(service.isAlive()).toBe(false);
    });
  });

  it('checks only the dependencies that are present', async () => {
    const service = new HealthService(undefined, undefined, rabbitmq(true));
    await expect(service.readiness()).resolves.toEqual({
      status: 'ok',
      checks: { rabbitmq: 'up' },
    });
  });

  it('is ok when every dependency is up', async () => {
    const service = new HealthService(
      postgres(up),
      redis(() => Promise.resolve('PONG')),
      rabbitmq(true),
    );
    await expect(service.readiness()).resolves.toEqual({
      status: 'ok',
      checks: { postgres: 'up', redis: 'up', rabbitmq: 'up' },
    });
  });

  it('is unavailable when one dependency fails, and says which', async () => {
    const service = new HealthService(
      postgres(() => Promise.reject(new Error('ECONNREFUSED'))),
      undefined,
      rabbitmq(true),
    );
    await expect(service.readiness()).resolves.toEqual({
      status: 'unavailable',
      checks: { postgres: 'down', rabbitmq: 'up' },
    });
  });

  it('reports RabbitMQ down once the connection is broken', async () => {
    const service = new HealthService(undefined, undefined, rabbitmq(false, 'connection closed'));
    await expect(service.readiness()).resolves.toMatchObject({ checks: { rabbitmq: 'down' } });
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ check: 'rabbitmq', err: new Error('connection closed') }),
      'readiness check failed',
    );
  });

  it('reports Redis down when PING fails (e.g. a LOADING error reply)', async () => {
    const service = new HealthService(
      undefined,
      redis(() => Promise.reject(new Error('LOADING Redis is loading the dataset in memory'))),
    );
    await expect(service.readiness()).resolves.toMatchObject({ checks: { redis: 'down' } });
  });

  it('reports a check that hangs as down after the timeout', async () => {
    jest.useFakeTimers();
    const hangs = () => new Promise<never>(() => undefined);
    const service = new HealthService(postgres(hangs), undefined, rabbitmq(true));

    const result = service.readiness();
    await jest.advanceTimersByTimeAsync(READINESS_CHECK_TIMEOUT_MS);

    await expect(result).resolves.toEqual({
      status: 'unavailable',
      checks: { postgres: 'down', rabbitmq: 'up' },
    });
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({
        err: new Error(`postgres check timed out after ${READINESS_CHECK_TIMEOUT_MS} ms`),
      }),
      'readiness check failed',
    );
  });

  it('runs the checks in parallel, so slow checks don’t add up', async () => {
    jest.useFakeTimers();
    const slow = () =>
      new Promise((resolve) => setTimeout(resolve, READINESS_CHECK_TIMEOUT_MS - 100));
    const service = new HealthService(
      postgres(slow),
      redis(() => slow().then(() => 'PONG')),
    );

    const result = service.readiness();
    await jest.advanceTimersByTimeAsync(READINESS_CHECK_TIMEOUT_MS - 100);

    await expect(result).resolves.toMatchObject({ status: 'ok' });
  });

  it('logs only status changes, not every probe', async () => {
    let healthy = false;
    const service = new HealthService(
      postgres(() => (healthy ? up() : Promise.reject(new Error('down')))),
    );

    await service.readiness(); // up -> down: logged
    await service.readiness(); // still down: not logged
    healthy = true;
    await service.readiness(); // down -> up: logged
    await service.readiness(); // still up: not logged

    expect(warn).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith({ check: 'postgres' }, 'readiness check recovered');
  });
});
