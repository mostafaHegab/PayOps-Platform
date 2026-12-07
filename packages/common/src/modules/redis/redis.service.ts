import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';

/** Every outbound call has a timeout: connecting, and each command. */
const CONNECT_TIMEOUT_MS = 5_000;
const COMMAND_TIMEOUT_MS = 2_000;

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
 */
@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  readonly client: Redis;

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
    });
    // Without a listener, ioredis prints connection errors as unhandled 'error' events.
    this.client.on('error', (err: Error) => this.logger.error({ err }, 'Redis error'));
  }

  /**
   * Connects to Redis. Rejects (and so stops app startup) if Redis doesn't accept the
   * connection within CONNECT_TIMEOUT_MS.
   */
  async onModuleInit(): Promise<void> {
    await this.client.connect();
    this.logger.log('Redis connected');
  }

  /** Sends QUIT on shutdown: Redis answers pending commands first, then closes the connection. */
  async onModuleDestroy(): Promise<void> {
    await this.client.quit();
    this.logger.log('Redis connection closed');
  }
}
