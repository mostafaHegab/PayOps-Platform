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
  encodeCursor,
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
import { InvalidMessageError } from '../src/modules/webhook-events/message-failures';
import { LEDGER_WEBHOOK_EVENTS_DLQ } from '../src/modules/webhook-events/webhook-events.queue';

jest.setTimeout(30_000);

const RUN = randomUUID().replaceAll('-', '').slice(0, 12);
// Letters only: the provider is a routing-key segment.
const PROVIDER = `itest${RUN}`;

describe('ledger-worker (integration)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let ledger: LedgerService;
  let transactions: Repository<LedgerTransactionEntity>;
  let broker: amqp.ChannelModel;
  let channel: amqp.ConfirmChannel;

  beforeAll(async () => {
    process.env['LOG_LEVEL'] = 'silent';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    await app.listen(0);
    baseUrl = await app.getUrl();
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

  describe('ops read endpoints', () => {
    const getJson = async <T>(path: string) => {
      const res = await fetch(`${baseUrl}${path}`);
      return { status: res.status, body: (await res.json()) as T };
    };

    interface Page {
      items: { id: string; eventId: string; operation: string }[];
      nextCursor: string | null;
    }

    it('lists a merchant transactions newest first, page by page', async () => {
      const merchantId = `mrc_${RUN}_list`;
      const events = [
        newEvent({ merchantId, amountMinor: 100 }),
        newEvent({ merchantId, amountMinor: 200 }),
        newEvent({ merchantId, operation: 'refund', amountMinor: 50 }),
      ];
      for (const event of events) await record(event);

      const seen: string[] = [];
      let cursor: string | null = null;
      do {
        const qs = new URLSearchParams({ merchantId, limit: '2' });
        if (cursor) qs.set('cursor', cursor);
        const { status, body } = await getJson<Page>(`/ledger/transactions?${qs.toString()}`);
        expect(status).toBe(200);
        seen.push(...body.items.map((i) => i.eventId));
        cursor = body.nextCursor;
      } while (cursor);

      expect(seen).toEqual(events.map((e) => e.eventId).reverse());
    });

    it('filters by operation and rejects a cursor that points at nothing', async () => {
      const merchantId = `mrc_${RUN}_filter`;
      await record(newEvent({ merchantId }));
      await record(newEvent({ merchantId, operation: 'chargeback', amountMinor: 10 }));

      const { body } = await getJson<Page>(
        `/ledger/transactions?merchantId=${merchantId}&operation=chargeback`,
      );
      expect(body.items.map((i) => i.operation)).toEqual(['chargeback']);

      const cursor = Buffer.from(randomUUID()).toString('base64url');
      const res = await getJson(`/ledger/transactions?merchantId=${merchantId}&cursor=${cursor}`);
      expect(res.status).toBe(400);
    });

    it('counts and sums the transactions per operation and currency', async () => {
      const merchantId = `mrc_${RUN}_txstats`;
      await record(newEvent({ merchantId, amountMinor: 10000 }));
      await record(newEvent({ merchantId, amountMinor: 5000 }));
      await record(newEvent({ merchantId, operation: 'refund', amountMinor: 2500 }));
      await record(newEvent({ merchantId, amountMinor: 700, currency: 'EUR' }));
      const stats = async (filters = '') =>
        (await getJson(`/ledger/transactions/stats?merchantId=${merchantId}${filters}`)).body;

      const refunds = {
        operation: 'refund',
        currency: 'USD',
        transactions: 1,
        amountMinor: 2500,
      };
      expect(await stats()).toEqual({
        transactions: 4,
        totals: [
          { operation: 'purchase', currency: 'EUR', transactions: 1, amountMinor: 700 },
          { operation: 'purchase', currency: 'USD', transactions: 2, amountMinor: 15000 },
          refunds,
        ],
      });
      // Per day: all of them today. UTC+14 and UTC-11 are never on the same day.
      const daily = async (timeZone: string) =>
        (
          await getJson<{ day: string; count: number }[]>(
            `/ledger/transactions/stats/daily?merchantId=${merchantId}&timeZone=${timeZone}`,
          )
        ).body;
      const [east, west] = [await daily('Pacific/Kiritimati'), await daily('Pacific/Pago_Pago')];
      expect(east.map((d) => d.count)).toEqual([4]);
      expect(west.map((d) => d.count)).toEqual([4]);
      expect(east[0]?.day).not.toBe(west[0]?.day);

      expect(await stats('&operation=refund')).toEqual({ transactions: 1, totals: [refunds] });
      expect(await stats('&createdTo=2020-01-01T00:00:00Z')).toEqual({
        transactions: 0,
        totals: [],
      });
    });

    it('returns a transaction with its postings, debit first', async () => {
      const event = newEvent({ operation: 'refund', amountMinor: 700 });
      const { ledgerTransactionId } = await record(event);

      const { status, body } = await getJson<{
        eventId: string;
        postings: { accountType: string; amountMinor: number }[];
      }>(`/ledger/transactions/${ledgerTransactionId}`);

      expect(status).toBe(200);
      expect(body.eventId).toBe(event.eventId);
      expect(body.postings.map((p) => [p.accountType, p.amountMinor])).toEqual([
        ['merchant_payable', 700],
        ['provider_clearing', -700],
      ]);
      expect((await getJson(`/ledger/transactions/${randomUUID()}`)).status).toBe(404);
    });

    it("returns a merchant's balances, derived from the postings", async () => {
      const merchantId = `mrc_${RUN}_balances`;
      await record(newEvent({ merchantId, amountMinor: 10000 }));
      await record(newEvent({ merchantId, operation: 'refund', amountMinor: 2500 }));

      const { body } = await getJson<{
        accounts: { type: string; currency: string; balanceMinor: number; postingCount: number }[];
      }>(`/ledger/merchants/${merchantId}/balances`);

      expect(body.accounts).toEqual([
        expect.objectContaining({
          type: 'merchant_payable',
          currency: 'USD',
          balanceMinor: -7500,
          postingCount: 2,
        }),
        expect.objectContaining({
          type: 'provider_clearing',
          currency: 'USD',
          balanceMinor: 7500,
          postingCount: 2,
        }),
      ]);
    });

    it('lists one row per merchant: balances, filters, paging and statistics', async () => {
      interface Page {
        items: {
          merchantId: string;
          accounts: { type: string; currency: string; balanceMinor: number }[];
        }[];
        nextCursor: string | null;
      }
      const get = <T>(path: string, params: Record<string, string>) =>
        getJson<T>(`/ledger/${path}?${new URLSearchParams(params).toString()}`);

      const merchantId = `mrc_${RUN}_m1`;
      await record(newEvent({ merchantId, amountMinor: 10000 }));
      await record(newEvent({ merchantId, operation: 'refund', amountMinor: 2500 }));
      await record(newEvent({ merchantId, amountMinor: 700, currency: 'EUR' }));
      const totals = [
        { type: 'merchant_payable', currency: 'EUR', balanceMinor: -700 },
        { type: 'provider_clearing', currency: 'EUR', balanceMinor: 700 },
        { type: 'merchant_payable', currency: 'USD', balanceMinor: -7500 },
        { type: 'provider_clearing', currency: 'USD', balanceMinor: 7500 },
      ];

      // Four accounts, one row.
      const { body } = await get<Page>('merchants', { merchantId });
      expect(body.nextCursor).toBeNull();
      expect(body.items).toHaveLength(1);
      expect(body.items[0]?.accounts).toMatchObject(totals); // ids and posting counts aside
      expect((await get<unknown>('accounts/stats', { merchantId })).body).toEqual({
        accounts: 4,
        merchants: 1,
        totals,
      });

      // Only the matching accounts, in the row and in the statistics.
      const filters = { merchantId, type: 'merchant_payable', currency: 'USD' };
      const filtered = (await get<Page>('merchants', filters)).body.items;
      expect(filtered.map((m) => m.accounts)).toEqual([[expect.objectContaining(totals[2])]]);
      expect((await get<unknown>('accounts/stats', filters)).body).toEqual({
        accounts: 1,
        merchants: 1,
        totals: [totals[2]],
      });
      expect((await get<Page>('merchants', { merchantId, currency: 'EGP' })).body.items).toEqual(
        [],
      );

      // The transaction list has the currency filter too.
      const inEuros = await get<{ items: unknown[] }>('transactions', {
        merchantId,
        currency: 'EUR',
      });
      expect(inEuros.body.items).toEqual([
        expect.objectContaining({ merchantId, currency: 'EUR', amountMinor: 700 }),
      ]);

      // Two more merchants. The list can't be filtered by this run, only by creation time, so
      // page through everything since this merchant and look at our own.
      await record(newEvent({ merchantId: `mrc_${RUN}_m2` }));
      await record(newEvent({ merchantId: `mrc_${RUN}_m3` }));
      const [first] = await query<{ from: Date }[]>(
        'SELECT MIN(created_at) AS "from" FROM ledger_accounts WHERE merchant_id = $1',
        [merchantId],
      );
      const createdFrom = first?.from.toISOString() ?? '';
      const seen: string[] = [];
      let cursor: string | null = null;
      do {
        const page: { body: Page } = await get<Page>('merchants', {
          createdFrom,
          limit: '1',
          ...(cursor ? { cursor } : {}),
        });
        seen.push(...page.body.items.map((m) => m.merchantId));
        cursor = page.body.nextCursor;
      } while (cursor !== null && seen.length < 50);
      expect(seen.filter((id) => id.startsWith(`mrc_${RUN}_m`))).toEqual([
        merchantId,
        `mrc_${RUN}_m2`,
        `mrc_${RUN}_m3`,
      ]);

      const unknown = { cursor: encodeCursor(randomUUID()) };
      expect((await get<Page>('merchants', unknown)).status).toBe(400);
    });

    it('returns no accounts for an unknown merchant', async () => {
      const { status, body } = await getJson<{ accounts: unknown[] }>(
        `/ledger/merchants/mrc_${RUN}_nobody/balances`,
      );
      expect(status).toBe(200);
      expect(body.accounts).toEqual([]);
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

    interface DeadLetter {
      id: string;
      messageId: string | null;
      reason: string;
      lastError: string | null;
      attempts: number | null;
      status: string;
      body: string;
      headers: Record<string, unknown>;
    }

    /** The dead letters stored for `messageId`, via the ops API (newest first). */
    const deadLettersFor = async (messageId: string) => {
      const res = await fetch(`${baseUrl}/dead-letters?messageId=${encodeURIComponent(messageId)}`);
      return ((await res.json()) as { items: DeadLetter[] }).items;
    };

    /** Waits until at least `count` dead letters exist for `messageId`; returns the newest, in detail. */
    const deadLetterFor = async (messageId: string, count = 1) => {
      const [newest] = await eventually(async () => {
        const items = await deadLettersFor(messageId);
        return items.length >= count ? items : undefined;
      });
      const res = await fetch(`${baseUrl}/dead-letters/${newest!.id}`);
      return (await res.json()) as DeadLetter;
    };

    const requeue = (id: string) =>
      fetch(`${baseUrl}/dead-letters/${id}/requeue`, { method: 'POST' });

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

      // Only this event's calls: other messages (e.g. from webhook-api's integration tests,
      // which publish to the same exchange) may be consumed meanwhile.
      const callsForEvent = spy.mock.calls.filter(([e]) => e.eventId === event.eventId);
      expect(callsForEvent).toHaveLength(2);
      expect(await transactionsFor(event)).toHaveLength(1);
    });

    it('stores an invalid message as a dead letter with the reason', async () => {
      const messageId = `${PROVIDER}:evt_invalid_${randomUUID()}`;
      await publishEvent({ provider: PROVIDER, amountMinor: 'lots' }, messageId, 'webhook.x.y');

      const letter = await deadLetterFor(messageId);
      expect(letter).toMatchObject({ reason: 'not-retryable', attempts: 1, status: 'pending' });
      expect(letter.lastError).toContain('InvalidMessageError');
      expect(JSON.parse(letter.body)).toEqual({ provider: PROVIDER, amountMinor: 'lots' });
      expect(letter.headers['x-dead-letter-id']).toBe(letter.id);
    });

    it('counts dead letters per status, and filters by date', async () => {
      const messageId = `${PROVIDER}:evt_stats_${randomUUID()}`;
      const get = async (path: string, dates = '') => {
        const res = await fetch(
          `${baseUrl}/dead-letters${path}?messageId=${encodeURIComponent(messageId)}${dates}`,
        );
        return res.json();
      };
      await publishEvent({ provider: PROVIDER }, messageId, 'webhook.x.y');
      const first = await deadLetterFor(messageId);
      expect(await get('/stats')).toEqual({ total: 1, pending: 1, requeued: 0 });

      // Still invalid, so it fails again and comes back as a second dead letter.
      await requeue(first.id);
      await deadLetterFor(messageId, 2);
      expect(await get('/stats')).toEqual({ total: 2, pending: 1, requeued: 1 });

      const before = '&deadLetteredTo=2020-01-01T00:00:00Z';
      expect(await get('/stats', before)).toEqual({ total: 0, pending: 0, requeued: 0 });
      expect(await get('', before)).toEqual({ items: [], nextCursor: null });
    });

    it('stores a message that is not JSON (nacked, dead-lettered by RabbitMQ), and refuses to requeue it', async () => {
      const messageId = `${PROVIDER}:evt_notjson_${randomUUID()}`;
      channel.publish(WEBHOOK_EVENTS_EXCHANGE.name, 'webhook.x.y', Buffer.from('{not json'), {
        persistent: true,
        messageId,
      });
      await channel.waitForConfirms();

      const letter = await deadLetterFor(messageId);
      expect(letter).toMatchObject({ reason: 'rejected', body: '{not json', attempts: null });

      expect((await requeue(letter.id)).status).toBe(422);
      expect((await deadLetterFor(messageId)).status).toBe('pending');
    });

    it('stores a DLQ message delivered twice once', async () => {
      const messageId = `${PROVIDER}:evt_twice_${randomUUID()}`;
      const headers = { 'x-dead-letter-id': randomUUID(), 'x-dead-letter-reason': 'not-retryable' };
      for (let i = 0; i < 2; i++) {
        channel.sendToQueue(LEDGER_WEBHOOK_EVENTS_DLQ.name, Buffer.from('{}'), {
          messageId,
          headers,
        });
      }
      await channel.waitForConfirms();

      await deadLetterFor(messageId);
      await new Promise((r) => setTimeout(r, 500));
      expect(await deadLettersFor(messageId)).toHaveLength(1);
    });

    it('requeues a dead letter once the cause is fixed, and it is recorded', async () => {
      const event = newEvent();
      // Fail this event (not-retryable, straight to the DLQ) until the "fix" below.
      const ledger = app.get(LedgerService);
      const original = ledger.recordWebhookEvent.bind(ledger);
      let broken = true;
      jest
        .spyOn(ledger, 'recordWebhookEvent')
        .mockImplementation((e, id) =>
          broken && e.eventId === event.eventId
            ? Promise.reject(new InvalidMessageError('simulated bug'))
            : original(e, id),
        );

      await send(event);
      const letter = await deadLetterFor(idOf(event));
      expect(await transactionsFor(event)).toHaveLength(0);

      broken = false;
      const res = await requeue(letter.id);

      expect(res.status).toBe(202);
      await expect(res.json()).resolves.toMatchObject({
        status: 'requeued',
        queue: 'ledger-worker.webhook-events',
      });
      await eventually(async () => {
        const rows = await transactionsFor(event);
        return rows.length > 0 ? rows : undefined;
      });
      expect((await deadLetterFor(idOf(event))).status).toBe('requeued');
      expect(await transactionsFor(event)).toHaveLength(1);
    });

    it('requeues a dead letter only once under concurrent requests; a new failure is a new dead letter', async () => {
      const messageId = `${PROVIDER}:evt_requeue_${randomUUID()}`;
      await publishEvent({ provider: PROVIDER }, messageId, 'webhook.x.y');
      const letter = await deadLetterFor(messageId);

      const statuses = (await Promise.all([requeue(letter.id), requeue(letter.id)]))
        .map((r) => r.status)
        .sort();

      expect(statuses).toEqual([202, 409]);
      // Still invalid, so it fails again and comes back as a second dead letter.
      const again = await deadLetterFor(messageId, 2);
      expect(again.id).not.toBe(letter.id);
      expect(again.status).toBe('pending');
      expect(again.headers['x-requeued-from']).toBe(letter.id);
    });

    it('deletes one dead letter for good', async () => {
      const messageId = `${PROVIDER}:evt_delete_${randomUUID()}`;
      await publishEvent({ provider: PROVIDER }, messageId, 'webhook.x.y');
      const letter = await deadLetterFor(messageId);
      const other = `${PROVIDER}:evt_keep_${randomUUID()}`;
      await publishEvent({ provider: PROVIDER }, other, 'webhook.x.y');
      await deadLetterFor(other);
      const remove = () => fetch(`${baseUrl}/dead-letters/${letter.id}`, { method: 'DELETE' });

      expect((await remove()).status).toBe(204);
      expect(await deadLettersFor(messageId)).toEqual([]);
      expect(await deadLettersFor(other)).toHaveLength(1);
      expect((await remove()).status).toBe(404);
      expect((await requeue(letter.id)).status).toBe(404);
    });

    it('keeps the broker connection healthy after the failures above', () => {
      expect(app.get(RabbitmqService).isHealthy()).toBe(true);
    });
  });
});
