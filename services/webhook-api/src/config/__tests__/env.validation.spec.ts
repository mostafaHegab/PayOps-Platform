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

  describe('previous signing secret (rotation)', () => {
    it('is optional', () => {
      expect(
        validateEnv({ WEBHOOK_SIGNING_SECRET: SECRET }).WEBHOOK_SIGNING_SECRET_PREVIOUS,
      ).toBeUndefined();
    });

    it('is accepted when long enough', () => {
      const previous = 'previous-secret-0123456789';
      const env = validateEnv({
        WEBHOOK_SIGNING_SECRET: SECRET,
        WEBHOOK_SIGNING_SECRET_PREVIOUS: previous,
      });
      expect(env.WEBHOOK_SIGNING_SECRET_PREVIOUS).toBe(previous);
    });

    it('rejects a short value without echoing it', () => {
      let message = '';
      try {
        validateEnv({
          WEBHOOK_SIGNING_SECRET: SECRET,
          WEBHOOK_SIGNING_SECRET_PREVIOUS: 'old-s3cret',
        });
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message).toMatch(/WEBHOOK_SIGNING_SECRET_PREVIOUS/);
      expect(message).not.toContain('old-s3cret');
    });
  });

  describe('timeouts', () => {
    it('defaults to 5 s handler, 10 s headers, 15 s request, 65 s keep-alive', () => {
      const env = validateEnv({ WEBHOOK_SIGNING_SECRET: SECRET });
      expect(env.HANDLER_TIMEOUT_MS).toBe(5_000);
      expect(env.HTTP_HEADERS_TIMEOUT_MS).toBe(10_000);
      expect(env.HTTP_REQUEST_TIMEOUT_MS).toBe(15_000);
      expect(env.HTTP_KEEP_ALIVE_TIMEOUT_MS).toBe(65_000);
    });

    it('converts timeouts from strings', () => {
      const env = validateEnv({ WEBHOOK_SIGNING_SECRET: SECRET, HANDLER_TIMEOUT_MS: '2500' });
      expect(env.HANDLER_TIMEOUT_MS).toBe(2_500);
    });

    it.each(['0', '-1', 'abc'])('rejects HANDLER_TIMEOUT_MS=%s', (value) => {
      expect(() =>
        validateEnv({ WEBHOOK_SIGNING_SECRET: SECRET, HANDLER_TIMEOUT_MS: value }),
      ).toThrow(/HANDLER_TIMEOUT_MS/);
    });

    it('rejects a headers timeout longer than the request timeout', () => {
      expect(() =>
        validateEnv({
          WEBHOOK_SIGNING_SECRET: SECRET,
          HTTP_HEADERS_TIMEOUT_MS: '20000',
          HTTP_REQUEST_TIMEOUT_MS: '15000',
        }),
      ).toThrow(/HTTP_HEADERS_TIMEOUT_MS must be <= HTTP_REQUEST_TIMEOUT_MS/);
    });
  });
});
