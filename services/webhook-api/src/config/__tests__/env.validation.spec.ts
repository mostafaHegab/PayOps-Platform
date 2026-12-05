import { AppEnv, NodeEnv, validateEnv } from '../env.validation';

const SECRET = 'test-secret-0123456789';

describe('validateEnv', () => {
  it('applies defaults for a local run', () => {
    const env = validateEnv({ WEBHOOK_SIGNING_SECRET: SECRET });
    expect(env.APP_ENV).toBe(AppEnv.Local);
    expect(env.NODE_ENV).toBe(NodeEnv.Development);
    expect(env.PORT).toBe(3000);
  });

  it('converts PORT from a string', () => {
    expect(validateEnv({ WEBHOOK_SIGNING_SECRET: SECRET, PORT: '3999' }).PORT).toBe(3999);
  });

  it.each(Object.values(AppEnv))('accepts APP_ENV=%s with NODE_ENV=production', (appEnv) => {
    const env = validateEnv({
      WEBHOOK_SIGNING_SECRET: SECRET,
      APP_ENV: appEnv,
      NODE_ENV: 'production',
    });
    expect(env.APP_ENV).toBe(appEnv);
  });

  it.each([AppEnv.Staging, AppEnv.PreProduction, AppEnv.Production])(
    'rejects APP_ENV=%s unless NODE_ENV=production',
    (appEnv) => {
      expect(() =>
        validateEnv({ WEBHOOK_SIGNING_SECRET: SECRET, APP_ENV: appEnv, NODE_ENV: 'development' }),
      ).toThrow(/NODE_ENV must be 'production'/);
    },
  );

  it.each([AppEnv.Local, AppEnv.Development])('allows APP_ENV=%s in development mode', (appEnv) => {
    expect(() =>
      validateEnv({ WEBHOOK_SIGNING_SECRET: SECRET, APP_ENV: appEnv, NODE_ENV: 'development' }),
    ).not.toThrow();
  });

  it('rejects an unknown APP_ENV', () => {
    expect(() => validateEnv({ WEBHOOK_SIGNING_SECRET: SECRET, APP_ENV: 'prod' })).toThrow(
      /APP_ENV/,
    );
  });

  it('rejects a missing signing secret', () => {
    expect(() => validateEnv({})).toThrow(/WEBHOOK_SIGNING_SECRET/);
  });

  it('rejects a short signing secret without echoing its value', () => {
    let message = '';
    try {
      validateEnv({ WEBHOOK_SIGNING_SECRET: 'short-s3cret' });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/WEBHOOK_SIGNING_SECRET/);
    expect(message).not.toContain('short-s3cret');
  });
});
