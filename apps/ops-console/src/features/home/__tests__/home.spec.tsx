import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import * as deadLettersApi from '../../dead-letters/api';
import * as ledgerApi from '../../ledger-accounts/api';
import * as webhookApi from '../../webhook-events/api';
import { HomePage } from '../HomePage';

// Replaces the API functions, so no request is sent.
vi.mock('../../dead-letters/api');
vi.mock('../../ledger-accounts/api');
vi.mock('../../webhook-events/api');
const getDeadLetterStats = vi.mocked(deadLettersApi.getDeadLetterStats);
const getLedgerAccountStats = vi.mocked(ledgerApi.getLedgerAccountStats);
const getLedgerTransactionStats = vi.mocked(ledgerApi.getLedgerTransactionStats);
const getWebhookEventStats = vi.mocked(webhookApi.getWebhookEventStats);

beforeEach(() => {
  vi.resetAllMocks();
  getWebhookEventStats.mockResolvedValue({
    total: 1250,
    succeeded: 900,
    failed: 100,
    pending: 250,
  });
  getLedgerTransactionStats.mockResolvedValue({
    transactions: 45,
    totals: [
      { operation: 'purchase', currency: 'EUR', transactions: 10, amountMinor: 700 },
      { operation: 'capture', currency: 'USD', transactions: 30, amountMinor: 9900 },
      { operation: 'refund', currency: 'USD', transactions: 5, amountMinor: 2500 },
    ],
  });
  getLedgerAccountStats.mockResolvedValue({ accounts: 272, merchants: 129, totals: [] });
  getDeadLetterStats.mockResolvedValue({ total: 33, pending: 20, requeued: 13 });
});

function open(query = '') {
  render(
    <MemoryRouter initialEntries={[`/${query}`]}>
      <HomePage />
    </MemoryRouter>,
  );
}

const cardOf = (label: string) =>
  screen.getByText(label, { selector: 'dt' }).parentElement?.textContent;

it('shows the rates and the statistics of both services', async () => {
  open();
  await screen.findByText('1,250');
  await screen.findByText('129');
  await screen.findByText('33');
  expect(cardOf('Success rate')).toBe('Success rate90%900 of 1,000 finished events'); // not the pending ones
  expect(cardOf('Refund rate')).toBe('Refund rate12.5%5 of 40 payments'); // both currencies
  expect(cardOf('Chargeback rate')).toBe('Chargeback rate0%0 of 40 payments');
});

it('applies the dates to events and transactions, not to balances and dead letters', async () => {
  open();
  await userEvent.selectOptions(screen.getByLabelText('Date range'), 'Today');
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const from = today.toISOString();
  expect(getWebhookEventStats).toHaveBeenLastCalledWith({ receivedFrom: from });
  expect(getLedgerTransactionStats).toHaveBeenLastCalledWith({ createdFrom: from });
  expect(getLedgerAccountStats).toHaveBeenLastCalledWith({});
  expect(getDeadLetterStats).toHaveBeenLastCalledWith({});
});

it('links to each page, with the same dates', () => {
  open('?range=custom&from=2026-12-01&to=2026-12-05');
  const hrefOf = (name: string) => screen.getByRole('link', { name }).getAttribute('href');
  const dates = '?range=custom&from=2026-12-01&to=2026-12-05';
  expect(hrefOf('View Webhook Events')).toBe(`/webhook-events${dates}`);
  expect(hrefOf('View Transactions')).toBe(`/ledger-accounts/transactions${dates}`);
  expect(hrefOf('View Merchants')).toBe('/ledger-accounts/merchants');
  expect(hrefOf('View Dead Letter')).toBe('/ledger-accounts/dead-letter');
});

it("still shows one service's numbers when the other is down", async () => {
  getLedgerTransactionStats.mockRejectedValue(new Error('down'));
  getLedgerAccountStats.mockRejectedValue(new Error('down'));
  getDeadLetterStats.mockRejectedValue(new Error('down'));
  open();
  await screen.findByText('1,250');
  expect(await screen.findAllByText(/Could not load the statistics/)).toHaveLength(3);
  expect(cardOf('Success rate')).toContain('90%');
  expect(cardOf('Refund rate')).toBe('Refund rate–Could not load');
});

it('shows a dash, not 0%, when there is nothing to compare', async () => {
  getWebhookEventStats.mockResolvedValue({ total: 2, succeeded: 0, failed: 0, pending: 2 });
  getLedgerTransactionStats.mockResolvedValue({ transactions: 0, totals: [] });
  open();
  await screen.findByText('No finished events');
  expect(cardOf('Success rate')).toBe('Success rate–No finished events');
  expect(cardOf('Refund rate')).toBe('Refund rate–No payments');
});
