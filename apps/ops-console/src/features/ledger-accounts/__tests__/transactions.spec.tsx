import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import { describeBalance, describePosting } from '../accounts';
import * as api from '../api';
import { LedgerTransactionPage } from '../LedgerTransactionPage';
import { LedgerTransactionsPage } from '../LedgerTransactionsPage';
import { MerchantPage } from '../MerchantPage';

// Replaces the API functions, so no request is sent.
vi.mock('../api');
const getMerchantBalances = vi.mocked(api.getMerchantBalances);
const getLedgerTransactions = vi.mocked(api.getLedgerTransactions);
const getLedgerTransaction = vi.mocked(api.getLedgerTransaction);
const getLedgerTransactionStats = vi.mocked(api.getLedgerTransactionStats);

function posting(id: string, accountType: api.AccountType, amountMinor: number): api.LedgerPosting {
  return { id, accountId: accountType, accountType, amountMinor, currency: 'USD' };
}

const transaction: api.LedgerTransactionDetail = {
  id: 'id-1',
  merchantId: 'mrc_1001',
  provider: 'mockpay',
  eventId: 'evt_1',
  providerTransactionId: 'txn_1',
  operation: 'purchase',
  amountMinor: 15000,
  currency: 'USD',
  occurredAt: null,
  createdAt: '2026-12-10T15:57:49.581Z',
  postings: [
    posting('p1', 'provider_clearing', 10010),
    posting('p2', 'provider_clearing', 4990),
    posting('p3', 'merchant_payable', -15000),
  ],
};

beforeEach(() => {
  vi.resetAllMocks();
  getMerchantBalances.mockResolvedValue([
    {
      accountId: 'a2',
      type: 'merchant_payable',
      currency: 'USD',
      balanceMinor: -7500,
      postingCount: 1,
    },
  ]);
  getLedgerTransactions.mockResolvedValue({ items: [transaction], nextCursor: null });
  getLedgerTransaction.mockResolvedValue(transaction);
  getLedgerTransactionStats.mockResolvedValue({ transactions: 0, totals: [] });
});

