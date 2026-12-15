import { IsInt, IsNotEmpty, IsString, Max, Min } from 'class-validator';
import type { BaseEnvironmentVariables } from './env';

/**
 * Constructor type for mixins. TypeScript requires a mixin's base to be `new (...args: any[])`;
 * `unknown[]` is rejected (TS2545), so `any` is unavoidable here.
 */
export type EnvClass<T extends BaseEnvironmentVariables = BaseEnvironmentVariables> =
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  new (...args: any[]) => T;

/*
 * Connection settings as mixins so each service picks only what it uses:
 *   class EnvironmentVariables extends RabbitMqEnvironmentVariables(PostgresEnvironmentVariables(BaseEnvironmentVariables))
 * TypeScript has single inheritance; each mixin returns a subclass of its argument, and
 * class-validator / class-transformer read decorators along the whole prototype chain.
 *
 * Defaults match a local run against `docker compose` services. Passwords have none, so a
 * missing secret fails at boot instead of silently using a well-known value. POSTGRES_USER
 * and POSTGRES_DB have none either: each service owns its own database and role, so a shared
 * default would point every service at the same one.
 */

/**
 * Return type of `mixEnv`. Named explicitly so TypeScript can emit a proper `.d.ts`
 * declaration; an implicit recursive return type resolves to `any` in declaration files,
 * which triggers `@typescript-eslint/no-unsafe-call` at every call site.
 */
export interface MixEnvBuilder<T extends EnvClass> {
  /** Apply the next mixin and return a new builder wrapping the result. */
  with<U extends EnvClass>(mixin: (base: T) => U): MixEnvBuilder<U>;
  /** The fully composed class, for use in an `extends` clause. */
  result: T;
}

/**
 * Fluent builder for composing environment mixins without deep nesting:
 *
 *   class Env extends mixEnv(BaseEnvironmentVariables)
 *     .with(PostgresEnvironmentVariables)
 *     .with(RedisEnvironmentVariables)
 *     .with(RabbitMqEnvironmentVariables)
 *     .result {}
 *
 * Each `.with()` applies one mixin and returns a new builder, so the chain is
 * fully type-safe and reads in the same order the classes are applied.
 * `.result` extracts the composed class for use in an `extends` clause.
 */
export function mixEnv<T extends EnvClass>(Base: T): MixEnvBuilder<T> {
  return {
    /** Applies `mixin` to the class built so far; see {@link MixEnvBuilder.with}. */
    with<U extends EnvClass>(mixin: (base: T) => U): MixEnvBuilder<U> {
      return mixEnv(mixin(Base));
    },
    result: Base,
  };
}

/**
 * Adds validated POSTGRES_HOST, POSTGRES_PORT, POSTGRES_USER, POSTGRES_PASSWORD and
 * POSTGRES_DB to `Base`. User, password and database have no default.
 * @param Base Class to extend (usually the result of a previous mixin).
 * @returns A subclass of `Base` with the Postgres fields.
 */
export function PostgresEnvironmentVariables<TBase extends EnvClass>(Base: TBase) {
  class PostgresEnvironmentVariables extends Base {
    @IsString()
    @IsNotEmpty()
    POSTGRES_HOST: string = 'localhost';

    @IsInt()
    @Min(1)
    @Max(65535)
    POSTGRES_PORT: number = 5432;

    @IsString()
    @IsNotEmpty()
    POSTGRES_USER!: string;

    @IsString()
    @IsNotEmpty()
    POSTGRES_PASSWORD!: string;

    @IsString()
    @IsNotEmpty()
    POSTGRES_DB!: string;
  }
  return PostgresEnvironmentVariables;
}

/**
 * Adds validated REDIS_HOST and REDIS_PORT (defaults: localhost, 6379) to `Base`.
 * @param Base Class to extend.
 * @returns A subclass of `Base` with the Redis fields.
 */
export function RedisEnvironmentVariables<TBase extends EnvClass>(Base: TBase) {
  class RedisEnv extends Base {
    @IsString()
    @IsNotEmpty()
    REDIS_HOST: string = 'localhost';

    @IsInt()
    @Min(1)
    @Max(65535)
    REDIS_PORT: number = 6379;
  }
  return RedisEnv;
}

/**
 * Adds validated RABBITMQ_HOST, RABBITMQ_PORT, RABBITMQ_USER, RABBITMQ_PASSWORD and
 * RABBITMQ_VHOST to `Base`. The password has no default.
 * @param Base Class to extend.
 * @returns A subclass of `Base` with the RabbitMQ fields.
 */
export function RabbitMqEnvironmentVariables<TBase extends EnvClass>(Base: TBase) {
  class RabbitMqEnv extends Base {
    @IsString()
    @IsNotEmpty()
    RABBITMQ_HOST: string = 'localhost';

    @IsInt()
    @Min(1)
    @Max(65535)
    RABBITMQ_PORT: number = 5672;

    @IsString()
    @IsNotEmpty()
    RABBITMQ_USER: string = 'payops';

    @IsString()
    @IsNotEmpty()
    RABBITMQ_PASSWORD!: string;

    @IsString()
    @IsNotEmpty()
    RABBITMQ_VHOST: string = '/';
  }
  return RabbitMqEnv;
}
