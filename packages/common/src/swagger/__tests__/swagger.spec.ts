import { AppEnv } from '../../config/enums';
import { isSwaggerEnabled } from '..';

describe('isSwaggerEnabled', () => {
  it.each([AppEnv.Local, AppEnv.Development, AppEnv.Staging])('serves docs in %s', (env) => {
    expect(isSwaggerEnabled(env)).toBe(true);
  });

  it.each([AppEnv.PreProduction, AppEnv.Production])('hides docs in %s', (env) => {
    expect(isSwaggerEnabled(env)).toBe(false);
  });
});
