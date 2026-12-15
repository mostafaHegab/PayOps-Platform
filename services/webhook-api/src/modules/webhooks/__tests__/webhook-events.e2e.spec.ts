import {
  type INestApplication,
  NotFoundException,
  UnprocessableEntityException,
  ValidationPipe,
} from '@nestjs/common';
import { APP_PIPE } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import type {
  ListWebhookEventsResponseDto,
  WebhookEventDetailDto,
  WebhookEventSummaryDto,
} from '../dto';
import { WebhookEventSource, WebhookOperation, WebhookStatus } from '../enums';
import { WebhookEventsController } from '../webhook-events.controller';
import { WebhookEventsService } from '../webhook-events.service';
import { WebhooksService } from '../webhooks.service';

const ID = '3f0c2a8e-7b1d-4c55-9a51-0f6f1f7c2d10';

const SUMMARY: WebhookEventSummaryDto = {
  id: ID,
  provider: 'mockpay',
  eventId: 'evt_1',
  merchantId: 'mrc_1001',
  transactionId: 'txn_1',
  operation: WebhookOperation.Purchase,
  status: WebhookStatus.Succeeded,
  amountMinor: 15000,
  currency: 'USD',
  merchantOrderId: 'ORD-1',
  occurredAt: null,
  source: WebhookEventSource.Provider,
  receivedAt: new Date('2026-12-10T10:00:00.000Z'),
};

/** A valid POST /webhook-events body. */
const CREATE_BODY = {
  provider: 'mockpay',
  eventId: 'evt_manual_1',
  merchantId: 'mrc_1001',
  transactionId: 'txn_1',
  operation: 'purchase',
  status: 'succeeded',
  amountMinor: 15000,
  currency: 'USD',
  merchantOrderId: 'ORD-1',
};

type StoreMock = jest.Mock<
  ReturnType<WebhooksService['store']>,
  Parameters<WebhooksService['store']>
>;
type ReplayMock = jest.Mock<
  ReturnType<WebhooksService['replay']>,
  Parameters<WebhooksService['replay']>
>;
type FindIdMock = jest.Mock<
  ReturnType<WebhooksService['findIdByEventId']>,
  Parameters<WebhooksService['findIdByEventId']>
>;

const DETAIL: WebhookEventDetailDto = { ...SUMMARY, metadata: { card_brand: 'visa' } };

type ListMock = jest.Mock<
  ReturnType<WebhookEventsService['list']>,
  Parameters<WebhookEventsService['list']>
>;
type StatsMock = jest.Mock<
  ReturnType<WebhookEventsService['stats']>,
  Parameters<WebhookEventsService['stats']>
>;
type FindMock = jest.Mock<
  ReturnType<WebhookEventsService['findById']>,
  Parameters<WebhookEventsService['findById']>
>;

/**
 * The controller with the same global ValidationPipe as AppModule. WebhookEventsService is
 * mocked: these tests cover routing and validation; the SQL is covered by
 * test/webhook-events.int-spec.ts against Postgres.
 */
