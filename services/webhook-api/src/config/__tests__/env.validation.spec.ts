import { AppEnv, NodeEnv } from '@payops/common';
import { EnvironmentVariables, validateEnv } from '../env.validation';

const SECRET = 'test-secret-0123456789';
// Variables without a default; connection fields themselves are tested in @payops/common.
const REQUIRED = {
  WEBHOOK_SIGNING_SECRET: SECRET,
  POSTGRES_USER: 'webhook_api',
  POSTGRES_PASSWORD: 'pg-test',
  POSTGRES_DB: 'webhook_api',
  RABBITMQ_PASSWORD: 'mq-test',
};

// APP_ENV / NODE_ENV rules are tested in @payops/common; these cover this service's fields.
describe('validateEnv', () => {
  it('applies defaults for a local run', () => {
    const env = validateEnv({ ...REQUIRED });
    expect(env).toBeInstanceOf(EnvironmentVariables);
    expect(env.APP_ENV).toBe(AppEnv.Local);
    expect(env.NODE_ENV).toBe(NodeEnv.Development);
    expect(env.PORT).toBe(3000);
  });

  it('converts PORT from a string', () => {
    expect(validateEnv({ ...REQUIRED, PORT: '3999' }).PORT).toBe(3999);
  });

  it('applies the shared NODE_ENV rule', () => {
    expect(() =>
      validateEnv({
        ...REQUIRED,
        APP_ENV: 'production',
        NODE_ENV: 'development',
      }),
    ).toThrow(/NODE_ENV must be 'production'/);
  });

  it.each(Object.keys(REQUIRED))('rejects a missing %s', (name) => {
    expect(() => validateEnv({ ...REQUIRED, [name]: undefined })).toThrow(new RegExp(name));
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
      expect(validateEnv({ ...REQUIRED }).WEBHOOK_SIGNING_SECRET_PREVIOUS).toBeUndefined();
    });

    it('is accepted when long enough', () => {
      const previous = 'previous-secret-0123456789';
      const env = validateEnv({
        ...REQUIRED,
        WEBHOOK_SIGNING_SECRET_PREVIOUS: previous,
      });
      expect(env.WEBHOOK_SIGNING_SECRET_PREVIOUS).toBe(previous);
    });

    it('rejects a short value without echoing it', () => {
      let message = '';
      try {
        validateEnv({
          ...REQUIRED,
          WEBHOOK_SIGNING_SECRET_PREVIOUS: 'old-s3cret',
        });
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message).toMatch(/WEBHOOK_SIGNING_SECRET_PREVIOUS/);
      expect(message).not.toContain('old-s3cret');
    });
  });

  describe('WEBHOOK_SIGNATURE_CHECK_DISABLED', () => {
    it('defaults to false', () => {
      expect(validateEnv({ ...REQUIRED }).WEBHOOK_SIGNATURE_CHECK_DISABLED).toBe(false);
    });

    // Parsing rules are tested with parseBooleanEnv in @payops/common; this checks it's wired.
    it('parses "false" as false and rejects values other than true/false', () => {
      expect(
        validateEnv({ ...REQUIRED, WEBHOOK_SIGNATURE_CHECK_DISABLED: 'false' })
          .WEBHOOK_SIGNATURE_CHECK_DISABLED,
      ).toBe(false);
      expect(() => validateEnv({ ...REQUIRED, WEBHOOK_SIGNATURE_CHECK_DISABLED: 'yes' })).toThrow(
        /WEBHOOK_SIGNATURE_CHECK_DISABLED/,
      );
    });

    it.each(['development', 'staging', 'pre-production', 'production'])(
      'refuses to start with the check disabled when APP_ENV=%s',
      (appEnv) => {
        expect(() =>
          validateEnv({
            ...REQUIRED,
            APP_ENV: appEnv,
            NODE_ENV: appEnv === 'development' ? 'development' : 'production',
            WEBHOOK_SIGNATURE_CHECK_DISABLED: 'true',
          }),
        ).toThrow(/WEBHOOK_SIGNATURE_CHECK_DISABLED.*onlyWhenAppEnv:local/);
      },
    );

    it('allows false in every environment', () => {
      expect(() =>
        validateEnv({
          ...REQUIRED,
          APP_ENV: 'production',
          NODE_ENV: 'production',
          WEBHOOK_SIGNATURE_CHECK_DISABLED: 'false',
        }),
      ).not.toThrow();
    });
  });

  // The rules themselves are tested with the mixin in @payops/common.
  describe('timeouts', () => {
    it('includes the shared HTTP timeouts and their cross-field check', () => {
      expect(validateEnv({ ...REQUIRED }).HANDLER_TIMEOUT_MS).toBe(5_000);
      expect(() =>
        validateEnv({
          ...REQUIRED,
          HTTP_HEADERS_TIMEOUT_MS: '20000',
          HTTP_REQUEST_TIMEOUT_MS: '15000',
        }),
      ).toThrow(/HTTP_HEADERS_TIMEOUT_MS must be <= HTTP_REQUEST_TIMEOUT_MS/);
    });
  });
});
