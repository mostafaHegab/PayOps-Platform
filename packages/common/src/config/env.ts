// Needed for class-transformer's implicit conversion; Nest loads it too, but this module
// must not depend on being imported after Nest (e.g. in unit tests).
import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { IsEnum, IsString, validateSync } from 'class-validator';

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

/**
 * Variables every service has. Services extend this class with their own fields
 * (class-validator and class-transformer both read decorators from parent classes).
 *
 * Every field needs an explicit type annotation: emitDecoratorMetadata only records
 * `design:type` from annotations, and enableImplicitConversion relies on it to turn env
 * strings like "3000" into numbers. `PORT = 3000` alone records `Object`.
 */
export class BaseEnvironmentVariables {
  @IsEnum(AppEnv)
  APP_ENV: AppEnv = AppEnv.Local;

  @IsEnum(NodeEnv)
  NODE_ENV: NodeEnv = NodeEnv.Development;

  @IsString()
  LOG_LEVEL: string = 'info';
}

/**
 * Builds the `validate` function for ConfigModule.forRoot: fail fast at boot if the
 * environment is misconfigured. `extraChecks` returns problems for cross-field rules that
 * decorators can't express.
 */
export function createEnvValidator<T extends BaseEnvironmentVariables>(
  envClass: new () => T,
  extraChecks: (env: T) => string[] = () => [],
): (config: Record<string, unknown>) => T {
  return (config) => {
    const validated = plainToInstance(envClass, config, { enableImplicitConversion: true });
    // Messages list property names and constraints only, never values (secrets live here).
    const problems = validateSync(validated, { skipMissingProperties: false }).map((e) =>
      e.toString(),
    );

    if (PRODUCTION_LIKE.has(validated.APP_ENV) && validated.NODE_ENV !== NodeEnv.Production) {
      problems.push(
        ` - NODE_ENV must be 'production' when APP_ENV is '${validated.APP_ENV}' (got '${validated.NODE_ENV}')`,
      );
    }
    problems.push(...extraChecks(validated));

    if (problems.length > 0) {
      throw new Error(`Invalid environment:\n${problems.join('\n')}`);
    }
    return validated;
  };
}
