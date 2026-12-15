import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import * as api from '../api';
import { LedgerTransactionPage } from '../LedgerTransactionPage';
import { MerchantPage } from '../MerchantPage';
import { MerchantsPage } from '../MerchantsPage';

// Replaces the API functions, so no request is sent.
vi.mock('../api');
const getLedgerMerchants = vi.mocked(api.getLedgerMerchants);

const getLedgerAccountStats = vi.mocked(api.getLedgerAccountStats);

const merchant: api.LedgerMerchant = {
  merchantId: 'mrc_1001',
  createdAt: '2026-12-10T15:57:49.581Z',
  accounts: [
    balance('merchant_payable', 'EUR', -700),
    balance('provider_clearing', 'EUR', 700),
    balance('merchant_payable', 'USD', -7500),
    balance('provider_clearing', 'USD', 7500),
  ],
};

function balance(type: api.AccountType, currency: string, balanceMinor: number) {
  return { accountId: `${type} ${currency}`, type, currency, balanceMinor, postingCount: 1 };
}

beforeEach(() => {
  vi.resetAllMocks();
  getLedgerMerchants.mockResolvedValue({ items: [merchant], nextCursor: null });
  getLedgerAccountStats.mockResolvedValue({
    accounts: 1240,
    merchants: 618,
    totals: [
      { type: 'merchant_payable', currency: 'EUR', balanceMinor: -700 },
      { type: 'merchant_payable', currency: 'USD', balanceMinor: 990 },
    ],
  });
});

