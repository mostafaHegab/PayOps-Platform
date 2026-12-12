import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import {
  REDIS_MAX_RECONNECT_ATTEMPTS,
  REDIS_RECONNECT_BASE_DELAY_MS,
  REDIS_RECONNECT_MAX_DELAY_MS,
  RedisService,
} from '../redis.service';

const config = {
  getOrThrow: (key: string) => ({ REDIS_HOST: 'redis', REDIS_PORT: 6379 })[key],
} as unknown as ConfigService;

// lazyConnect: constructing the service opens no connection, so these tests need no Redis.
describe('RedisService reconnect', () => {
  let service: RedisService;
  let warn: jest.SpyInstance;
  let log: jest.SpyInstance;
  let error: jest.SpyInstance;

  /** The retryStrategy ioredis calls before each reconnect attempt. */
  const retryStrategy = (times: number): number | void | null => {
    const strategy = service.client.options.retryStrategy;
    if (!strategy) {
      throw new Error('retryStrategy not set');
    }
    return strategy(times);
  };

  /** ioredis keeps `status` as a plain (typed read-only) field, so set it directly. */
  const setStatus = (status: string) => {
    (service.client as unknown as { status: string }).status = status;
  };

  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    error = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    service = new RedisService(config);
  });

  afterEach(() => {
    service.client.disconnect();
    jest.restoreAllMocks();
  });

  it('waits with exponential backoff: the ceiling doubles per attempt', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0.5);
    expect(retryStrategy(1)).toBe(REDIS_RECONNECT_BASE_DELAY_MS / 2);
    expect(retryStrategy(2)).toBe(REDIS_RECONNECT_BASE_DELAY_MS);
    expect(retryStrategy(4)).toBe(REDIS_RECONNECT_BASE_DELAY_MS * 4);
  });

  it('never waits longer than the maximum delay', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0.999999);
    expect(retryStrategy(REDIS_MAX_RECONNECT_ATTEMPTS)).toBeLessThan(REDIS_RECONNECT_MAX_DELAY_MS);
  });

  it('keeps reconnecting, and stays alive, up to the attempt limit', () => {
    for (let times = 1; times <= REDIS_MAX_RECONNECT_ATTEMPTS; times++) {
      expect(typeof retryStrategy(times)).toBe('number');
    }
    expect(service.isAlive()).toBe(true);
  });

  it('gives up after the attempt limit and reports not alive', () => {
    expect(retryStrategy(REDIS_MAX_RECONNECT_ATTEMPTS + 1)).toBeNull();
    expect(service.isAlive()).toBe(false);
    expect(error).toHaveBeenCalledWith(
      { attempts: REDIS_MAX_RECONNECT_ATTEMPTS },
      expect.stringContaining('gave up'),
    );
  });

  it('logs a lost connection, then "reconnected" once when ready again', () => {
    service.client.emit('ready'); // initial connect: no "reconnected"
    service.client.emit('reconnecting', 412.7);
    service.client.emit('reconnecting', 980.2);
    service.client.emit('ready');

    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledWith({ delay_ms: 413 }, 'Redis connection lost; reconnecting');
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith('Redis reconnected');
  });

  it('skips QUIT on shutdown once the client has ended (after giving up)', async () => {
    const quit = jest.spyOn(service.client, 'quit');
    setStatus('end');

    await expect(service.onModuleDestroy()).resolves.toBeUndefined();
    expect(quit).not.toHaveBeenCalled();
  });

  it('drops the connection if QUIT fails on shutdown, without throwing', async () => {
    setStatus('ready');
    jest.spyOn(service.client, 'quit').mockRejectedValue(new Error('Connection is closed.'));
    const disconnect = jest.spyOn(service.client, 'disconnect');

    await expect(service.onModuleDestroy()).resolves.toBeUndefined();
    expect(disconnect).toHaveBeenCalled();
  });
});
