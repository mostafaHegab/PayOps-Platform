import { Injectable, Logger, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { RabbitmqService } from '../rabbitmq';
import { RedisService } from '../redis';
import { ReadyzChecksDto, ReadyzResponseDto } from './dto';
import { DependencyStatus, ReadinessStatus } from './enums';

/**
 * Max time for one dependency check. The checks run in parallel, so /readyz answers within
 * about this long: below the probe's timeoutSeconds (3 s in infra/k8s) and HANDLER_TIMEOUT_MS.
 */
export const READINESS_CHECK_TIMEOUT_MS = 1_500;

type CheckName = keyof ReadyzChecksDto;

interface DependencyCheck {
  name: CheckName;
  /** Resolves if the dependency is usable; rejects with the reason otherwise. */
  run: () => Promise<void>;
}

/**
 * Readiness checks for the dependencies this service actually registered. Each one is
 * injected as @Optional: a service without DatabaseModule simply has no Postgres check.
 *
 * Liveness (/healthz) deliberately doesn't use this: a Postgres outage should take pods out
 * of the Service (readiness), not restart every one of them (liveness).
 */
@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);
  private readonly checks: DependencyCheck[] = [];
  /** Last result per check, so logs show changes (down, back up), not every 5 s probe. */
  private readonly lastStatus = new Map<CheckName, DependencyStatus>();

  /**
   * Builds the list of checks from the dependencies present in the app.
   * @param dataSource TypeORM connection, if the app imports DatabaseModule.
   * @param redis Redis client, if the app imports RedisModule.
   * @param rabbitmq AMQP connection, if the app imports RabbitmqModule.
   */
  constructor(
    @Optional() @InjectDataSource() dataSource?: DataSource,
    @Optional() private readonly redis?: RedisService,
    @Optional() private readonly rabbitmq?: RabbitmqService,
  ) {
    if (dataSource) {
      // A real round trip: borrows a pool connection and runs a query. If the pool is
      // exhausted this waits for a free connection, so a saturated pod reports not ready.
      this.checks.push({
        name: 'postgres',
        run: async () => {
          await dataSource.query('SELECT 1');
        },
      });
    }
    if (redis) {
      this.checks.push({
        name: 'redis',
        // ioredis rejects on an error reply (e.g. LOADING while Redis reads its dump), and
        // fails fast while disconnected (maxRetriesPerRequest: 1, commandTimeout).
        run: async () => {
          await redis.client.ping();
        },
      });
    }
    if (rabbitmq) {
      // No round trip: amqplib has no cheap ping, and a passive check on a missing exchange
      // would close the channel. The service tracks close/cancel events instead.
      this.checks.push({
        name: 'rabbitmq',
        run: () =>
          rabbitmq.isHealthy()
            ? Promise.resolve()
            : Promise.reject(new Error(rabbitmq.getBrokenReason() ?? 'not connected')),
      });
    }
  }

  /**
   * Liveness: false only when the process is stuck in a state that a restart fixes and
   * waiting doesn't. Dependencies being down is not such a state (that's readiness); a
   * RabbitMQ or Redis client that gave up reconnecting is.
   * @returns true unless the process should be restarted.
   */
  isAlive(): boolean {
    return (this.rabbitmq?.isAlive() ?? true) && (this.redis?.isAlive() ?? true);
  }

  /**
   * Runs every check in parallel, each bounded by READINESS_CHECK_TIMEOUT_MS. Never throws:
   * a failed or slow check is reported as down.
   * @returns ok when all checks are up (or there are none), unavailable otherwise, plus the
   *   per-dependency results. Error details are logged, never returned (no internals in
   *   HTTP responses).
   */
  async readiness(): Promise<ReadyzResponseDto> {
    const results = await Promise.all(
      this.checks.map(async (check) => [check.name, await this.runCheck(check)] as const),
    );
    const allUp = results.every(([, status]) => status === DependencyStatus.Up);
    return {
      status: allUp ? ReadinessStatus.Ok : ReadinessStatus.Unavailable,
      checks: Object.fromEntries(results),
    };
  }

  /**
   * Runs one check with a timeout and logs it if its status changed.
   * @param check The check to run.
   * @returns up if it resolved in time, down if it rejected or timed out.
   */
  private async runCheck(check: DependencyCheck): Promise<DependencyStatus> {
    try {
      await withTimeout(check.run(), READINESS_CHECK_TIMEOUT_MS, `${check.name} check`);
      this.recordStatus(check.name, DependencyStatus.Up);
      return DependencyStatus.Up;
    } catch (err) {
      this.recordStatus(check.name, DependencyStatus.Down, err);
      return DependencyStatus.Down;
    }
  }

  /**
   * Remembers a check's status and logs only transitions. A check starts as up, so the
   * first failure is logged and a healthy start isn't.
   * @param name Which dependency.
   * @param status The new result.
   * @param err Why it failed (down only).
   */
  private recordStatus(name: CheckName, status: DependencyStatus, err?: unknown): void {
    const previous = this.lastStatus.get(name) ?? DependencyStatus.Up;
    this.lastStatus.set(name, status);
    if (status === previous) {
      return;
    }
    if (status === DependencyStatus.Down) {
      this.logger.warn({ check: name, err }, 'readiness check failed');
    } else {
      this.logger.log({ check: name }, 'readiness check recovered');
    }
  }
}

/**
 * Settles with `promise`, or rejects if it takes longer than `ms`.
 *
 * The slow operation itself isn't cancelled (a pg query can't be aborted from here); it
 * finishes in the background. Promise.race has already attached handlers to it, so a late
 * rejection isn't reported as unhandled. The timer is cleared either way so it doesn't keep
 * the event loop busy.
 *
 * @param promise The operation to wait for.
 * @param ms How long to wait.
 * @param label Used in the timeout error message.
 * @returns The operation's result.
 * @throws Error `<label> timed out after <ms> ms` on timeout, or the operation's own error.
 */
async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms} ms`)), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
