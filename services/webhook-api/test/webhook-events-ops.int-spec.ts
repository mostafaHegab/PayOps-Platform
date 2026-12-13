/**
 * Integration tests for the operations endpoints that write: POST /webhook-events (create an
 * event the provider never delivered) and POST /webhook-events/:id/replay, against real
 * PostgreSQL and RabbitMQ. Commands: see webhooks.int-spec.ts.
 *
 * Each run uses its own provider name and a private queue bound to it, so it only sees its
 * own rows and messages; the rows are deleted at the end.
 */
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { WEBHOOK_EVENTS_EXCHANGE, getRepositoryToken } from '@payops/common';
import amqp from 'amqplib';
import type { Repository } from 'typeorm';
import { AppModule } from '../src/app.module';
import { WebhookEventEntity } from '../src/modules/webhooks/entities';
import { extractSignedFields, signWebhook } from '../src/modules/webhooks/guards';

jest.setTimeout(30_000);

// Letters only: the provider becomes a routing-key segment.
const PROVIDER = `itest${randomUUID().replaceAll('-', '').slice(0, 12)}`;
/** How long to wait before concluding "no (more) messages were published". */
const QUIET_PERIOD_MS = 750;

interface Received {
  body: Record<string, unknown>;
  messageId: string | undefined;
  headers: Record<string, unknown>;
}

