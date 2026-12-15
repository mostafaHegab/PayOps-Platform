import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import { describeBalance, describePosting } from '../accounts';
import * as api from '../api';
import { LedgerAccountsPage } from '../LedgerAccountsPage';
import { LedgerTransactionPage } from '../LedgerTransactionPage';

// Replaces the API functions, so no request is sent.
vi.mock('../api');
const getMerchantBalances = vi.mocked(api.getMerchantBalances);
const getLedgerTransactions = vi.mocked(api.getLedgerTransactions);
const getLedgerTransaction = vi.mocked(api.getLedgerTransaction);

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
});

/** Opens a URL, with the same two routes as App.tsx. */
function open(url = '/ledger-accounts') {
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="ledger-accounts" element={<LedgerAccountsPage />} />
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

it('opens on all transactions, without balances', async () => {
  open();
  await screen.findByText('evt_1');
  screen.getByText(/Filter by a merchant ID/);
  screen.getByRole('columnheader', { name: 'Merchant' });
  expect(getLedgerTransactions).toHaveBeenCalledExactlyOnceWith({});
  expect(getMerchantBalances).not.toHaveBeenCalled();
});

/** Filters by a merchant, as a user does. */
async function filterByMerchant(id: string) {
  await userEvent.click(screen.getByText(/^Filters/));
  await userEvent.type(screen.getByLabelText('Merchant ID'), `${id}{Enter}`);
}

it('filters by merchant, and Clear shows everyone again', async () => {
  open();
  await filterByMerchant(' mrc_1001 ');
  await screen.findByText('$75.00'); // no minus sign: the badge says credit
  screen.getByText('credit');
  expect(screen.queryByRole('columnheader', { name: 'Merchant' })).toBeNull(); // all the same
  screen.getByText(/We owe the merchant · 1 posting$/);
  expect(getMerchantBalances).toHaveBeenCalledWith('mrc_1001');
  expect(getLedgerTransactions).toHaveBeenLastCalledWith({ merchantId: 'mrc_1001' });

  await userEvent.click(screen.getByText('Filters (1)'));
  await userEvent.click(screen.getByText('Clear'));
  await screen.findByText(/all merchants/);
  expect(screen.queryByText('$75.00')).toBeNull();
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

it("adds the merchant's next page below the first", async () => {
  getLedgerTransactions.mockResolvedValueOnce({ items: [transaction], nextCursor: 'page2' });
  getLedgerTransactions.mockResolvedValueOnce({
    items: [{ ...transaction, id: 'id-2', eventId: 'evt_2' }],
    nextCursor: null,
  });
  open('/ledger-accounts?merchantId=mrc_1001');
  await userEvent.click(await screen.findByText('Load more'));
  await screen.findByText('evt_2');
  screen.getByText('evt_1');
  expect(getLedgerTransactions).toHaveBeenLastCalledWith({ merchantId: 'mrc_1001' }, 'page2');
});

it('filters the transactions by date and operation, but not the balances', async () => {
  open('/ledger-accounts?merchantId=mrc_1001&operation=refund&range=yesterday');
  await screen.findByText('Current balances');
  expect(getLedgerTransactions).toHaveBeenLastCalledWith({
    merchantId: 'mrc_1001',
    operation: 'refund',
    // Any two times; dateRange.spec.ts checks the values.
    createdFrom: expect.any(String) as string,
    createdTo: expect.any(String) as string,
  });
  expect(getMerchantBalances).toHaveBeenCalledExactlyOnceWith('mrc_1001');
});

it('says when there are no transactions', async () => {
  getMerchantBalances.mockResolvedValue([]);
  getLedgerTransactions.mockResolvedValue({ items: [], nextCursor: null });
  open('/ledger-accounts?merchantId=mrc_x');
  await screen.findByText(/No transactions found/);
});

it('shows an error, and Refresh tries again', async () => {
  getMerchantBalances.mockRejectedValueOnce(new Error('down'));
  open('/ledger-accounts?merchantId=mrc_1001');
  await screen.findByRole('alert');
  expect(screen.queryByText(/No transactions found/)).toBeNull();
  await userEvent.click(screen.getByText('Refresh'));
  await screen.findByText('$75.00');
  expect(screen.queryByRole('alert')).toBeNull();
});

it('opens a transaction, checks that it balances, and goes back to the same filters', async () => {
  open('/ledger-accounts?merchantId=mrc_1001');
  await userEvent.click(await screen.findByText('evt_1'));
  await screen.findByText('✓ Balanced: debits and credits are both $150.00');
  screen.getByText('$100.10');
  expect(getLedgerTransaction).toHaveBeenCalledWith('id-1');

  await userEvent.click(screen.getByText(/← Back/));
  await screen.findByText('$75.00');
  screen.getByText('Filters (1)');
});
