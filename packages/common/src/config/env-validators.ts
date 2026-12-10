import {
  type ValidationArguments,
  type ValidationOptions,
  registerDecorator,
} from 'class-validator';
import type { AppEnv } from './enums';

/**
 * Allows a property to be truthy only when APP_ENV is one of `allowed`; a falsy value is always
 * valid. For switches that must never be on in a real deployment, e.g. a local-only bypass:
 *
 *   @OnlyWhenAppEnv(AppEnv.Local)
 *   SOME_CHECK_DISABLED: boolean = false;
 *
 * The constraint name includes the allowed environments (`onlyWhenAppEnv:local`) because
 * createEnvValidator reports constraint names, not messages (messages could echo values).
 * @param allowed APP_ENV values in which the property may be truthy.
 * @param options Standard class-validator options (e.g. a custom message).
 * @returns A property decorator for an env class that extends BaseEnvironmentVariables.
 */
export function OnlyWhenAppEnv(
  allowed: AppEnv | AppEnv[],
  options?: ValidationOptions,
): PropertyDecorator {
  const envs = Array.isArray(allowed) ? allowed : [allowed];
  return (target, propertyName) => {
    registerDecorator({
      name: `onlyWhenAppEnv:${envs.join('|')}`,
      target: target.constructor,
      propertyName: String(propertyName),
      constraints: envs,
      options,
      validator: {
        /**
         * @returns true if the value is falsy, or APP_ENV on the same instance is allowed.
         */
        validate(value: unknown, args: ValidationArguments): boolean {
          if (!value) return true;
          // APP_ENV is already transformed and validated on the same instance (base class).
          const appEnv = (args.object as { APP_ENV?: unknown }).APP_ENV;
          return envs.some((env) => env === appEnv);
        },
        /** Message for callers that show messages (createEnvValidator shows the name). */
        defaultMessage(args: ValidationArguments): string {
          return `${args.property} may only be enabled when APP_ENV is ${envs.map((e) => `'${e}'`).join(' or ')}`;
        },
      },
    });
  };
}
