import { type INestApplication, NotFoundException, ValidationPipe } from '@nestjs/common';
import { APP_PIPE } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import type { LedgerTransactionDetailDto, MerchantBalancesDto } from '../dto';
import { LedgerAccountType } from '../enums';
import { LedgerQueriesService, toSafeInteger } from '../ledger-queries.service';
import { LedgerController } from '../ledger.controller';

const ID = '3f0c2a8e-7b1d-4c55-9a51-0f6f1f7c2d10';

const DETAIL: LedgerTransactionDetailDto = {
  id: ID,
  merchantId: 'mrc_1001',
  provider: 'mockpay',
  eventId: 'evt_1',
  providerTransactionId: 'txn_1',
  operation: 'purchase',
  amountMinor: 15000,
  currency: 'USD',
  occurredAt: null,
  createdAt: new Date('2026-12-10T10:00:00.000Z'),
  postings: [],
};

const BALANCES: MerchantBalancesDto = {
  merchantId: 'mrc_1001',
  accounts: [
    {
      accountId: ID,
      type: LedgerAccountType.MerchantPayable,
      currency: 'USD',
      balanceMinor: -15000,
      postingCount: 1,
    },
  ],
};

type Mocked<K extends keyof LedgerQueriesService> = jest.Mock<
  ReturnType<LedgerQueriesService[K]>,
  Parameters<LedgerQueriesService[K]>
>;

/** A typed jest.fn() for one method of LedgerQueriesService. */
const mockOf = <K extends keyof LedgerQueriesService>(): Mocked<K> =>
  jest.fn<ReturnType<LedgerQueriesService[K]>, Parameters<LedgerQueriesService[K]>>();

/**
 * The controller with the same global ValidationPipe as AppModule; the query service is
 * mocked. The SQL is covered by test/ledger.int-spec.ts against Postgres.
 */
