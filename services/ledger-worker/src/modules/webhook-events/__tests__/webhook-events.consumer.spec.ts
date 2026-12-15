import { Logger } from '@nestjs/common';
import type { ConsumedMessage, PublishOptions, RabbitmqService } from '@payops/common';
import { QueryFailedError } from 'typeorm';
import { RecordOutcome } from '../../ledger/enums';
import type { LedgerService } from '../../ledger/ledger.service';
import {
  MAX_DELIVERY_ATTEMPTS,
  RETRY_ATTEMPT_HEADER,
  RETRY_BASE_DELAY_MS,
} from '../message-failures';
import { WebhookEventsConsumer } from '../webhook-events.consumer';
import {
  LEDGER_WEBHOOK_EVENTS_DLQ,
  LEDGER_WEBHOOK_EVENTS_QUEUE,
  LEDGER_WEBHOOK_EVENTS_RETRY_QUEUE,
} from '../webhook-events.queue';

const BODY = {
  provider: 'mockpay',
  eventId: 'evt_01JF3Z8Q2M7X',
  merchantId: 'mrc_1001',
  transactionId: 'txn_8842100391',
  operation: 'purchase',
  status: 'succeeded',
  amountMinor: 15000,
  currency: 'USD',
  merchantOrderId: 'ORD-2026-000123',
  occurredAt: '2026-12-05T10:15:30Z',
  receivedAt: '2026-12-07T22:00:12.724Z',
};

/** A delivery of BODY with any field of the delivery (or the body) overridden. */
const delivery = (
  overrides: Partial<ConsumedMessage> = {},
  body: Record<string, unknown> = {},
): ConsumedMessage => ({
  body: { ...BODY, ...body },
  routingKey: 'webhook.mockpay.purchase',
  messageId: 'mockpay:evt_01JF3Z8Q2M7X',
  headers: { 'x-correlation-id': 'corr-123' },
  redelivered: false,
  ...overrides,
});

/** A Postgres error as TypeORM throws it, with a SQLSTATE code. */
const pgError = (code: string) =>
  new QueryFailedError('INSERT ...', [], Object.assign(new Error(`pg ${code}`), { code }));

type RecordFn = LedgerService['recordWebhookEvent'];

