import { IsInt, Min } from 'class-validator';
import { BaseEnvironmentVariables, createEnvValidator } from '../env';
import { AppEnv, NodeEnv } from '../enums';

class TestEnv extends BaseEnvironmentVariables {
  @IsInt()
  @Min(1)
  LIMIT: number = 10;
}

const validate = createEnvValidator(TestEnv, (env) =>
  env.LIMIT > 100 ? [' - LIMIT must be <= 100'] : [],
);

describe('createEnvValidator', () => {
  it('applies base defaults', () => {
    const env = validate({});
    expect(env.APP_ENV).toBe(AppEnv.Local);
    expect(env.NODE_ENV).toBe(NodeEnv.Development);
    expect(env.LOG_LEVEL).toBe('info');
  });

  it('returns an instance of the service class with its own fields converted', () => {
    const env = validate({ LIMIT: '42' });
    expect(env).toBeInstanceOf(TestEnv);
    expect(env.LIMIT).toBe(42);
  });

  it('validates fields declared in the subclass', () => {
    expect(() => validate({ LIMIT: '0' })).toThrow(/LIMIT/);
  });

  it('runs extra checks', () => {
    expect(() => validate({ LIMIT: '101' })).toThrow(/LIMIT must be <= 100/);
  });

  it.each(Object.values(AppEnv))('accepts APP_ENV=%s with NODE_ENV=production', (appEnv) => {
    expect(validate({ APP_ENV: appEnv, NODE_ENV: 'production' }).APP_ENV).toBe(appEnv);
  });

  it.each([AppEnv.Staging, AppEnv.PreProduction, AppEnv.Production])(
    'rejects APP_ENV=%s unless NODE_ENV=production',
    (appEnv) => {
      expect(() => validate({ APP_ENV: appEnv, NODE_ENV: 'development' })).toThrow(
        /NODE_ENV must be 'production'/,
      );
    },
  );

  it.each([AppEnv.Local, AppEnv.Development])('allows APP_ENV=%s in development mode', (appEnv) => {
    expect(() => validate({ APP_ENV: appEnv, NODE_ENV: 'development' })).not.toThrow();
  });

  it('rejects an unknown APP_ENV', () => {
    expect(() => validate({ APP_ENV: 'prod' })).toThrow(/APP_ENV/);
  });

  it('rejects an unknown NODE_ENV', () => {
    expect(() => validate({ NODE_ENV: 'local' })).toThrow(/NODE_ENV/);
  });
});
