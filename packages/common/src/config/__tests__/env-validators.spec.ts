import { Transform } from 'class-transformer';
import { IsBoolean } from 'class-validator';
import { BaseEnvironmentVariables, createEnvValidator } from '../env';
import { parseBooleanEnv } from '../env-parsers';
import { OnlyWhenAppEnv } from '../env-validators';
import { AppEnv } from '../enums';

class LocalOnlyEnv extends BaseEnvironmentVariables {
  @Transform(parseBooleanEnv)
  @IsBoolean()
  @OnlyWhenAppEnv(AppEnv.Local)
  BYPASS: boolean = false;
}

class DevOrLocalEnv extends BaseEnvironmentVariables {
  @Transform(parseBooleanEnv)
  @IsBoolean()
  @OnlyWhenAppEnv([AppEnv.Local, AppEnv.Development])
  BYPASS: boolean = false;
}

const validateLocalOnly = createEnvValidator(LocalOnlyEnv);
const validateDevOrLocal = createEnvValidator(DevOrLocalEnv);

describe('OnlyWhenAppEnv', () => {
  it('allows true in an allowed APP_ENV', () => {
    expect(validateLocalOnly({ APP_ENV: 'local', BYPASS: 'true' }).BYPASS).toBe(true);
  });

  it.each(['development', 'staging'])('rejects true when APP_ENV=%s', (appEnv) => {
    expect(() => validateLocalOnly({ APP_ENV: appEnv, BYPASS: 'true' })).toThrow(
      /BYPASS.*onlyWhenAppEnv:local/,
    );
  });

  it('allows false in any APP_ENV', () => {
    expect(
      validateLocalOnly({ APP_ENV: 'production', NODE_ENV: 'production', BYPASS: 'false' }).BYPASS,
    ).toBe(false);
  });

  it('accepts a list of environments', () => {
    expect(validateDevOrLocal({ APP_ENV: 'development', BYPASS: 'true' }).BYPASS).toBe(true);
    expect(() =>
      validateDevOrLocal({ APP_ENV: 'production', NODE_ENV: 'production', BYPASS: 'true' }),
    ).toThrow(/onlyWhenAppEnv:local\|development/);
  });
});