describe('/webhook-events (HTTP)', () => {
  let app: INestApplication;
  let baseUrl: string;
  const list: ListMock = jest.fn<
    ReturnType<WebhookEventsService['list']>,
    Parameters<WebhookEventsService['list']>
  >();
  const stats: StatsMock = jest.fn<
    ReturnType<WebhookEventsService['stats']>,
    Parameters<WebhookEventsService['stats']>
  >();
  const daily = jest.fn<
    ReturnType<WebhookEventsService['daily']>,
    Parameters<WebhookEventsService['daily']>
  >();
  const findById: FindMock = jest.fn<
    ReturnType<WebhookEventsService['findById']>,
    Parameters<WebhookEventsService['findById']>
  >();
  const store: StoreMock = jest.fn<
    ReturnType<WebhooksService['store']>,
    Parameters<WebhooksService['store']>
  >();
  const replay: ReplayMock = jest.fn<
    ReturnType<WebhooksService['replay']>,
    Parameters<WebhooksService['replay']>
  >();
  const findIdByEventId: FindIdMock = jest.fn<
    ReturnType<WebhooksService['findIdByEventId']>,
    Parameters<WebhooksService['findIdByEventId']>
  >();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [WebhookEventsController],
      providers: [
        { provide: WebhookEventsService, useValue: { list, stats, daily, findById } },
        { provide: WebhooksService, useValue: { store, replay, findIdByEventId } },
        { provide: APP_PIPE, useValue: new ValidationPipe({ whitelist: true, transform: true }) },
      ],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    await app.listen(0);
    baseUrl = `${await app.getUrl()}/webhook-events`;
  });

  beforeEach(() => {
    for (const mock of [list, stats, daily, findById, store, replay, findIdByEventId])
      mock.mockReset();
    store.mockResolvedValue({ isDuplicate: false, id: ID, published: true });
    replay.mockResolvedValue({ messageId: 'mockpay:evt_1' });
    const page: ListWebhookEventsResponseDto = { items: [], nextCursor: null };
    list.mockResolvedValue(page);
    findById.mockResolvedValue(DETAIL);
  });

  afterAll(() => app.close());

  describe('stats', () => {
    const counts = { total: 3, succeeded: 2, failed: 1, pending: 0 };

    it('is not taken for an event id, and passes the filters through', async () => {
      stats.mockResolvedValue(counts);

      const res = await fetch(
        `${baseUrl}/stats?merchantId=mrc_1&receivedFrom=2026-12-01T00:00:00Z`,
      );

      expect(res.status).toBe(200);
      await expect(res.json()).resolves.toEqual(counts);
      expect(stats).toHaveBeenCalledWith({
        merchantId: 'mrc_1',
        receivedFrom: '2026-12-01T00:00:00Z',
      });
      expect(findById).not.toHaveBeenCalled();
    });

    it('rejects an invalid filter with 400', async () => {
      expect((await fetch(`${baseUrl}/stats?status=nope`)).status).toBe(400);
      expect(stats).not.toHaveBeenCalled();
    });
  });

  describe('stats/daily', () => {
    it('passes the filters and the time zone through', async () => {
      const days = [{ day: '2026-12-10', count: 2 }];
      daily.mockResolvedValue(days);
      const res = await fetch(`${baseUrl}/stats/daily?timeZone=Africa/Cairo&status=failed`);
      expect(res.status).toBe(200);
      await expect(res.json()).resolves.toEqual(days);
      expect(daily).toHaveBeenCalledWith({ timeZone: 'Africa/Cairo', status: 'failed' });
    });

    it.each(['', '?timeZone=Mars/Base', '?timeZone=%2B02:00'])(
      'rejects a missing or wrong time zone with 400: "%s"',
      async (qs) => {
        expect((await fetch(`${baseUrl}/stats/daily${qs}`)).status).toBe(400);
        expect(daily).not.toHaveBeenCalled();
      },
    );
  });

  describe('list', () => {
    it('returns the page from the service', async () => {
      list.mockResolvedValue({ items: [SUMMARY], nextCursor: 'abc' });

      const res = await fetch(baseUrl);

      expect(res.status).toBe(200);
      await expect(res.json()).resolves.toEqual({
        items: [{ ...SUMMARY, receivedAt: '2026-12-10T10:00:00.000Z' }],
        nextCursor: 'abc',
      });
    });

    it('passes no filters when none are given', async () => {
      await fetch(baseUrl);
      expect(list).toHaveBeenCalledWith({});
    });

    it('converts limit to a number and passes every filter through', async () => {
      const qs = new URLSearchParams({
        limit: '5',
        cursor: 'abc',
        provider: 'mockpay',
        merchantId: 'mrc_1001',
        transactionId: 'txn_1',
        operation: 'refund',
        status: 'failed',
        receivedFrom: '2026-12-01T00:00:00Z',
        receivedTo: '2026-12-02T00:00:00Z',
      });

      expect((await fetch(`${baseUrl}?${qs.toString()}`)).status).toBe(200);
      expect(list).toHaveBeenCalledWith({
        limit: 5,
        cursor: 'abc',
        provider: 'mockpay',
        merchantId: 'mrc_1001',
        transactionId: 'txn_1',
        operation: 'refund',
        status: 'failed',
        receivedFrom: '2026-12-01T00:00:00Z',
        receivedTo: '2026-12-02T00:00:00Z',
      });
    });

    it('drops unknown query parameters', async () => {
      await fetch(`${baseUrl}?amountMinor=1&provider=mockpay`);
      expect(list).toHaveBeenCalledWith({ provider: 'mockpay' });
    });

    it.each([
      ['limit=0'],
      ['limit=101'],
      ['limit=abc'],
      ['limit=2.5'],
      ['status=settled'],
      ['operation=transfer'],
      ['receivedFrom=yesterday'],
      ['receivedTo=2026-13-01T00:00:00Z'],
      [`cursor=${'a'.repeat(65)}`],
      [`provider=${'p'.repeat(129)}`],
    ])('rejects %s with 400 without calling the service', async (qs) => {
      const res = await fetch(`${baseUrl}?${qs}`);
      expect(res.status).toBe(400);
      expect(list).not.toHaveBeenCalled();
    });
  });

  describe('get', () => {
    it('returns the event with its metadata', async () => {
      const res = await fetch(`${baseUrl}/${ID}`);

      expect(res.status).toBe(200);
      await expect(res.json()).resolves.toEqual({
        ...DETAIL,
        receivedAt: '2026-12-10T10:00:00.000Z',
      });
      expect(findById).toHaveBeenCalledWith(ID);
    });

    it('rejects an id that is not a UUID with 400 without calling the service', async () => {
      const res = await fetch(`${baseUrl}/evt_1`);
      expect(res.status).toBe(400);
      expect(findById).not.toHaveBeenCalled();
    });

    it('answers 404 when the service finds nothing', async () => {
      findById.mockRejectedValue(new NotFoundException('Webhook event not found'));
      const res = await fetch(`${baseUrl}/${ID}`);
      expect(res.status).toBe(404);
    });
  });

  describe('create', () => {
    const post = (body: unknown, headers: Record<string, string> = {}) =>
      fetch(baseUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: JSON.stringify(body),
      });

    it('stores the event as manual and answers 201 with its id', async () => {
      const res = await post(
        { ...CREATE_BODY, metadata: { ticket: 'OPS-1' } },
        { 'x-correlation-id': 'corr-1' },
      );

      expect(res.status).toBe(201);
      await expect(res.json()).resolves.toEqual({ id: ID, published: true });
      const { provider, ...event } = CREATE_BODY;
      expect(store).toHaveBeenCalledWith(
        provider,
        { ...event, metadata: { ticket: 'OPS-1' } },
        expect.any(String),
        WebhookEventSource.Manual,
      );
    });

    it('answers 409 with the existing id for a duplicate', async () => {
      store.mockResolvedValue({ isDuplicate: true });
      findIdByEventId.mockResolvedValue(ID);

      const res = await post(CREATE_BODY);

      expect(res.status).toBe(409);
      await expect(res.json()).resolves.toMatchObject({ statusCode: 409, id: ID });
      expect(findIdByEventId).toHaveBeenCalledWith('mockpay', 'evt_manual_1');
    });

    it.each([
      ['a provider with a dot', { provider: 'mock.pay' }],
      ['a provider with a wildcard', { provider: 'mock#' }],
      ['a negative amount', { amountMinor: -1 }],
      ['a decimal amount', { amountMinor: 1.5 }],
      ['an unsupported currency', { currency: 'EUR' }],
      ['an unknown operation', { operation: 'transfer' }],
      ['a bad occurredAt', { occurredAt: 'yesterday' }],
      ['a missing eventId', { eventId: undefined }],
    ])('rejects %s with 400 without storing', async (_name, change) => {
      const res = await post({ ...CREATE_BODY, ...change });
      expect(res.status).toBe(400);
      expect(store).not.toHaveBeenCalled();
    });
  });

  describe('replay', () => {
    const replayUrl = (id: string) => `${baseUrl}/${id}/replay`;

    it('answers 202 with the message id', async () => {
      const res = await fetch(replayUrl(ID), { method: 'POST' });

      expect(res.status).toBe(202);
      await expect(res.json()).resolves.toEqual({ messageId: 'mockpay:evt_1' });
      expect(replay).toHaveBeenCalledWith(ID, expect.any(String));
    });

    it('rejects an id that is not a UUID with 400', async () => {
      const res = await fetch(replayUrl('evt_1'), { method: 'POST' });
      expect(res.status).toBe(400);
      expect(replay).not.toHaveBeenCalled();
    });

    it('passes 404 and 422 from the service through', async () => {
      replay.mockRejectedValueOnce(new NotFoundException());
      expect((await fetch(replayUrl(ID), { method: 'POST' })).status).toBe(404);
      replay.mockRejectedValueOnce(new UnprocessableEntityException());
      expect((await fetch(replayUrl(ID), { method: 'POST' })).status).toBe(422);
    });
  });
});
