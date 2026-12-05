// Needed for class-transformer's implicit conversion; Nest loads it too, but this module
// must not depend on being imported after Nest (e.g. in unit tests).
import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { IsEnum, IsInt, IsString, Max, Min, MinLength, validateSync } from 'class-validator';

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

  if (problems.length > 0) {
    throw new Error(`Invalid environment:\n${problems.join('\n')}`);
  }
  return validated;
}
