import {
  AppEnv,
  BaseEnvironmentVariables,
  HttpTimeoutsEnvironmentVariables,
  PostgresEnvironmentVariables,
  RabbitMqEnvironmentVariables,
  RedisEnvironmentVariables,
  checkHttpTimeouts,
  createEnvValidator,
  OnlyWhenAppEnv,
  mixEnv,
  parseBooleanEnv,
} from '@payops/common';
import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, IsString, Max, Min, MinLength } from 'class-validator';

// APP_ENV, NODE_ENV and LOG_LEVEL (and the NODE_ENV=production rule) come from the base class;
// POSTGRES_*, REDIS_*, RABBITMQ_* and the HTTP timeouts (HANDLER_TIMEOUT_MS, HTTP_*_TIMEOUT_MS)
// come from the @payops/common mixins.
// Every field needs an explicit type annotation: emitDecoratorMetadata only records
// `design:type` from annotations, and enableImplicitConversion relies on it to turn
// env strings like "3000" into numbers. `PORT = 3000` alone records `Object`.
export class EnvironmentVariables
  extends mixEnv(BaseEnvironmentVariables)
    .with(PostgresEnvironmentVariables)
    .with(RedisEnvironmentVariables)
    .with(RabbitMqEnvironmentVariables)
    .with(HttpTimeoutsEnvironmentVariables).result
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
   * LOCAL TESTING ONLY. When true, WebhookSignatureGuard lets unsigned or wrongly signed
   * requests through (bodies are still validated). Startup fails if it's true and APP_ENV
   * isn't `local`, so a copied .env or values file can't turn it on in a real deployment.
   */
  @Transform(parseBooleanEnv)
  @IsBoolean()
  @OnlyWhenAppEnv(AppEnv.Local)
  WEBHOOK_SIGNATURE_CHECK_DISABLED: boolean = false;
}

/** Fail fast at boot if the environment is misconfigured. */
export const validateEnv = createEnvValidator(EnvironmentVariables, checkHttpTimeouts);