describe('WebhookEventsConsumer', () => {
  let consume: jest.Mock;
  let publish: jest.Mock;
  let record: jest.Mock<ReturnType<RecordFn>, Parameters<RecordFn>>;
  let consumer: WebhookEventsConsumer;

  beforeEach(() => {
    consume = jest.fn().mockResolvedValue(undefined);
    publish = jest.fn().mockResolvedValue(undefined);
    record = jest.fn<ReturnType<RecordFn>, Parameters<RecordFn>>().mockResolvedValue({
      outcome: RecordOutcome.Recorded,
      ledgerTransactionId: 'ltx-1',
    });
    consumer = new WebhookEventsConsumer(
      { consume, publish } as unknown as RabbitmqService,
      { recordWebhookEvent: record } as unknown as LedgerService,
    );
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    // Full jitter: random * ceiling. 0.5 gives half the ceiling, checkable below.
    jest.spyOn(Math, 'random').mockReturnValue(0.5);
  });

  afterEach(() => jest.restoreAllMocks());

  /** The single publish call's arguments: exchange, routing key, body, options. */
  const published = () => {
    expect(publish).toHaveBeenCalledTimes(1);
    const [exchange, routingKey, body, options] = publish.mock.calls[0] as [
      string,
      string,
      unknown,
      { messageId?: string; headers: { [key: string]: string | number }; expirationMs?: number },
    ];
    return { exchange, routingKey, body, options };
  };

  it('starts consuming its own queue on bootstrap', async () => {
    await consumer.onApplicationBootstrap();
    expect(consume).toHaveBeenCalledWith(LEDGER_WEBHOOK_EVENTS_QUEUE.name, expect.any(Function));
  });

  describe('success', () => {
    it('records a money-moving event under its message id and publishes nothing', async () => {
      await expect(consumer.handle(delivery())).resolves.toBeUndefined();

      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({
          provider: 'mockpay',
          eventId: 'evt_01JF3Z8Q2M7X',
          operation: 'purchase',
          amountMinor: 15000,
        }),
        'mockpay:evt_01JF3Z8Q2M7X',
      );
      expect(publish).not.toHaveBeenCalled();
    });

    it('acks a duplicate without publishing anything', async () => {
      record.mockResolvedValue({ outcome: RecordOutcome.Duplicate });
      await expect(consumer.handle(delivery({ redelivered: true }))).resolves.toBeUndefined();
      expect(publish).not.toHaveBeenCalled();
    });

    it('derives the message id from the body when the message has none', async () => {
      await consumer.handle(delivery({ messageId: undefined }));
      expect(record).toHaveBeenCalledWith(expect.anything(), 'mockpay:evt_01JF3Z8Q2M7X');
    });

    it.each([
      ['an authorize', { operation: 'authorize' }],
      ['a void', { operation: 'void' }],
      ['a failed purchase', { status: 'failed' }],
      ['a zero amount', { amountMinor: 0 }],
    ])('ignores %s (moves no money): no ledger write, no retry', async (_label, body) => {
      await expect(consumer.handle(delivery({}, body))).resolves.toBeUndefined();
      expect(record).not.toHaveBeenCalled();
      expect(publish).not.toHaveBeenCalled();
    });
  });

  describe('invalid messages go to the DLQ at once', () => {
    it.each([
      ['a non-object body', delivery({ body: 'hello' })],
      ['an array body', delivery({ body: [BODY] })],
      ['a missing field', delivery({}, { merchantId: undefined })],
      ['a decimal amount', delivery({}, { amountMinor: 150.5 })],
      ['a negative amount', delivery({}, { amountMinor: -1 })],
      ['a lower-case currency', delivery({}, { currency: 'usd' })],
      ['a bad timestamp', delivery({}, { receivedAt: 'yesterday' })],
      ['a message id that disagrees with the body', delivery({ messageId: 'mockpay:evt_other' })],
    ])('%s', async (_label, message) => {
      await expect(consumer.handle(message)).resolves.toBeUndefined();

      expect(record).not.toHaveBeenCalled();
      const { exchange, routingKey, body, options } = published();
      expect(exchange).toBe('');
      expect(routingKey).toBe(LEDGER_WEBHOOK_EVENTS_DLQ.name);
      expect(body).toEqual(message.body);
      expect(options.headers['x-dead-letter-reason']).toBe('not-retryable');
      expect(options.headers[RETRY_ATTEMPT_HEADER]).toBe(1);
    });

    it('keeps x-requeued-from, so a requeued message that fails again can be traced', async () => {
      await consumer.handle(
        delivery({ headers: { 'x-requeued-from': 'f-1' } }, { amountMinor: -1 }),
      );
      expect(published().options.headers['x-requeued-from']).toBe('f-1');
    });

    it('gives each dead letter a unique id, so the DLQ consumer stores it once', async () => {
      await consumer.handle(delivery({}, { amountMinor: -1 }));
      await consumer.handle(delivery({}, { amountMinor: -1 }));
      const ids = (publish.mock.calls as [string, string, unknown, PublishOptions][]).map(
        ([, , , options]) => options.headers?.['x-dead-letter-id'],
      );
      expect(ids).toHaveLength(2);
      for (const id of ids) expect(id).toMatch(/^[0-9a-f-]{36}$/);
      expect(ids[0]).not.toBe(ids[1]);
    });

    it('names the invalid fields but never their values', async () => {
      await consumer.handle(delivery({}, { currency: 'secret-value' }));
      const error = String(published().options.headers['x-last-error']);
      expect(error).toContain('currency');
      expect(error).not.toContain('secret-value');
    });
  });

  describe('failures', () => {
    it('sends a transient failure to the retry queue with a backoff TTL, keeping ids', async () => {
      record.mockRejectedValue(new Error('connection terminated unexpectedly'));

      await expect(consumer.handle(delivery())).resolves.toBeUndefined();

      const { exchange, routingKey, body, options } = published();
      expect(exchange).toBe('');
      expect(routingKey).toBe(LEDGER_WEBHOOK_EVENTS_RETRY_QUEUE.name);
      expect(body).toEqual(BODY);
      expect(options.messageId).toBe('mockpay:evt_01JF3Z8Q2M7X');
      expect(options.headers).toEqual({
        [RETRY_ATTEMPT_HEADER]: 1,
        'x-last-error': 'Error: connection terminated unexpectedly',
        'x-correlation-id': 'corr-123',
      });
      // First retry: ceiling = base, random 0.5 -> half of it.
      expect(options.expirationMs).toBe(RETRY_BASE_DELAY_MS / 2);
    });

    it('doubles the backoff ceiling with each failed attempt', async () => {
      record.mockRejectedValue(new Error('timeout'));
      await consumer.handle(delivery({ headers: { [RETRY_ATTEMPT_HEADER]: 2 } }));

      const { options } = published();
      expect(options.headers[RETRY_ATTEMPT_HEADER]).toBe(3);
      expect(options.expirationMs).toBe((RETRY_BASE_DELAY_MS * 2 ** 2) / 2);
    });

    it.each(['40001', '40P01', '57P01', '08006'])(
      'retries Postgres error %s (serialization, deadlock, shutdown, connection)',
      async (code) => {
        record.mockRejectedValue(pgError(code));
        await consumer.handle(delivery());
        expect(published().routingKey).toBe(LEDGER_WEBHOOK_EVENTS_RETRY_QUEUE.name);
      },
    );

    it.each(['23505', '23514', '22P02', '42P01'])(
      'dead-letters Postgres error %s at once (fails the same way every time)',
      async (code) => {
        record.mockRejectedValue(pgError(code));
        await consumer.handle(delivery());
        const { routingKey, options } = published();
        expect(routingKey).toBe(LEDGER_WEBHOOK_EVENTS_DLQ.name);
        expect(options.headers['x-dead-letter-reason']).toBe('not-retryable');
      },
    );

    it(`dead-letters after ${MAX_DELIVERY_ATTEMPTS} failed deliveries`, async () => {
      record.mockRejectedValue(new Error('still down'));
      await consumer.handle(
        delivery({ headers: { [RETRY_ATTEMPT_HEADER]: MAX_DELIVERY_ATTEMPTS - 1 } }),
      );

      const { routingKey, options } = published();
      expect(routingKey).toBe(LEDGER_WEBHOOK_EVENTS_DLQ.name);
      expect(options.headers[RETRY_ATTEMPT_HEADER]).toBe(MAX_DELIVERY_ATTEMPTS);
      expect(options.headers['x-dead-letter-reason']).toBe('retries-exhausted');
      expect(options.expirationMs).toBeUndefined();
    });

    it('rejects when the retry publish fails too, so the queue dead-letters the original', async () => {
      record.mockRejectedValue(new Error('db down'));
      publish.mockRejectedValue(new Error('RabbitMQ channel is not open'));
      await expect(consumer.handle(delivery())).rejects.toThrow('RabbitMQ channel is not open');
    });
  });
});
