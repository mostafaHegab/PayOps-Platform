/**
 * Integration tests for POST /webhooks/:provider against real PostgreSQL and RabbitMQ.
 *
 * Needs the Compose infrastructure and the migrations applied:
 *   pnpm compose:infra up -d
 *   pnpm migration:run webhook-api
 *   pnpm test:integration webhook-api
 *
 * Settings come from services/webhook-api/.env, like `pnpm start:dev`. Each run uses its own
 * provider name, so tests never see each other's rows or messages; the rows are deleted
 * at the end.
 */
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { RabbitmqService, WEBHOOK_EVENTS_EXCHANGE, getRepositoryToken } from '@payops/common';
import amqp from 'amqplib';
import type { Repository } from 'typeorm';
import { AppModule } from '../src/app.module';
import { WebhookEventEntity } from '../src/modules/webhooks/entities';
import { extractSignedFields, signWebhook } from '../src/modules/webhooks/guards';

jest.setTimeout(30_000);

// Letters only: the provider becomes a routing-key segment, where '.' would add a level.
const PROVIDER = `itest${randomUUID().replaceAll('-', '').slice(0, 12)}`;
/** How long to wait before concluding "no (more) messages were published". */
const QUIET_PERIOD_MS = 750;

interface Received {
  body: Record<string, unknown>;
  routingKey: string;
  messageId: string | undefined;
  headers: Record<string, unknown>;
}

