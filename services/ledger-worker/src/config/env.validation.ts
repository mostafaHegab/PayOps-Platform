import {
  BaseEnvironmentVariables,
  HttpTimeoutsEnvironmentVariables,
  PostgresEnvironmentVariables,
  RabbitMqEnvironmentVariables,
  RedisEnvironmentVariables,
  checkHttpTimeouts,
  createEnvValidator,
  mixEnv,
} from '@payops/common';
import { IsInt, Max, Min } from 'class-validator';

// APP_ENV, NODE_ENV and LOG_LEVEL (and the NODE_ENV=production rule) come from the base class;
// POSTGRES_*, REDIS_*, RABBITMQ_* and the HTTP timeouts (HANDLER_TIMEOUT_MS, HTTP_*_TIMEOUT_MS)
// come from the @payops/common mixins.
// Fields need an explicit type annotation so env strings are converted (see the base class).
export class EnvironmentVariables
  extends mixEnv(BaseEnvironmentVariables)
    .with(PostgresEnvironmentVariables)
    .with(RedisEnvironmentVariables)
    .with(RabbitMqEnvironmentVariables)
    .with(HttpTimeoutsEnvironmentVariables).result
{
  /** HTTP port for probes and metrics only. 3001 so it can run next to webhook-api (3000). */
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 3001;
}

/** Fail fast at boot if the environment is misconfigured. */
export const validateEnv = createEnvValidator(EnvironmentVariables, checkHttpTimeouts);