function open(query = '') {
  render(
    <MemoryRouter initialEntries={[`/ledger-accounts/merchants${query}`]}>
      <Routes>
        <Route path="ledger-accounts/merchants" element={<MerchantsPage />} />
        <Route path="ledger-accounts/merchants/:merchantId" element={<MerchantPage />} />
        <Route path="ledger-accounts/transactions/:id" element={<LedgerTransactionPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

it('shows one row per merchant, with a line per currency in each balance', async () => {
  open();
  const cells = within(await screen.findByRole('row', { name: /mrc_1001/ })).getAllByRole('cell');
  expect(cells.map((cell) => cell.textContent).slice(0, 3)).toEqual([
    'mrc_1001',
    '€7.00debit$75.00debit',
    '€7.00credit$75.00credit',
  ]);
  expect(getLedgerMerchants).toHaveBeenCalledExactlyOnceWith({});
});

it('shows a dash for an account type that the filters leave out', async () => {
  const accounts = [balance('merchant_payable', 'USD', -7500)];
  getLedgerMerchants.mockResolvedValue({ items: [{ ...merchant, accounts }], nextCursor: null });
  open('?type=merchant_payable');
  const row = within(await screen.findByRole('row', { name: /mrc_1001/ }));
  expect(row.getAllByRole('cell')[1].textContent).toBe('–');
});

it('filters by merchant, type and currency, and Clear removes them', async () => {
  open();
  await userEvent.click(screen.getByText('Filters'));
  await userEvent.type(screen.getByLabelText('Merchant ID'), 'mrc_1001');
  await userEvent.selectOptions(screen.getByLabelText('Type'), 'Merchant payable');
  await userEvent.selectOptions(screen.getByLabelText('Currency'), 'EGP');
  await userEvent.click(screen.getByText('Apply'));
  expect(getLedgerMerchants).toHaveBeenLastCalledWith({
    merchantId: 'mrc_1001',
    type: 'merchant_payable',
    currency: 'EGP',
  });

  await userEvent.click(screen.getByText('Filters (3)'));
  await userEvent.click(screen.getByText('Clear'));
  expect(getLedgerMerchants).toHaveBeenLastCalledWith({});
});

it('shows the statistics of the same accounts, one total per currency', async () => {
  open('?type=merchant_payable');
  await screen.findByText('1,240');
  screen.getByText('618');
  const cardOf = (label: string) => screen.getByText(label, { selector: 'dt' }).parentElement;
  expect(cardOf('Merchant payable')?.textContent).toContain('€7.00credit$9.90debit');
  expect(cardOf('Provider clearing')?.textContent).toContain('–'); // no accounts match
  expect(getLedgerAccountStats).toHaveBeenCalledExactlyOnceWith({ type: 'merchant_payable' });
});

it('still shows the list when the statistics fail', async () => {
  getLedgerAccountStats.mockRejectedValue(new Error('down'));
  open();
  await screen.findByText(/Could not load the statistics/);
  await screen.findByText('mrc_1001');
});

it('applies a ready-made date range and keeps the filters', async () => {
  open('?currency=USD');
  await userEvent.selectOptions(screen.getByLabelText('Date range'), 'Today');
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  expect(getLedgerMerchants).toHaveBeenLastCalledWith({
    currency: 'USD',
    createdFrom: today.toISOString(),
  });
});

it('adds the next page below the first', async () => {
  getLedgerMerchants.mockResolvedValueOnce({ items: [merchant], nextCursor: 'page2' });
  getLedgerMerchants.mockResolvedValueOnce({
    items: [{ ...merchant, merchantId: 'mrc_2' }],
    nextCursor: null,
  });
  open();
  await userEvent.click(await screen.findByText('Load more'));
  await screen.findByText('mrc_2');
  screen.getByText('mrc_1001');
  expect(getLedgerMerchants).toHaveBeenLastCalledWith({}, 'page2');
});

it('shows an error, and an empty result after Refresh', async () => {
  getLedgerMerchants.mockRejectedValueOnce(new Error('down'));
  open();
  await screen.findByRole('alert');
  expect(screen.queryByText(/No merchants found/)).toBeNull();
  getLedgerMerchants.mockResolvedValue({ items: [], nextCursor: null });
  await userEvent.click(screen.getByText('Refresh'));
  await screen.findByText(/No merchants found/);
  expect(screen.queryByRole('alert')).toBeNull();
});

it("opens a merchant's page, and every back link returns to the same filters", async () => {
  const transaction: api.LedgerTransactionDetail = {
    id: 't1',
    merchantId: 'mrc/1 001',
    provider: 'mockpay',
    eventId: 'evt_1',
    providerTransactionId: 'txn_1',
    operation: 'refund',
    amountMinor: 2500,
    currency: 'USD',
    occurredAt: null,
    createdAt: '2026-12-10T15:57:49.581Z',
    postings: [],
  };
  // Characters that mean something in a URL.
  getLedgerMerchants.mockResolvedValue({
    items: [{ ...merchant, merchantId: 'mrc/1 001' }],
    nextCursor: null,
  });
  vi.mocked(api.getMerchantBalances).mockResolvedValue(merchant.accounts);
  vi.mocked(api.getLedgerTransactions).mockResolvedValue({
    items: [transaction],
    nextCursor: null,
  });
  vi.mocked(api.getLedgerTransaction).mockResolvedValue(transaction);

  open('?currency=USD');
  await userEvent.click(await screen.findByText('mrc/1 001'));
  await screen.findByText('Current balances');
  expect(api.getMerchantBalances).toHaveBeenCalledWith('mrc/1 001');

  await userEvent.click(screen.getByText('Filters'));
  await userEvent.selectOptions(screen.getByLabelText('Operation'), 'refund');
  await userEvent.selectOptions(screen.getByLabelText('Currency'), 'EUR');
  await userEvent.click(screen.getByText('Apply'));
  expect(api.getLedgerTransactions).toHaveBeenLastCalledWith({
    merchantId: 'mrc/1 001',
    operation: 'refund',
    currency: 'EUR',
  });

  await userEvent.click(await screen.findByText('evt_1'));
  await userEvent.click(await screen.findByText('← Back'));
  await screen.findByRole('heading', { name: 'mrc/1 001' });
  screen.getByText('Filters (2)'); // the operation and the currency

  await userEvent.click(screen.getByText('← Back to merchants'));
  await screen.findByRole('heading', { name: 'Merchants' });
  expect(getLedgerMerchants).toHaveBeenLastCalledWith({ currency: 'USD' });
});