describe('POST /webhooks/:provider (integration)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let secret: string;
  let repo: Repository<WebhookEventEntity>;
  let consumer: amqp.ChannelModel;
  const received: Received[] = [];

  beforeAll(async () => {
    process.env['LOG_LEVEL'] = 'silent'; // real env vars override .env in ConfigModule

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    await app.listen(0);
    baseUrl = await app.getUrl();

    const config = app.get(ConfigService);
    secret = config.getOrThrow<string>('WEBHOOK_SIGNING_SECRET');
    repo = app.get(getRepositoryToken(WebhookEventEntity));

    // A private queue that receives only this run's events.
    const url =
      `amqp://${config.getOrThrow<string>('RABBITMQ_USER')}:` +
      `${encodeURIComponent(config.getOrThrow<string>('RABBITMQ_PASSWORD'))}@` +
      `${config.getOrThrow<string>('RABBITMQ_HOST')}:${config.getOrThrow<number>('RABBITMQ_PORT')}`;
    consumer = await amqp.connect(url);
    const channel = await consumer.createChannel();
    const { queue } = await channel.assertQueue('', { exclusive: true, autoDelete: true });
    await channel.bindQueue(queue, WEBHOOK_EVENTS_EXCHANGE.name, `webhook.${PROVIDER}.#`);
    await channel.consume(
      queue,
      (msg) => {
        if (!msg) return;
        received.push({
          body: JSON.parse(msg.content.toString()) as Record<string, unknown>,
          routingKey: msg.fields.routingKey,
          // amqplib types messageId as `any`; narrow it.
          messageId:
            typeof msg.properties.messageId === 'string' ? msg.properties.messageId : undefined,
          headers: msg.properties.headers ?? {},
        });
      },
      { noAck: true },
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await repo?.delete({ provider: PROVIDER });
    await consumer?.close();
    await app?.close();
  });

  const newEvent = () => ({
    merchant_id: 'mrc_itest',
    transaction_id: `txn_${randomUUID()}`,
    operation: 'purchase',
    status: 'succeeded',
    amount_minor: 15000,
    currency: 'USD',
    merchant_order_id: 'ORD-ITEST-1',
    event_id: `evt_${randomUUID()}`,
    occurred_at: '2026-12-05T10:15:30Z',
    metadata: { card_brand: 'visa' },
  });

  const signatureFor = (event: ReturnType<typeof newEvent>) => {
    const fields = extractSignedFields(event);
    if (!fields) throw new Error('test event is not signable');
    return signWebhook(secret, fields);
  };

  const post = (
    event: ReturnType<typeof newEvent>,
    correlationId = randomUUID(),
    provider = PROVIDER,
  ) =>
    fetch(`${baseUrl}/webhooks/${provider}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-payment-signature': signatureFor(event),
        'x-correlation-id': correlationId,
      },
      body: JSON.stringify(event),
    });

  const rowsFor = (eventId: string) => repo.findBy({ provider: PROVIDER, eventId });
  const messagesFor = (eventId: string) => received.filter((m) => m.body['eventId'] === eventId);

  /** Waits until `count` messages for the event have arrived, then for QUIET_PERIOD_MS more. */
  const settledMessagesFor = async (eventId: string, count: number) => {
    const deadline = Date.now() + 5_000;
    while (messagesFor(eventId).length < count && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 50));
    }
    await new Promise((r) => setTimeout(r, QUIET_PERIOD_MS));
    return messagesFor(eventId);
  };

  it('stores a new event in its own columns and publishes it once (202)', async () => {
    const event = newEvent();
    const correlationId = randomUUID();

    const res = await post(event, correlationId);
    expect(res.status).toBe(202);
    await expect(res.json()).resolves.toEqual({ status: 'accepted' });

    const rows = await rowsFor(event.event_id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      provider: PROVIDER,
      eventId: event.event_id,
      merchantId: event.merchant_id,
      transactionId: event.transaction_id,
      operation: 'purchase',
      status: 'succeeded',
      amountMinor: 15000,
      currency: 'USD',
      merchantOrderId: event.merchant_order_id,
      occurredAt: new Date(event.occurred_at),
      metadata: { card_brand: 'visa' },
    });

    const messages = await settledMessagesFor(event.event_id, 1);
    expect(messages).toHaveLength(1);
    const [message] = messages;
    expect(message?.routingKey).toBe(`webhook.${PROVIDER}.purchase`);
    expect(message?.messageId).toBe(`${PROVIDER}:${event.event_id}`);
    expect(message?.headers['x-correlation-id']).toBe(correlationId);
    expect(message?.body).toEqual({
      provider: PROVIDER,
      eventId: event.event_id,
      merchantId: event.merchant_id,
      transactionId: event.transaction_id,
      operation: 'purchase',
      status: 'succeeded',
      amountMinor: 15000,
      currency: 'USD',
      merchantOrderId: event.merchant_order_id,
      occurredAt: event.occurred_at,
      // expect.any() returns `any`; cast so the matcher type-checks as a property value.
      receivedAt: expect.any(String) as unknown,
    });
    // metadata is unsigned provider data: stored, but never published.
    expect(message?.body).not.toHaveProperty('metadata');
  });

  it.each([
    ['an authorize', { operation: 'authorize' }],
    ['a void', { operation: 'void' }],
    ['a pending purchase', { status: 'pending' }],
    ['a failed refund', { operation: 'refund', status: 'failed' }],
    ['a zero-amount purchase', { amount_minor: 0 }],
  ])('stores %s but does not publish it (moves no money)', async (_label, change) => {
    const event = { ...newEvent(), ...change };

    const res = await post(event);
    expect(res.status).toBe(202);
    await expect(res.json()).resolves.toEqual({ status: 'accepted' });

    expect(await rowsFor(event.event_id)).toHaveLength(1);
    expect(await settledMessagesFor(event.event_id, 0)).toHaveLength(0);
  });

  it('answers 200 to a redelivery and neither stores nor publishes it again', async () => {
    const event = newEvent();
    expect((await post(event)).status).toBe(202);
    await settledMessagesFor(event.event_id, 1);

    const res = await post(event);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ status: 'duplicate' });

    expect(await rowsFor(event.event_id)).toHaveLength(1);
    expect(await settledMessagesFor(event.event_id, 1)).toHaveLength(1);
  });

  it('accepts exactly one of 10 concurrent deliveries of the same event', async () => {
    const event = newEvent();

    const statuses = (await Promise.all(Array.from({ length: 10 }, () => post(event)))).map(
      (r) => r.status,
    );

    expect(statuses.filter((s) => s === 202)).toHaveLength(1);
    expect(statuses.filter((s) => s === 200)).toHaveLength(9);
    expect(await rowsFor(event.event_id)).toHaveLength(1);
    expect(await settledMessagesFor(event.event_id, 1)).toHaveLength(1);
  });

  it('rolls the row back when publishing fails, so the retry is not mistaken for a duplicate', async () => {
    const event = newEvent();
    jest
      .spyOn(app.get(RabbitmqService), 'publish')
      .mockRejectedValueOnce(new Error('broker unavailable'));

    expect((await post(event)).status).toBe(500);
    expect(await rowsFor(event.event_id)).toHaveLength(0);

    // The provider retries: this time it is stored and published.
    expect((await post(event)).status).toBe(202);
    expect(await rowsFor(event.event_id)).toHaveLength(1);
    expect(await settledMessagesFor(event.event_id, 1)).toHaveLength(1);
  });

  it('treats the same event_id from another provider as a different event', async () => {
    const event = newEvent();
    expect((await post(event)).status).toBe(202);

    const other = await post(event, randomUUID(), `${PROVIDER}x`);
    expect(other.status).toBe(202);
    await repo.delete({ provider: `${PROVIDER}x` });
  });
});
