import {
  BaseEnvironmentVariables,
  PostgresEnvironmentVariables,
  RabbitMqEnvironmentVariables,
  RedisEnvironmentVariables,
  createEnvValidator,
  mixEnv,
} from '@payops/common';
import { IsInt, IsOptional, IsString, Max, Min, MinLength } from 'class-validator';

// APP_ENV, NODE_ENV and LOG_LEVEL (and the NODE_ENV=production rule) come from the base class;
// POSTGRES_*, REDIS_* and RABBITMQ_* connection settings come from the @payops/common mixins.
// Every field needs an explicit type annotation: emitDecoratorMetadata only records
// `design:type` from annotations, and enableImplicitConversion relies on it to turn
// env strings like "3000" into numbers. `PORT = 3000` alone records `Object`.
export class EnvironmentVariables
  extends mixEnv(BaseEnvironmentVariables)
    .with(PostgresEnvironmentVariables)
    .with(RedisEnvironmentVariables)
    .with(RabbitMqEnvironmentVariables).result
{
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 3000;

  @IsString()
  @MinLength(16)
  WEBHOOK_SIGNING_SECRET!: string;

  /** Old secret, still accepted during a rotation (docs/adr/0001). Unset normally. */
  @IsOptional()
  @IsString()
  @MinLength(16)
  WEBHOOK_SIGNING_SECRET_PREVIOUS?: string;

  /**
   * Max time our code (guards excluded, handler included) may take before we answer 503.
   * Well above the 200 ms ingest target, well below providers' own delivery timeout, so a
   * stuck dependency fails fast and the provider retries instead of timing out on us.
   */
  @IsInt()
  @Min(1)
  HANDLER_TIMEOUT_MS: number = 5_000;

  /** Node http.Server: max time to receive the request headers (slowloris protection). */
  @IsInt()
  @Min(1)
  HTTP_HEADERS_TIMEOUT_MS: number = 10_000;

  /** Node http.Server: max time to receive the entire request, headers + body. */
  @IsInt()
  @Min(1)
  HTTP_REQUEST_TIMEOUT_MS: number = 15_000;

  /**
   * Node http.Server: how long an idle keep-alive connection stays open. Must be longer
   * than the load balancer's idle timeout, or the LB may reuse a socket we just closed (502).
   */
  @IsInt()
  @Min(1)
  HTTP_KEEP_ALIVE_TIMEOUT_MS: number = 65_000;
}

/** Fail fast at boot if the environment is misconfigured. */
export const validateEnv = createEnvValidator(EnvironmentVariables, (env) =>
  // Node rejects a headers timeout longer than the whole-request timeout.
  env.HTTP_HEADERS_TIMEOUT_MS > env.HTTP_REQUEST_TIMEOUT_MS
    ? [' - HTTP_HEADERS_TIMEOUT_MS must be <= HTTP_REQUEST_TIMEOUT_MS']
    : [],
);
