// Needed for class-transformer's implicit conversion; Nest loads it too, but this module
// must not depend on being imported after Nest (e.g. in unit tests).
import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

/** Which deployment this is. Drives our own config (URLs, feature flags, log levels). */
export enum AppEnv {
  Local = 'local',
  Development = 'development',
  Staging = 'staging',
  PreProduction = 'pre-production',
  Production = 'production',
}

/**
 * Runtime mode for Node libraries (Express, etc.), which only optimise and hide error
 * details when NODE_ENV === 'production'. Kept separate from AppEnv so staging and
 * pre-production behave exactly like production. 'test' is what Jest sets.
 */
export enum NodeEnv {
  Development = 'development',
  Test = 'test',
  Production = 'production',
}

/** Deployed environments must run Node in production mode to mirror production. */
const PRODUCTION_LIKE: ReadonlySet<AppEnv> = new Set([
  AppEnv.Staging,
  AppEnv.PreProduction,
  AppEnv.Production,
]);

// Every field needs an explicit type annotation: emitDecoratorMetadata only records
// `design:type` from annotations, and enableImplicitConversion relies on it to turn
// env strings like "3000" into numbers. `PORT = 3000` alone records `Object`.
export class EnvironmentVariables {
  @IsEnum(AppEnv)
  APP_ENV: AppEnv = AppEnv.Local;

  @IsEnum(NodeEnv)
  NODE_ENV: NodeEnv = NodeEnv.Development;

  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 3000;

  @IsString()
  LOG_LEVEL: string = 'info';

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
export function validateEnv(config: Record<string, unknown>): EnvironmentVariables {
  const validated = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });
  // Messages list property names and constraints only, never values (secrets live here).
  const problems = validateSync(validated, { skipMissingProperties: false }).map((e) =>
    e.toString(),
  );

  if (PRODUCTION_LIKE.has(validated.APP_ENV) && validated.NODE_ENV !== NodeEnv.Production) {
    problems.push(
      ` - NODE_ENV must be 'production' when APP_ENV is '${validated.APP_ENV}' (got '${validated.NODE_ENV}')`,
    );
  }

  // Node rejects a headers timeout longer than the whole-request timeout.
  if (validated.HTTP_HEADERS_TIMEOUT_MS > validated.HTTP_REQUEST_TIMEOUT_MS) {
    problems.push(' - HTTP_HEADERS_TIMEOUT_MS must be <= HTTP_REQUEST_TIMEOUT_MS');
  }

  if (problems.length > 0) {
    throw new Error(`Invalid environment:\n${problems.join('\n')}`);
  }
  return validated;
}
