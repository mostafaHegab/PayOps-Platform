import { BaseEnvironmentVariables, createEnvValidator } from '../env';
import { HttpTimeoutsEnvironmentVariables, checkHttpTimeouts } from '../http-timeouts.env';

class TestEnv extends HttpTimeoutsEnvironmentVariables(BaseEnvironmentVariables) {}

const validate = createEnvValidator(TestEnv, checkHttpTimeouts);

describe('HttpTimeoutsEnvironmentVariables', () => {
  it('defaults to 5 s handler, 10 s headers, 15 s request, 65 s keep-alive', () => {
    expect(validate({})).toMatchObject({
      HANDLER_TIMEOUT_MS: 5_000,
      HTTP_HEADERS_TIMEOUT_MS: 10_000,
      HTTP_REQUEST_TIMEOUT_MS: 15_000,
      HTTP_KEEP_ALIVE_TIMEOUT_MS: 65_000,
    });
  });

  it('converts timeouts from strings', () => {
    expect(validate({ HANDLER_TIMEOUT_MS: '2500' }).HANDLER_TIMEOUT_MS).toBe(2_500);
  });

  it.each([
    'HANDLER_TIMEOUT_MS',
    'HTTP_HEADERS_TIMEOUT_MS',
    'HTTP_REQUEST_TIMEOUT_MS',
    'HTTP_KEEP_ALIVE_TIMEOUT_MS',
  ])('rejects a non-positive or non-numeric %s', (name) => {
    for (const value of ['0', '-1', 'abc']) {
      expect(() => validate({ [name]: value })).toThrow(new RegExp(name));
    }
  });

  it('rejects a headers timeout longer than the request timeout', () => {
    expect(() =>
      validate({ HTTP_HEADERS_TIMEOUT_MS: '20000', HTTP_REQUEST_TIMEOUT_MS: '15000' }),
    ).toThrow(/HTTP_HEADERS_TIMEOUT_MS must be <= HTTP_REQUEST_TIMEOUT_MS/);
  });

  it('accepts equal headers and request timeouts', () => {
    expect(
      checkHttpTimeouts({ HTTP_HEADERS_TIMEOUT_MS: 15_000, HTTP_REQUEST_TIMEOUT_MS: 15_000 }),
    ).toEqual([]);
  });
});