describe('/webhook-events operations (integration)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let secret: string;
  let repo: Repository<WebhookEventEntity>;
  let consumer: amqp.ChannelModel;
  const received: Received[] = [];

  beforeAll(async () => {
    process.env['LOG_LEVEL'] = 'silent';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    await app.listen(0);
    baseUrl = await app.getUrl();
    repo = app.get(getRepositoryToken(WebhookEventEntity));

    const config = app.get(ConfigService);
    secret = config.getOrThrow<string>('WEBHOOK_SIGNING_SECRET');
    consumer = await amqp.connect(
      `amqp://${config.getOrThrow<string>('RABBITMQ_USER')}:` +
        `${encodeURIComponent(config.getOrThrow<string>('RABBITMQ_PASSWORD'))}@` +
        `${config.getOrThrow<string>('RABBITMQ_HOST')}:${config.getOrThrow<number>('RABBITMQ_PORT')}`,
    );
    const channel = await consumer.createChannel();
    const { queue } = await channel.assertQueue('', { exclusive: true, autoDelete: true });
    await channel.bindQueue(queue, WEBHOOK_EVENTS_EXCHANGE.name, `webhook.${PROVIDER}.#`);
    await channel.consume(
      queue,
      (msg) => {
        if (!msg) return;
        received.push({
          body: JSON.parse(msg.content.toString()) as Record<string, unknown>,
          // amqplib types messageId as `any`; narrow it.
          messageId:
            typeof msg.properties.messageId === 'string' ? msg.properties.messageId : undefined,
          headers: msg.properties.headers ?? {},
        });
      },
      { noAck: true },
    );
  });

  afterAll(async () => {
    await repo?.delete({ provider: PROVIDER });
    await consumer?.close();
    await app?.close();
  });

  const newEvent = (overrides: Record<string, unknown> = {}) => ({
    provider: PROVIDER,
    eventId: `evt_${randomUUID()}`,
    merchantId: 'mrc_itest',
    transactionId: `txn_${randomUUID()}`,
    operation: 'purchase',
    status: 'succeeded',
    amountMinor: 15000,
    currency: 'USD',
    merchantOrderId: 'ORD-ITEST-1',
    ...overrides,
  });

  const create = (body: Record<string, unknown>) =>
    fetch(`${baseUrl}/webhook-events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  const replay = (id: string, correlationId: string = randomUUID()) =>
    fetch(`${baseUrl}/webhook-events/${id}/replay`, {
      method: 'POST',
      headers: { 'x-correlation-id': correlationId },
    });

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

  describe('POST /webhook-events', () => {
    it('stores a money-moving event as manual and publishes it like a webhook', async () => {
      const event = newEvent({ metadata: { ticket: 'OPS-1' } });

      const res = await create(event);

      expect(res.status).toBe(201);
      const body = (await res.json()) as { id: string; published: boolean };
      expect(body.published).toBe(true);
      const row = await repo.findOneByOrFail({ id: body.id });
      expect(row).toMatchObject({
        provider: PROVIDER,
        eventId: event.eventId,
        source: 'manual',
        amountMinor: 15000,
        metadata: { ticket: 'OPS-1' },
      });
      const [message, ...rest] = await settledMessagesFor(event.eventId, 1);
      expect(rest).toHaveLength(0);
      expect(message?.messageId).toBe(`${PROVIDER}:${event.eventId}`);
      expect(message?.body).toMatchObject({ provider: PROVIDER, amountMinor: 15000 });
    });

    it('stores but does not publish an event that moves no money', async () => {
      const event = newEvent({ operation: 'authorize' });

      const res = await create(event);

      expect(res.status).toBe(201);
      await expect(res.json()).resolves.toMatchObject({ published: false });
      expect(await settledMessagesFor(event.eventId, 0)).toHaveLength(0);
    });

    it('answers 409 with the existing id when the event is already stored', async () => {
      const event = newEvent();
      const first = (await (await create(event)).json()) as { id: string };

      const res = await create({ ...event, amountMinor: 999 });

      expect(res.status).toBe(409);
      await expect(res.json()).resolves.toMatchObject({ id: first.id });
      expect(await repo.findBy({ provider: PROVIDER, eventId: event.eventId })).toHaveLength(1);
      expect(await settledMessagesFor(event.eventId, 1)).toHaveLength(1);
    });

    it('makes the provider webhook for the same event a duplicate', async () => {
      const event = newEvent();
      await create(event);

      const webhook = {
        merchant_id: event.merchantId,
        transaction_id: event.transactionId,
        operation: event.operation,
        status: event.status,
        amount_minor: event.amountMinor,
        currency: event.currency,
        merchant_order_id: event.merchantOrderId,
        event_id: event.eventId,
      };
      const fields = extractSignedFields(webhook);
      if (!fields) throw new Error('test event is not signable');
      const res = await fetch(`${baseUrl}/webhooks/${PROVIDER}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-payment-signature': signWebhook(secret, fields),
        },
        body: JSON.stringify(webhook),
      });

      expect(res.status).toBe(200);
      await expect(res.json()).resolves.toEqual({ status: 'duplicate' });
      expect(await settledMessagesFor(event.eventId, 1)).toHaveLength(1);
    });

    it('is listed with source=manual', async () => {
      const event = newEvent();
      await create(event);

      const res = await fetch(
        `${baseUrl}/webhook-events?provider=${PROVIDER}&source=manual&limit=100`,
      );

      const page = (await res.json()) as { items: { eventId: string; source: string }[] };
      expect(page.items.map((i) => i.eventId)).toContain(event.eventId);
      expect(page.items.every((i) => i.source === 'manual')).toBe(true);
    });
  });

  describe('POST /webhook-events/:id/replay', () => {
    it('publishes the stored event again with the original message id', async () => {
      const event = newEvent();
      const { id } = (await (await create(event)).json()) as { id: string };
      await settledMessagesFor(event.eventId, 1);

      const res = await replay(id, 'corr-replay-1');

      expect(res.status).toBe(202);
      await expect(res.json()).resolves.toEqual({ messageId: `${PROVIDER}:${event.eventId}` });
      const messages = await settledMessagesFor(event.eventId, 2);
      expect(messages).toHaveLength(2);
      const [original, copy] = messages;
      expect(copy?.messageId).toBe(original?.messageId);
      expect(copy?.body).toEqual(original?.body);
      expect(copy?.headers).toMatchObject({
        'x-correlation-id': 'corr-replay-1',
        'x-replayed': 'true',
      });
    });

    it('answers 422 for an event that moves no money, publishing nothing', async () => {
      const event = newEvent({ status: 'failed' });
      const { id } = (await (await create(event)).json()) as { id: string };

      const res = await replay(id);

      expect(res.status).toBe(422);
      expect(await settledMessagesFor(event.eventId, 0)).toHaveLength(0);
    });

    it('answers 404 for an unknown id', async () => {
      expect((await replay(randomUUID())).status).toBe(404);
    });
  });
});
