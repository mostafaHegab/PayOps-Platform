/**
 * Integration tests for ledger-worker against real PostgreSQL and RabbitMQ.
 *
 * Needs the Compose infrastructure and the migrations applied:
 *   pnpm compose:infra up -d
 *   pnpm migration:run ledger-worker
 *   pnpm test:integration ledger-worker
 *
 * Settings come from services/ledger-worker/.env. The ledger is append-only (triggers reject
 * DELETE), so rows are not cleaned up: each run uses its own provider and merchant ids, and
 * every query filters on them.
 */
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import {
  RabbitmqService,
  WEBHOOK_EVENTS_EXCHANGE,
  type WebhookEventMessage,
  getRepositoryToken,
  webhookMessageId,
  webhookRoutingKey,
} from '@payops/common';
import amqp from 'amqplib';
import type { Repository } from 'typeorm';
import { AppModule } from '../src/app.module';
import { LedgerTransactionEntity } from '../src/modules/ledger/entities';
import { RecordOutcome } from '../src/modules/ledger/enums';
import { LedgerService, type MoneyMovingEvent } from '../src/modules/ledger/ledger.service';
import { RETRY_ATTEMPT_HEADER } from '../src/modules/webhook-events/message-failures';
import { LEDGER_WEBHOOK_EVENTS_DLQ } from '../src/modules/webhook-events/webhook-events.queue';

jest.setTimeout(30_000);

const RUN = randomUUID().replaceAll('-', '').slice(0, 12);
// Letters only: the provider is a routing-key segment.
const PROVIDER = `itest${RUN}`;

