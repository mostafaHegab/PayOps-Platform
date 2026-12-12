import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import { fullJitterDelayMs } from '../../utils';

/** Every outbound call has a timeout: connecting, and each command. */
const CONNECT_TIMEOUT_MS = 5_000;
const COMMAND_TIMEOUT_MS = 2_000;

/** Reconnect backoff: the n-th wait is random in [0, min(MAX, BASE * 2^n)] ("full jitter"). */
export const REDIS_RECONNECT_BASE_DELAY_MS = 500;
export const REDIS_RECONNECT_MAX_DELAY_MS = 30_000;
/**
 * Attempts before giving up (about 5 minutes on average). Then isAlive() turns false, the
 * liveness probe fails and Kubernetes restarts the pod, which starts over cleanly.
 */
export const REDIS_MAX_RECONNECT_ATTEMPTS = 20;

/**
 * One Redis client per service, configured from the REDIS_* settings
 * (see `RedisEnvironmentVariables`). Use `redis.client` for commands.
 *
 * lazyConnect + connect() in onModuleInit: the app fails to start if Redis is unreachable,
 * instead of failing on the first command. quit() on shutdown lets pending replies arrive.
 *
 * maxRetriesPerRequest: 1 so a command fails fast instead of queueing while Redis is down.
 * Redis only holds rebuildable data (cache, rate limits), so callers should treat errors
 * as a cache miss, never as a reason to fail a payment.
 *
 * Reconnect: ioredis reconnects by itself whenever the connection drops; retryStrategy only
 * decides how long to wait before each attempt, or to stop. Its default retries forever with
 * a linear delay (max 2 s) and no jitter; here it is exponential backoff with full jitter,
 * capped at REDIS_MAX_RECONNECT_ATTEMPTS in a row (ioredis resets the count once connected).
 * While reconnecting, commands fail and /readyz reports redis down; after giving up,
 * isAlive() is false.
 */
@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  readonly client: Redis;
  private gaveUp = false;
  /** True between a dropped connection and the next 'ready', to log "reconnected" once. */
  private reconnecting = false;

  /**
   * Creates the client without connecting (lazyConnect); onModuleInit connects.
   * @param config Reads REDIS_HOST and REDIS_PORT.
   */
  constructor(config: ConfigService) {
    this.client = new Redis({
      host: config.getOrThrow<string>('REDIS_HOST'),
      port: config.getOrThrow<number>('REDIS_PORT'),
      lazyConnect: true,
      connectTimeout: CONNECT_TIMEOUT_MS,
      commandTimeout: COMMAND_TIMEOUT_MS,
      maxRetriesPerRequest: 1,
      retryStrategy: (times) => this.retryDelay(times),
    });
    // Without a listener, ioredis prints connection errors as unhandled 'error' events.
    this.client.on('error', (err: Error) => this.logger.error({ err }, 'Redis error'));
    this.client.on('reconnecting', (delayMs: number) => {
      this.reconnecting = true;
      this.logger.warn({ delay_ms: Math.round(delayMs) }, 'Redis connection lost; reconnecting');
    });
    this.client.on('ready', () => {
      if (this.reconnecting) {
        this.reconnecting = false;
        this.logger.log('Redis reconnected');
      }
    });
  }

  /**
   * Connects to Redis. Rejects (and so stops app startup) if Redis doesn't accept the
   * connection within CONNECT_TIMEOUT_MS.
   */
  async onModuleInit(): Promise<void> {
    await this.client.connect();
    this.logger.log('Redis connected');
  }

  /**
   * Sends QUIT on shutdown: Redis answers pending commands first, then closes the connection.
   * After giving up the connection is already closed, so there is nothing to send; if QUIT
   * fails (Redis unreachable), the socket is dropped instead. Never throws.
   */
  async onModuleDestroy(): Promise<void> {
    if (this.client.status === 'end') {
      return;
    }
    try {
      await this.client.quit();
      this.logger.log('Redis connection closed');
    } catch (err) {
      this.logger.warn({ err }, 'Redis QUIT failed; dropping the connection');
      this.client.disconnect();
    }
  }

  /**
   * For liveness: false only after REDIS_MAX_RECONNECT_ATTEMPTS failed in a row. Only a
   * restart helps then. Reconnecting is still "alive" (readiness reports it instead).
   * @returns false once reconnecting has given up.
   */
  isAlive(): boolean {
    return !this.gaveUp;
  }

  /**
   * ioredis retryStrategy: how long to wait before reconnect attempt `times`, or stop.
   * Not called after quit()/disconnect() (a manual close doesn't reconnect).
   * @param times 1 for the first reconnect attempt since the last successful connection.
   * @returns Delay in ms, or null to stop reconnecting (the client then ends).
   */
  private retryDelay(times: number): number | null {
    if (times > REDIS_MAX_RECONNECT_ATTEMPTS) {
      this.gaveUp = true;
      this.logger.error(
        { attempts: REDIS_MAX_RECONNECT_ATTEMPTS },
        'Redis reconnect gave up; liveness now fails so the pod is restarted',
      );
      return null;
    }
    return fullJitterDelayMs(
      times - 1,
      REDIS_RECONNECT_BASE_DELAY_MS,
      REDIS_RECONNECT_MAX_DELAY_MS,
    );
  }
}
