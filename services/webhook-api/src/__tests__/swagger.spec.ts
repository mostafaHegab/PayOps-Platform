import { AppEnv } from '../config/env.validation';
import { isSwaggerEnabled } from '../swagger';

describe('isSwaggerEnabled', () => {
  it.each([AppEnv.Local, AppEnv.Development, AppEnv.Staging])('serves docs in %s', (env) => {
    expect(isSwaggerEnabled(env)).toBe(true);
  });

  it.each([AppEnv.PreProduction, AppEnv.Production])('hides docs in %s', (env) => {
    expect(isSwaggerEnabled(env)).toBe(false);
  });
});