describe('ledger-worker (integration)', () => {
  let app: INestApplication;
  let ledger: LedgerService;
  let transactions: Repository<LedgerTransactionEntity>;
  let broker: amqp.ChannelModel;
  let channel: amqp.ConfirmChannel;

  beforeAll(async () => {
    process.env['LOG_LEVEL'] = 'silent';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    await app.init();
    ledger = app.get(LedgerService);
    transactions = app.get(getRepositoryToken(LedgerTransactionEntity));

    const config = app.get(ConfigService);
    broker = await amqp.connect(
      `amqp://${config.getOrThrow<string>('RABBITMQ_USER')}:` +
        `${encodeURIComponent(config.getOrThrow<string>('RABBITMQ_PASSWORD'))}@` +
        `${config.getOrThrow<string>('RABBITMQ_HOST')}:${config.getOrThrow<number>('RABBITMQ_PORT')}`,
    );
    channel = await broker.createConfirmChannel();
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await broker?.close();
    await app?.close();
  });

  const newEvent = (overrides: Partial<MoneyMovingEvent> = {}): MoneyMovingEvent => ({
    provider: PROVIDER,
    eventId: `evt_${randomUUID()}`,
    merchantId: `mrc_${RUN}`,
    transactionId: `txn_${randomUUID()}`,
    operation: 'purchase',
    status: 'succeeded',
    amountMinor: 15000,
    currency: 'USD',
    merchantOrderId: 'ORD-ITEST-1',
    occurredAt: '2026-12-05T10:15:30Z',
    receivedAt: '2026-12-13T09:00:00.000Z',
    ...overrides,
  });

  const idOf = (event: WebhookEventMessage) => webhookMessageId(event.provider, event.eventId);
  const record = (event: MoneyMovingEvent) => ledger.recordWebhookEvent(event, idOf(event));

  const query = <T>(sql: string, params: unknown[] = []) => transactions.query<T>(sql, params);

  /** Signed balance per account type of one merchant (positive = net debit). */
  const balances = async (merchantId: string) => {
    const rows = await query<{ type: string; balance: string }[]>(
      `SELECT a.type, SUM(p.amount_minor) AS balance
         FROM ledger_postings p JOIN ledger_accounts a ON a.id = p.account_id
        WHERE p.merchant_id = $1 AND a.merchant_id = $1
        GROUP BY a.type`,
      [merchantId],
    );
    return Object.fromEntries(rows.map((r) => [r.type, Number(r.balance)]));
  };

  const transactionsFor = (event: WebhookEventMessage) =>
    transactions.findBy({ provider: event.provider, eventId: event.eventId });

  /** Polls until `check` returns a value (not undefined) or the timeout passes. */
  const eventually = async <T>(check: () => Promise<T | undefined>, timeoutMs = 10_000) => {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const value = await check();
      if (value !== undefined) return value;
      if (Date.now() > deadline) throw new Error('condition not met in time');
      await new Promise((r) => setTimeout(r, 100));
    }
  };

  describe('LedgerService', () => {
    it('records a purchase as two postings that sum to zero', async () => {
      const merchantId = `mrc_${RUN}_purchase`;
      const event = newEvent({ merchantId });

      const result = await record(event);

      expect(result.outcome).toBe(RecordOutcome.Recorded);
      const [txn] = await transactionsFor(event);
      expect(txn).toMatchObject({
        id: result.ledgerTransactionId,
        merchantId,
        operation: 'purchase',
        amountMinor: 15000,
        providerTransactionId: event.transactionId,
      });
      expect(await balances(merchantId)).toEqual({
        provider_clearing: 15000,
        merchant_payable: -15000,
      });
    });

    it('nets a refund and a chargeback against the purchase', async () => {
      const merchantId = `mrc_${RUN}_refund`;
      await record(newEvent({ merchantId, amountMinor: 10000 }));
      await record(newEvent({ merchantId, operation: 'refund', amountMinor: 2500 }));
      await record(newEvent({ merchantId, operation: 'chargeback', amountMinor: 1000 }));

      expect(await balances(merchantId)).toEqual({
        provider_clearing: 6500,
        merchant_payable: -6500,
      });
    });

    it('records a redelivered message once', async () => {
      const event = newEvent();
      expect((await record(event)).outcome).toBe(RecordOutcome.Recorded);
      expect((await record(event)).outcome).toBe(RecordOutcome.Duplicate);
      expect(await transactionsFor(event)).toHaveLength(1);
    });

    it('records exactly one of 10 concurrent deliveries of the same message', async () => {
      const event = newEvent();
      const results = await Promise.all(Array.from({ length: 10 }, () => record(event)));

      expect(results.filter((r) => r.outcome === RecordOutcome.Recorded)).toHaveLength(1);
      expect(results.filter((r) => r.outcome === RecordOutcome.Duplicate)).toHaveLength(9);
      expect(await transactionsFor(event)).toHaveLength(1);
    });

    it('records a purchase and a refund of a new merchant at the same time (no deadlock)', async () => {
      for (let i = 0; i < 5; i++) {
        const merchantId = `mrc_${RUN}_race${i}`;
        const results = await Promise.all([
          record(newEvent({ merchantId, amountMinor: 5000 })),
          record(newEvent({ merchantId, operation: 'refund', amountMinor: 2000 })),
        ]);
        expect(results.map((r) => r.outcome)).toEqual([
          RecordOutcome.Recorded,
          RecordOutcome.Recorded,
        ]);
        expect(await balances(merchantId)).toEqual({
          provider_clearing: 3000,
          merchant_payable: -3000,
        });
        const accounts = await query<{ n: string }[]>(
          'SELECT COUNT(*) AS n FROM ledger_accounts WHERE merchant_id = $1',
          [merchantId],
        );
        expect(Number(accounts[0]?.n)).toBe(2);
      }
    });
  });

  describe('database guards', () => {
    /** Runs `sql` in its own transaction; resolves to the error it failed with, if any. */
    const failureOf = async (sql: string, params: unknown[] = []) => {
      const runner = transactions.manager.connection.createQueryRunner();
      await runner.connect();
      await runner.startTransaction();
      try {
        await runner.query(sql, params);
        await runner.commitTransaction();
        return undefined;
      } catch (err) {
        if (runner.isTransactionActive) await runner.rollbackTransaction();
        return err as Error;
      } finally {
        await runner.release();
      }
    };

    const insertTxn = (id: string) => `
      INSERT INTO ledger_transactions (id, merchant_id, provider, event_id,
        provider_transaction_id, operation, amount_minor, currency)
      VALUES ('${id}', 'mrc_${RUN}_guard', '${PROVIDER}', 'evt_${id}', 'txn', 'purchase', 100, 'USD');`;

    const anyAccount = async () => {
      await record(newEvent({ merchantId: `mrc_${RUN}_guard` }));
      const [row] = await query<{ id: string }[]>(
        'SELECT id FROM ledger_accounts WHERE merchant_id = $1 LIMIT 1',
        [`mrc_${RUN}_guard`],
      );
      return row?.id ?? '';
    };

    it('rejects an unbalanced transaction at COMMIT', async () => {
      const account = await anyAccount();
      const id = randomUUID();
      const err = await failureOf(
        `${insertTxn(id)}
         INSERT INTO ledger_postings (ledger_transaction_id, account_id, merchant_id, amount_minor, currency)
         VALUES ('${id}', '${account}', 'mrc_${RUN}_guard', 100, 'USD'),
                ('${id}', '${account}', 'mrc_${RUN}_guard', -99, 'USD');`,
      );
      expect(err?.message).toContain('is not balanced');
      expect(await transactions.findBy({ id })).toHaveLength(0);
    });

    it('rejects a transaction without postings', async () => {
      const err = await failureOf(insertTxn(randomUUID()));
      expect(err?.message).toContain('is not balanced');
    });

    it('rejects postings that balance only across currencies', async () => {
      const account = await anyAccount();
      const id = randomUUID();
      const err = await failureOf(
        `${insertTxn(id)}
         INSERT INTO ledger_postings (ledger_transaction_id, account_id, merchant_id, amount_minor, currency)
         VALUES ('${id}', '${account}', 'mrc_${RUN}_guard', 100, 'USD'),
                ('${id}', '${account}', 'mrc_${RUN}_guard', -100, 'EUR');`,
      );
      expect(err?.message).toContain('is not balanced');
    });

    it.each([
      ['UPDATE ledger_postings SET amount_minor = amount_minor WHERE merchant_id = $1'],
      ['DELETE FROM ledger_postings WHERE merchant_id = $1'],
      ['UPDATE ledger_transactions SET amount_minor = amount_minor WHERE merchant_id = $1'],
      ['DELETE FROM ledger_transactions WHERE merchant_id = $1'],
    ])('rejects %s (append-only)', async (sql) => {
      await record(newEvent({ merchantId: `mrc_${RUN}_guard` }));
      const err = await failureOf(sql, [`mrc_${RUN}_guard`]);
      expect(err?.message).toContain('is append-only');
    });

    it('rejects deleting inbox rows (deduplication records are permanent)', async () => {
      const event = newEvent();
      await record(event);
      const err = await failureOf('DELETE FROM inbox_messages WHERE message_id = $1', [
        idOf(event),
      ]);
      expect(err?.message).toContain('is append-only');
    });
  });

  describe('through RabbitMQ', () => {
    const publishEvent = async (body: unknown, messageId: string, routingKey: string) => {
      channel.publish(WEBHOOK_EVENTS_EXCHANGE.name, routingKey, Buffer.from(JSON.stringify(body)), {
        persistent: true,
        contentType: 'application/json',
        messageId,
      });
      await channel.waitForConfirms();
    };

    const send = (event: MoneyMovingEvent) =>
      publishEvent(event, idOf(event), webhookRoutingKey(event.provider, event.operation));

    /** Takes this run's message with `messageId` off the DLQ; requeues anything else. */
    const takeFromDlq = (messageId: string) =>
      eventually(async () => {
        const others: amqp.GetMessage[] = [];
        try {
          for (;;) {
            const msg = await channel.get(LEDGER_WEBHOOK_EVENTS_DLQ.name);
            if (msg === false) return undefined;
            if (msg.properties.messageId === messageId) {
              channel.ack(msg);
              return msg;
            }
            others.push(msg);
          }
        } finally {
          for (const other of others) channel.nack(other, false, true);
        }
      });

    it('records a published event', async () => {
      const event = newEvent();
      await send(event);
      const [txn] = await eventually(async () => {
        const rows = await transactionsFor(event);
        return rows.length > 0 ? rows : undefined;
      });
      expect(txn?.eventId).toBe(event.eventId);
    });

    it('retries a transient failure after a delay, then records the event once', async () => {
      const event = newEvent();
      const spy = jest
        .spyOn(app.get(LedgerService), 'recordWebhookEvent')
        .mockRejectedValueOnce(new Error('connection terminated unexpectedly'));

      await send(event);
      await eventually(async () => {
        const rows = await transactionsFor(event);
        return rows.length > 0 ? rows : undefined;
      });

      expect(spy).toHaveBeenCalledTimes(2);
      expect(await transactionsFor(event)).toHaveLength(1);
    });

    it('dead-letters an invalid message with the reason', async () => {
      const messageId = `${PROVIDER}:evt_invalid_${randomUUID()}`;
      await publishEvent({ provider: PROVIDER, amountMinor: 'lots' }, messageId, 'webhook.x.y');

      const msg = await takeFromDlq(messageId);
      const headers = msg.properties.headers ?? {};
      expect(headers['x-dead-letter-reason']).toBe('not-retryable');
      expect(headers[RETRY_ATTEMPT_HEADER]).toBe(1);
      expect(String(headers['x-last-error'])).toContain('InvalidMessageError');
    });

    it('dead-letters a message that is not JSON (nacked, then dead-lettered by the queue)', async () => {
      const messageId = `${PROVIDER}:evt_notjson_${randomUUID()}`;
      channel.publish(WEBHOOK_EVENTS_EXCHANGE.name, 'webhook.x.y', Buffer.from('{not json'), {
        persistent: true,
        messageId,
      });
      await channel.waitForConfirms();

      const msg = await takeFromDlq(messageId);
      expect(msg.content.toString()).toBe('{not json');
    });

    it('keeps the broker connection healthy after the failures above', () => {
      expect(app.get(RabbitmqService).isHealthy()).toBe(true);
    });
  });
});