/** Opens a URL, with the same routes as App.tsx. */
function open(url = '/ledger-accounts/transactions?range=all') {
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="ledger-accounts/merchants/:merchantId" element={<MerchantPage />} />
        <Route path="ledger-accounts/transactions" element={<LedgerTransactionsPage />} />
        <Route path="ledger-accounts/transactions/:id" element={<LedgerTransactionPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

it.each([
  ['provider_clearing', 100, 'The provider owes us'],
  ['provider_clearing', -100, 'We owe the provider'],
  ['merchant_payable', -100, 'We owe the merchant'],
  ['merchant_payable', 100, 'The merchant owes us'],
  ['merchant_payable', 0, 'Nothing is owed'],
] as const)('describes a %s balance of %i', (type, balance, expected) => {
  expect(describeBalance(type, balance)).toBe(expected);
});

it.each([
  // A purchase or capture, then a refund or chargeback.
  ['provider_clearing', 100, 'The provider owes us more'],
  ['merchant_payable', -100, 'We owe the merchant more'],
  ['merchant_payable', 100, 'We owe the merchant less'],
  ['provider_clearing', -100, 'The provider owes us less'],
] as const)('describes a %s posting of %i', (type, amount, expected) => {
  expect(describePosting(type, amount)).toBe(expected);
});

it("opens on today's transactions of every merchant", async () => {
  open('/ledger-accounts/transactions');
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  await screen.findByText('evt_1');
  screen.getByRole('columnheader', { name: 'Merchant' });
  const filters = { createdFrom: today.toISOString() };
  expect(getLedgerTransactions).toHaveBeenCalledExactlyOnceWith(filters);
  expect(getLedgerTransactionStats).toHaveBeenCalledExactlyOnceWith(filters);
  expect(getMerchantBalances).not.toHaveBeenCalled();
});

it('shows the count and the amount of each operation, one line per currency', async () => {
  getLedgerTransactionStats.mockResolvedValue({
    transactions: 1243,
    totals: [
      { operation: 'purchase', currency: 'EUR', transactions: 2, amountMinor: 700 },
      { operation: 'purchase', currency: 'USD', transactions: 1240, amountMinor: 9900 },
      { operation: 'refund', currency: 'USD', transactions: 1, amountMinor: 2500 },
    ],
  });
  open();
  await screen.findByText('1,243');
  const cardOf = (label: string) => screen.getByText(label, { selector: 'dt' }).parentElement;
  expect(cardOf('Purchases')?.textContent).toBe('Purchases€7.00$99.001,242 transactions');
  expect(cardOf('Refunds')?.textContent).toBe('Refunds$25.001 transaction');
  expect(cardOf('Captures')?.textContent).toBe('Captures–');
});

it('still shows the list when the statistics fail', async () => {
  getLedgerTransactionStats.mockRejectedValue(new Error('down'));
  open();
  await screen.findByText(/Could not load the statistics/);
  await screen.findByText('evt_1');
});

/** Filters by a merchant, as a user does. */
async function filterByMerchant(id: string) {
  await userEvent.click(screen.getByText(/^Filters/));
  await userEvent.type(screen.getByLabelText('Merchant ID'), `${id}{Enter}`);
}

it('sends every filter, and Clear removes them', async () => {
  open();
  await userEvent.click(screen.getByText('Filters'));
  await userEvent.type(screen.getByLabelText('Merchant ID'), ' mrc_1001 ');
  await userEvent.type(screen.getByLabelText('Provider'), 'mockpay');
  await userEvent.type(screen.getByLabelText('Event ID'), 'evt_1');
  await userEvent.type(screen.getByLabelText('Provider transaction ID'), 'txn_1');
  await userEvent.selectOptions(screen.getByLabelText('Operation'), 'purchase');
  await userEvent.selectOptions(screen.getByLabelText('Currency'), 'USD');
  await userEvent.click(screen.getByText('Apply'));
  expect(getLedgerTransactions).toHaveBeenLastCalledWith({
    merchantId: 'mrc_1001',
    provider: 'mockpay',
    eventId: 'evt_1',
    providerTransactionId: 'txn_1',
    operation: 'purchase',
    currency: 'USD',
  });

  await userEvent.click(screen.getByText('Filters (6)'));
  await userEvent.click(screen.getByText('Clear'));
  expect(getLedgerTransactions).toHaveBeenLastCalledWith({});
  screen.getByText('Filters');
});

it('ignores the late answer to an earlier filter', async () => {
  let answer: (page: api.LedgerTransactionsPageResult) => void = () => {};
  const late = new Promise<api.LedgerTransactionsPageResult>((resolve) => (answer = resolve));
  getLedgerTransactions.mockReturnValueOnce(late);
  open();
  await filterByMerchant('mrc_1001');
  await screen.findByText('evt_1');
  // act waits until React has handled the answer.
  await act(async () => {
    answer({ items: [{ ...transaction, id: 'id-9', eventId: 'evt_9' }], nextCursor: null });
    await late;
  });
  expect(screen.queryByText('evt_9')).toBeNull();
  screen.getByText('evt_1');
});

it('adds the next page below the first', async () => {
  getLedgerTransactions.mockResolvedValueOnce({ items: [transaction], nextCursor: 'page2' });
  getLedgerTransactions.mockResolvedValueOnce({
    items: [{ ...transaction, id: 'id-2', eventId: 'evt_2' }],
    nextCursor: null,
  });
  open('/ledger-accounts/transactions?range=all&merchantId=mrc_1001');
  await userEvent.click(await screen.findByText('Load more'));
  await screen.findByText('evt_2');
  screen.getByText('evt_1');
  expect(getLedgerTransactions).toHaveBeenLastCalledWith({ merchantId: 'mrc_1001' }, 'page2');
});

it("filters a merchant's transactions by date and operation, but not its balances", async () => {
  open('/ledger-accounts/merchants/mrc_1001?operation=refund&range=yesterday');
  await screen.findByText('$75.00'); // no minus sign: the badge says credit
  screen.getByText('credit');
  screen.getByText(/We owe the merchant · 1 posting$/);
  await screen.findByText('evt_1');
  expect(screen.queryByRole('columnheader', { name: 'Merchant' })).toBeNull(); // all the same
  expect(getLedgerTransactions).toHaveBeenLastCalledWith({
    merchantId: 'mrc_1001',
    operation: 'refund',
    // Any two times; dateRange.spec.ts checks the values.
    createdFrom: expect.any(String) as string,
    createdTo: expect.any(String) as string,
  });
  expect(getMerchantBalances).toHaveBeenCalledExactlyOnceWith('mrc_1001');
});

it("still shows a merchant's transactions when the balances fail, and Refresh tries again", async () => {
  getMerchantBalances.mockRejectedValueOnce(new Error('down'));
  open('/ledger-accounts/merchants/mrc_1001');
  await screen.findByText(/Could not load the balances/);
  await screen.findByText('evt_1');
  await userEvent.click(screen.getByText('Refresh'));
  await screen.findByText('$75.00');
  expect(screen.queryByText(/Could not load the balances/)).toBeNull();
});

it('says when there are no transactions', async () => {
  getLedgerTransactions.mockResolvedValue({ items: [], nextCursor: null });
  open('/ledger-accounts/transactions?range=all&merchantId=mrc_x');
  await screen.findByText(/No transactions found/);
});

it('shows an error, and Refresh tries again', async () => {
  getLedgerTransactions.mockRejectedValueOnce(new Error('down'));
  open();
  await screen.findByRole('alert');
  expect(screen.queryByText(/No transactions found/)).toBeNull();
  await userEvent.click(screen.getByText('Refresh'));
  await screen.findByText('evt_1');
  expect(screen.queryByRole('alert')).toBeNull();
});

it('opens a transaction, checks that it balances, and goes back to the same filters', async () => {
  open('/ledger-accounts/transactions?range=all&merchantId=mrc_1001');
  await userEvent.click(await screen.findByText('evt_1'));
  await screen.findByText('✓ Balanced: debits and credits are both $150.00');
  screen.getByText('$100.10');
  expect(getLedgerTransaction).toHaveBeenCalledWith('id-1');

  await userEvent.click(screen.getByText(/← Back/));
  await screen.findByRole('heading', { name: 'Transactions' });
  screen.getByText('Filters (1)');
});

it('goes back to the list from a transaction opened by its URL', async () => {
  open('/ledger-accounts/transactions/id-1');
  await userEvent.click(await screen.findByText(/← Back/));
  await screen.findByRole('heading', { name: 'Transactions' });
});
