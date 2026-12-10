import { Logger } from '@nestjs/common';
import type { ConsumedMessage, RabbitmqService } from '@payops/common';
import { WebhookEventsConsumer } from '../webhook-events.consumer';
import { LEDGER_WEBHOOK_EVENTS_QUEUE } from '../webhook-events.queue';

const MESSAGE: ConsumedMessage = {
  body: {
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
  },
  routingKey: 'webhook.mockpay.purchase',
  messageId: 'mockpay:evt_01JF3Z8Q2M7X',
  headers: { 'x-correlation-id': 'corr-123' },
  redelivered: false,
};

describe('WebhookEventsConsumer', () => {
  let consume: jest.Mock;
  let consumer: WebhookEventsConsumer;
  let log: jest.SpyInstance;

  beforeEach(() => {
    consume = jest.fn().mockResolvedValue(undefined);
    consumer = new WebhookEventsConsumer({ consume } as unknown as RabbitmqService);
    log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('starts consuming its own queue on bootstrap', async () => {
    await consumer.onApplicationBootstrap();
    expect(consume).toHaveBeenCalledWith(LEDGER_WEBHOOK_EVENTS_QUEUE.name, expect.any(Function));
  });

  it('logs the identifiers and the correlation id', async () => {
    await consumer.handle(MESSAGE);
    expect(log).toHaveBeenCalledWith(
      {
        correlation_id: 'corr-123',
        message_id: 'mockpay:evt_01JF3Z8Q2M7X',
        routing_key: 'webhook.mockpay.purchase',
        redelivered: false,
        provider: 'mockpay',
        event_id: 'evt_01JF3Z8Q2M7X',
        transaction_id: 'txn_8842100391',
        operation: 'purchase',
        status: 'succeeded',
      },
      'webhook event received',
    );
  });

  it('never logs the amount or other payload fields', async () => {
    await consumer.handle(MESSAGE);
    const logged = JSON.stringify(log.mock.calls);
    expect(logged).not.toContain('15000');
    expect(logged).not.toContain('ORD-2026-000123');
  });

  it('resolves, so the message is acked', async () => {
    await expect(consumer.handle(MESSAGE)).resolves.toBeUndefined();
  });
});
