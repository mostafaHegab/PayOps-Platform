import type { TransformFnParams } from 'class-transformer';

/**
 * Parses a boolean env var strictly, for use as `@Transform(parseBooleanEnv)` next to
 * `@IsBoolean()`. Implicit conversion would use Boolean("false"), which is true, so this
 * reads the raw value from `obj` and accepts only "true"/"false". Anything else (e.g. "yes",
 * "1") is returned unchanged, so @IsBoolean rejects it at startup.
 * @returns true, false (also when unset), or the raw value for @IsBoolean to reject.
 */
export function parseBooleanEnv({ obj, key }: TransformFnParams): unknown {
  const raw = (obj as Record<string, unknown>)[key];
  if (raw === 'true' || raw === true) return true;
  if (raw === 'false' || raw === false || raw === undefined) return false;
  return raw;
}
