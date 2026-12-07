import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_PIPE } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { validateEnv } from '../../../config/env.validation';
import { extractSignedFields, signWebhook } from '../guards';
import { WebhooksModule } from '../webhooks.module';

const SECRET = 'current_secret_0123456789abcdef';
const PREVIOUS_SECRET = 'previous_secret_0123456789abcdef';

const EVENT = {
  merchant_id: 'mrc_1001',
  transaction_id: 'txn_8842100391',
  operation: 'purchase',
  status: 'succeeded',
  amount_minor: 15000,
  currency: 'USD',
  merchant_order_id: 'ORD-2026-000123',
  event_id: 'evt_01JF3Z8Q2M7X',
  occurred_at: '2026-12-05T10:15:30Z',
  metadata: { card_brand: 'visa' },
};

function sign(body: Record<string, unknown>, secret = SECRET): string {
  const fields = extractSignedFields(body);
  if (!fields) throw new Error('test body is not signable');
  return signWebhook(secret, fields);
}

// Same wiring as AppModule for this route: config (validated), the webhooks module with its
// guard, and the global ValidationPipe.
describe('POST /webhooks/:provider (HTTP)', () => {
  let app: INestApplication;
  let url: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          validate: () =>
            validateEnv({
              WEBHOOK_SIGNING_SECRET: SECRET,
              WEBHOOK_SIGNING_SECRET_PREVIOUS: PREVIOUS_SECRET,
              POSTGRES_USER: 'webhook_api',
              POSTGRES_PASSWORD: 'pg-test',
              POSTGRES_DB: 'webhook_api',
              RABBITMQ_PASSWORD: 'mq-test',
            }),
        }),
        WebhooksModule,
      ],
      providers: [
        { provide: APP_PIPE, useValue: new ValidationPipe({ whitelist: true, transform: true }) },
      ],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    await app.listen(0);
    url = `${await app.getUrl()}/webhooks/mockpay`;
  });

  afterAll(() => app.close());

  const post = (body: unknown, signature?: string) =>
    fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(signature === undefined ? {} : { 'x-payment-signature': signature }),
      },
      body: JSON.stringify(body),
    });

  it('accepts a correctly signed event', async () => {
    const res = await post(EVENT, sign(EVENT));
    expect(res.status).toBe(202);
    await expect(res.json()).resolves.toEqual({ status: 'accepted' });
  });

  it('accepts an event signed with the previous secret (rotation)', async () => {
    expect((await post(EVENT, sign(EVENT, PREVIOUS_SECRET))).status).toBe(202);
  });

  it('accepts unknown extra fields from the provider', async () => {
    const body = { ...EVENT, new_provider_field: 'x' };
    expect((await post(body, sign(body))).status).toBe(202);
  });

  describe('401: same generic response whatever the reason', () => {
    const cases: [string, () => Promise<Response>][] = [
      ['missing header', () => post(EVENT)],
      ['malformed header', () => post(EVENT, 'not-a-signature')],
      ['wrong secret', () => post(EVENT, sign(EVENT, 'attacker_secret_0123456789abcd'))],
      ['tampered amount', () => post({ ...EVENT, amount_minor: 1500000 }, sign(EVENT))],
      ['signed field missing', () => post({ ...EVENT, event_id: undefined }, sign(EVENT))],
    ];

    it.each(cases)('%s -> 401', async (_label, send) => {
      const res = await send();
      expect(res.status).toBe(401);
      await expect(res.json()).resolves.toEqual({
        statusCode: 401,
        message: 'Invalid webhook signature',
        error: 'Unauthorized',
      });
    });
  });

  describe('400: signature valid, body breaks a business rule', () => {
    it.each([
      ['a non-USD currency', { currency: 'EUR' }],
      ['an unknown operation', { operation: 'teleport' }],
      ['an unknown status', { status: 'maybe' }],
      ['a bad occurred_at', { occurred_at: 'yesterday' }],
    ])('rejects %s', async (_label, change) => {
      const body = { ...EVENT, ...change };
      const res = await post(body, sign(body));
      expect(res.status).toBe(400);
    });
  });

  it('checks the signature before the body: invalid body without signature is 401, not 400', async () => {
    const res = await post({ ...EVENT, currency: 'EUR' });
    expect(res.status).toBe(401);
  });
});
