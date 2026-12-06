import { AppEnv, NodeEnv } from '@payops/common';
import { EnvironmentVariables, validateEnv } from '../env.validation';

// APP_ENV / NODE_ENV rules are tested in @payops/common; these cover this service's fields.
describe('validateEnv', () => {
  it('applies defaults for a local run', () => {
    const env = validateEnv({});
    expect(env).toBeInstanceOf(EnvironmentVariables);
    expect(env.APP_ENV).toBe(AppEnv.Local);
    expect(env.NODE_ENV).toBe(NodeEnv.Development);
    expect(env.PORT).toBe(3001);
  });

  it('converts PORT from a string', () => {
    expect(validateEnv({ PORT: '3999' }).PORT).toBe(3999);
  });

  it.each(['0', '65536', 'abc'])('rejects PORT=%s', (port) => {
    expect(() => validateEnv({ PORT: port })).toThrow(/PORT/);
  });

  it('applies the shared NODE_ENV rule', () => {
    expect(() => validateEnv({ APP_ENV: 'production', NODE_ENV: 'development' })).toThrow(
      /NODE_ENV must be 'production'/,
    );
  });
});
