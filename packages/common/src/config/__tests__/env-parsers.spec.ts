import { Transform } from 'class-transformer';
import { IsBoolean } from 'class-validator';
import { BaseEnvironmentVariables, createEnvValidator } from '../env';
import { parseBooleanEnv } from '../env-parsers';

class TestEnv extends BaseEnvironmentVariables {
  @Transform(parseBooleanEnv)
  @IsBoolean()
  FLAG: boolean = false;
}

const validate = createEnvValidator(TestEnv);

describe('parseBooleanEnv', () => {
  it('keeps the default when unset', () => {
    expect(validate({}).FLAG).toBe(false);
  });

  it.each([
    ['true', true],
    ['false', false],
    [true, true],
    [false, false],
  ])('parses %p as %p (not Boolean("false") === true)', (raw, expected) => {
    expect(validate({ FLAG: raw }).FLAG).toBe(expected);
  });

  it.each(['yes', '1', '0', 'TRUE', ''])('rejects %p', (raw) => {
    expect(() => validate({ FLAG: raw })).toThrow(/FLAG/);
  });
});