describe('/ledger (HTTP)', () => {
  let app: INestApplication;
  let baseUrl: string;
  const list = mockOf<'list'>();
  const findById = mockOf<'findById'>();
  const transactionStats = mockOf<'transactionStats'>();
  const dailyTransactions = mockOf<'dailyTransactions'>();
  const listMerchants = mockOf<'listMerchants'>();
  const accountStats = mockOf<'accountStats'>();
  const merchantBalances = mockOf<'merchantBalances'>();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [LedgerController],
      providers: [
        {
          provide: LedgerQueriesService,
          useValue: {
            list,
            findById,
            transactionStats,
            dailyTransactions,
            listMerchants,
            accountStats,
            merchantBalances,
          },
        },
        { provide: APP_PIPE, useValue: new ValidationPipe({ whitelist: true, transform: true }) },
      ],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    await app.listen(0);
    baseUrl = `${await app.getUrl()}/ledger`;
  });

  beforeEach(() => {
    for (const mock of [
      list,
      findById,
      transactionStats,
      dailyTransactions,
      listMerchants,
      accountStats,
      merchantBalances,
    ])
      mock.mockReset();
    list.mockResolvedValue({ items: [], nextCursor: null });
    findById.mockResolvedValue(DETAIL);
    listMerchants.mockResolvedValue({ items: [], nextCursor: null });
    merchantBalances.mockResolvedValue(BALANCES);
  });

  afterAll(() => app.close());

  describe('GET /ledger/transactions', () => {
    it('converts limit and passes every filter through, dropping unknown ones', async () => {
      const qs = new URLSearchParams({
        limit: '5',
        cursor: 'abc',
        merchantId: 'mrc_1001',
        provider: 'mockpay',
        eventId: 'evt_1',
        providerTransactionId: 'txn_1',
        operation: 'refund',
        currency: 'EUR',
        createdFrom: '2026-12-01T00:00:00Z',
        createdTo: '2026-12-02T00:00:00Z',
        amountMinor: '1',
      });

      expect((await fetch(`${baseUrl}/transactions?${qs.toString()}`)).status).toBe(200);
      expect(list).toHaveBeenCalledWith({
        limit: 5,
        cursor: 'abc',
        merchantId: 'mrc_1001',
        provider: 'mockpay',
        eventId: 'evt_1',
        providerTransactionId: 'txn_1',
        operation: 'refund',
        currency: 'EUR',
        createdFrom: '2026-12-01T00:00:00Z',
        createdTo: '2026-12-02T00:00:00Z',
      });
    });

    it.each([
      ['limit=0'],
      ['limit=101'],
      ['limit=abc'],
      ['operation=authorize'],
      ['currency=JPY'],
      ['createdFrom=yesterday'],
      [`cursor=${'a'.repeat(65)}`],
      [`merchantId=${'m'.repeat(129)}`],
    ])('rejects %s with 400 without calling the service', async (qs) => {
      expect((await fetch(`${baseUrl}/transactions?${qs}`)).status).toBe(400);
      expect(list).not.toHaveBeenCalled();
    });
  });

  describe('GET /ledger/transactions/:id', () => {
    it('returns the transaction', async () => {
      const res = await fetch(`${baseUrl}/transactions/${ID}`);
      expect(res.status).toBe(200);
      await expect(res.json()).resolves.toMatchObject({ id: ID, postings: [] });
    });

    it('answers 400 for an id that is not a UUID, and 404 for an unknown one', async () => {
      expect((await fetch(`${baseUrl}/transactions/evt_1`)).status).toBe(400);
      expect(findById).not.toHaveBeenCalled();
      findById.mockRejectedValue(new NotFoundException());
      expect((await fetch(`${baseUrl}/transactions/${ID}`)).status).toBe(404);
    });
  });

  describe('GET /ledger/merchants', () => {
    it('converts limit and passes every filter through, dropping unknown ones', async () => {
      const qs = new URLSearchParams({
        limit: '5',
        cursor: 'abc',
        merchantId: 'mrc_1001',
        type: 'merchant_payable',
        currency: 'USD',
        createdFrom: '2026-12-01T00:00:00Z',
        createdTo: '2026-12-02T00:00:00Z',
        balanceMinor: '1',
      });

      expect((await fetch(`${baseUrl}/merchants?${qs.toString()}`)).status).toBe(200);
      expect(listMerchants).toHaveBeenCalledWith({
        limit: 5,
        cursor: 'abc',
        merchantId: 'mrc_1001',
        type: 'merchant_payable',
        currency: 'USD',
        createdFrom: '2026-12-01T00:00:00Z',
        createdTo: '2026-12-02T00:00:00Z',
      });
    });

    it.each([['limit=101'], ['type=savings'], ['currency=usd'], ['currency=JPY'], ['createdTo=x']])(
      'rejects %s with 400 without calling the service',
      async (qs) => {
        expect((await fetch(`${baseUrl}/merchants?${qs}`)).status).toBe(400);
        expect(listMerchants).not.toHaveBeenCalled();
      },
    );
  });

  describe('GET /ledger/transactions/stats', () => {
    it('returns the statistics, not a transaction with the id "stats"', async () => {
      const stats = { transactions: 0, totals: [] };
      transactionStats.mockResolvedValue(stats);

      const res = await fetch(`${baseUrl}/transactions/stats?merchantId=mrc_1&operation=refund`);

      expect(res.status).toBe(200);
      await expect(res.json()).resolves.toEqual(stats);
      expect(transactionStats).toHaveBeenCalledWith({ merchantId: 'mrc_1', operation: 'refund' });
      expect(findById).not.toHaveBeenCalled();
    });

    it('rejects an invalid filter with 400', async () => {
      expect((await fetch(`${baseUrl}/transactions/stats?operation=void`)).status).toBe(400);
      expect(transactionStats).not.toHaveBeenCalled();
    });
  });

  describe('GET /ledger/transactions/stats/daily', () => {
    it('passes the filters and the time zone through', async () => {
      const days = [{ day: '2026-12-10', count: 2 }];
      dailyTransactions.mockResolvedValue(days);
      const res = await fetch(
        `${baseUrl}/transactions/stats/daily?timeZone=Africa/Cairo&currency=USD`,
      );
      expect(res.status).toBe(200);
      await expect(res.json()).resolves.toEqual(days);
      expect(dailyTransactions).toHaveBeenCalledWith({ timeZone: 'Africa/Cairo', currency: 'USD' });
    });

    it.each(['', '?timeZone=Mars/Base', '?timeZone=%2B02:00'])(
      'rejects a missing or wrong time zone with 400: "%s"',
      async (qs) => {
        expect((await fetch(`${baseUrl}/transactions/stats/daily${qs}`)).status).toBe(400);
        expect(dailyTransactions).not.toHaveBeenCalled();
      },
    );
  });

  describe('GET /ledger/accounts/stats', () => {
    it('returns the statistics and passes the filters through', async () => {
      const stats = { accounts: 2, merchants: 1, totals: [] };
      accountStats.mockResolvedValue(stats);

      const res = await fetch(`${baseUrl}/accounts/stats?merchantId=mrc_1&currency=EGP`);

      expect(res.status).toBe(200);
      await expect(res.json()).resolves.toEqual(stats);
      expect(accountStats).toHaveBeenCalledWith({ merchantId: 'mrc_1', currency: 'EGP' });
    });

    it('rejects an invalid filter with 400', async () => {
      expect((await fetch(`${baseUrl}/accounts/stats?type=savings`)).status).toBe(400);
      expect(accountStats).not.toHaveBeenCalled();
    });
  });

  describe('GET /ledger/merchants/:merchantId/balances', () => {
    it('returns the balances', async () => {
      const res = await fetch(`${baseUrl}/merchants/mrc_1001/balances`);
      expect(res.status).toBe(200);
      await expect(res.json()).resolves.toEqual(BALANCES);
      expect(merchantBalances).toHaveBeenCalledWith('mrc_1001');
    });

    it('rejects a merchant id longer than 128 characters', async () => {
      expect((await fetch(`${baseUrl}/merchants/${'m'.repeat(129)}/balances`)).status).toBe(400);
      expect(merchantBalances).not.toHaveBeenCalled();
    });
  });
});

describe('toSafeInteger', () => {
  it.each([
    ['0', 0],
    ['-15000', -15000],
    [String(Number.MAX_SAFE_INTEGER), Number.MAX_SAFE_INTEGER],
  ])('converts %s', (text, expected) => {
    expect(toSafeInteger(text)).toBe(expected);
  });

  it.each([['9007199254740993'], ['-9007199254740993'], ['1.5'], ['abc']])('refuses %s', (text) => {
    expect(() => toSafeInteger(text)).toThrow('safe range');
  });
});
