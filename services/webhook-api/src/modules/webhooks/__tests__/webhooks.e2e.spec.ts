import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_PIPE } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { validateEnv } from '../../../config/env.validation';
import { extractSignedFields, signWebhook } from '../guards';
import { WebhooksController } from '../webhooks.controller';
import { WebhooksService } from '../webhooks.service';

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

type StoreMock = jest.Mock<
  ReturnType<WebhooksService['store']>,
  Parameters<WebhooksService['store']>
>;

/** Typed mock for WebhooksService.store (an untyped jest.fn() is Mock<any>). */
const newStoreMock = (): StoreMock =>
  jest.fn<ReturnType<WebhooksService['store']>, Parameters<WebhooksService['store']>>();

/**
 * Same HTTP wiring as AppModule for this route: config (validated), the controller with its
 * guard, and the global ValidationPipe. WebhooksService is mocked: storage and publishing
 * need Postgres and RabbitMQ and are covered by integration tests.
 */
async function createApp(
  store: StoreMock,
  extraEnv: Record<string, string> = {},
): Promise<{ app: INestApplication; url: string }> {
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
            ...extraEnv,
          }),
      }),
    ],
    controllers: [WebhooksController],
    providers: [
      { provide: WebhooksService, useValue: { store } },
      { provide: APP_PIPE, useValue: new ValidationPipe({ whitelist: true, transform: true }) },
    ],
  }).compile();
  const app = moduleRef.createNestApplication({ logger: false });
  await app.listen(0);
  return { app, url: `${await app.getUrl()}/webhooks/mockpay` };
}

/** POSTs `body` as JSON, with the signature header only when one is given. */
const postTo = (url: string, body: unknown, signature?: string) =>
  fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(signature === undefined ? {} : { 'x-payment-signature': signature }),
    },
    body: JSON.stringify(body),
  });

describe('POST /webhooks/:provider (HTTP)', () => {
  let app: INestApplication;
  let url: string;
  const store: StoreMock = newStoreMock();

  beforeAll(async () => {
    ({ app, url } = await createApp(store));
  });

  beforeEach(() => {
    store.mockReset();
    store.mockResolvedValue({
      isDuplicate: false,
      id: 'e5d1c3a0-0000-4000-8000-000000000001',
      published: true,
    });
  });

  afterAll(() => app.close());

  const post = (body: unknown, signature?: string) => postTo(url, body, signature);

  it('accepts a correctly signed event', async () => {
    const res = await post(EVENT, sign(EVENT));
    expect(res.status).toBe(202);
    await expect(res.json()).resolves.toEqual({ status: 'accepted' });
  });

  it('passes the provider and the validated event to the service', async () => {
    await post(EVENT, sign(EVENT));
    expect(store).toHaveBeenCalledTimes(1);
    expect(store).toHaveBeenCalledWith(
      'mockpay',
      expect.objectContaining({
        merchantId: EVENT.merchant_id,
        transactionId: EVENT.transaction_id,
        operation: EVENT.operation,
        status: EVENT.status,
        amountMinor: EVENT.amount_minor,
        currency: EVENT.currency,
        merchantOrderId: EVENT.merchant_order_id,
        eventId: EVENT.event_id,
        occurredAt: EVENT.occurred_at,
      }),
      expect.any(String),
    );
  });

  it('maps the snake_case JSON keys to camelCase properties without keeping the originals', async () => {
    await post(EVENT, sign(EVENT));
    const dto = store.mock.calls[0]?.[1];
    for (const key of [
      'merchant_id',
      'transaction_id',
      'amount_minor',
      'event_id',
      'occurred_at',
    ]) {
      expect(dto).not.toHaveProperty(key);
    }
  });

  it('answers 200 "duplicate" when the event was already stored', async () => {
    store.mockResolvedValue({ isDuplicate: true });
    const res = await post(EVENT, sign(EVENT));
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ status: 'duplicate' });
  });

  it('strips unknown fields before they reach the service', async () => {
    const body = { ...EVENT, new_provider_field: 'x' };
    await post(body, sign(body));
    expect(store.mock.calls[0]?.[1]).not.toHaveProperty('new_provider_field');
  });

  it('answers 500 when storing fails, so the provider retries', async () => {
    store.mockRejectedValue(new Error('db down'));
    expect((await post(EVENT, sign(EVENT))).status).toBe(500);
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
      expect(store).not.toHaveBeenCalled();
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
      expect(store).not.toHaveBeenCalled();
    });
  });

  it('checks the signature before the body: invalid body without signature is 401, not 400', async () => {
    const res = await post({ ...EVENT, currency: 'EUR' });
    expect(res.status).toBe(401);
  });
});

// WEBHOOK_SIGNATURE_CHECK_DISABLED=true (allowed only with APP_ENV=local, the default here).
describe('POST /webhooks/:provider with the signature check disabled (HTTP)', () => {
  let app: INestApplication;
  let url: string;
  const store: StoreMock = newStoreMock();

  beforeAll(async () => {
    ({ app, url } = await createApp(store, { WEBHOOK_SIGNATURE_CHECK_DISABLED: 'true' }));
  });

  beforeEach(() => {
    store.mockReset();
    store.mockResolvedValue({
      isDuplicate: false,
      id: 'e5d1c3a0-0000-4000-8000-000000000001',
      published: true,
    });
  });

  afterAll(() => app.close());

  it('accepts an event with no signature header', async () => {
    expect((await postTo(url, EVENT)).status).toBe(202);
    expect(store).toHaveBeenCalledTimes(1);
  });

  it('accepts an event with a wrong signature', async () => {
    expect((await postTo(url, EVENT, sign(EVENT, 'wrong_secret_0123456789abcdef'))).status).toBe(
      202,
    );
  });

  it('still validates the body (400)', async () => {
    expect((await postTo(url, { ...EVENT, currency: 'EUR' })).status).toBe(400);
    expect(store).not.toHaveBeenCalled();
  });
});
