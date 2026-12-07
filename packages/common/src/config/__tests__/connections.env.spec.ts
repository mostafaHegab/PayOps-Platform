import { BaseEnvironmentVariables, createEnvValidator } from '../env';
import {
  PostgresEnvironmentVariables,
  RabbitMqEnvironmentVariables,
  RedisEnvironmentVariables,
} from '../connections.env';

class TestEnv extends RabbitMqEnvironmentVariables(
  RedisEnvironmentVariables(PostgresEnvironmentVariables(BaseEnvironmentVariables)),
) {}

const validate = createEnvValidator(TestEnv);
const REQUIRED = {
  POSTGRES_USER: 'svc',
  POSTGRES_PASSWORD: 'pg-s3cret',
  POSTGRES_DB: 'svc',
  RABBITMQ_PASSWORD: 'mq-s3cret',
};

describe('connection env mixins', () => {
  it('applies local defaults to everything except passwords and the database identity', () => {
    const env = validate(REQUIRED);
    expect(env).toBeInstanceOf(TestEnv);
    expect(env).toMatchObject({
      POSTGRES_HOST: 'localhost',
      POSTGRES_PORT: 5432,
      REDIS_HOST: 'localhost',
      REDIS_PORT: 6379,
      RABBITMQ_HOST: 'localhost',
      RABBITMQ_PORT: 5672,
      RABBITMQ_USER: 'payops',
      RABBITMQ_VHOST: '/',
    });
  });

  it('keeps the base class fields and rules', () => {
    expect(() => validate({ ...REQUIRED, APP_ENV: 'production', NODE_ENV: 'development' })).toThrow(
      /NODE_ENV must be 'production'/,
    );
  });

  it('converts ports from strings', () => {
    const env = validate({
      ...REQUIRED,
      POSTGRES_PORT: '54321',
      REDIS_PORT: '6380',
      RABBITMQ_PORT: '5673',
    });
    expect([env.POSTGRES_PORT, env.REDIS_PORT, env.RABBITMQ_PORT]).toEqual([54321, 6380, 5673]);
  });

  it.each(['POSTGRES_PORT', 'REDIS_PORT', 'RABBITMQ_PORT'])('rejects an invalid %s', (name) => {
    for (const value of ['0', '65536', 'abc']) {
      expect(() => validate({ ...REQUIRED, [name]: value })).toThrow(new RegExp(name));
    }
  });

  it.each(['POSTGRES_USER', 'POSTGRES_PASSWORD', 'POSTGRES_DB', 'RABBITMQ_PASSWORD'])(
    'requires %s',
    (name) => {
      expect(() => validate({ ...REQUIRED, [name]: undefined })).toThrow(new RegExp(name));
      expect(() => validate({ ...REQUIRED, [name]: '' })).toThrow(new RegExp(name));
    },
  );

  it.each(['POSTGRES_HOST', 'REDIS_HOST', 'RABBITMQ_HOST'])('rejects an empty %s', (name) => {
    expect(() => validate({ ...REQUIRED, [name]: '' })).toThrow(new RegExp(name));
  });

  it('never echoes password values in errors', () => {
    let message = '';
    try {
      validate({ ...REQUIRED, POSTGRES_PORT: 'abc' });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/POSTGRES_PORT/);
    expect(message).not.toContain('pg-s3cret');
    expect(message).not.toContain('mq-s3cret');
  });
});
