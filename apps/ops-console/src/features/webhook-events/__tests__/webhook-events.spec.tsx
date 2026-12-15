import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import * as api from '../api';
import { WebhookEventPage } from '../WebhookEventPage';
import { WebhookEventsPage } from '../WebhookEventsPage';

// Replaces the API functions, so no request is sent.
vi.mock('../api');
const getWebhookEvents = vi.mocked(api.getWebhookEvents);
const getWebhookEventStats = vi.mocked(api.getWebhookEventStats);
const getWebhookEvent = vi.mocked(api.getWebhookEvent);
const replayWebhookEvent = vi.mocked(api.replayWebhookEvent);

const event: api.WebhookEventDetail = {
  id: 'id-1',
  provider: 'mockpay',
  eventId: 'evt_1',
  merchantId: 'mrc_1001',
  transactionId: 'txn_1',
  operation: 'purchase',
  status: 'succeeded',
  amountMinor: 15000,
  currency: 'USD',
  merchantOrderId: 'ORD-1',
  occurredAt: null,
  source: 'provider',
  receivedAt: '2026-12-10T15:57:49.581Z',
  metadata: { card_brand: 'visa' },
};

beforeEach(() => {
  vi.resetAllMocks();
  getWebhookEvents.mockResolvedValue({ items: [event], nextCursor: null });
  getWebhookEventStats.mockResolvedValue({ total: 1200, succeeded: 1101, failed: 99, pending: 0 });
  getWebhookEvent.mockResolvedValue(event);
  replayWebhookEvent.mockResolvedValue();
});

/** Stands in for the browser's back button. */
function BrowserBack() {
  const navigate = useNavigate();
  return <button onClick={() => void navigate(-1)}>browser back</button>;
}

/** Opens the list, with the same two routes as App.tsx. */
function openList(query = '') {
  render(
    <MemoryRouter initialEntries={[`/webhook-events${query}`]}>
      <BrowserBack />
      <Routes>
        <Route path="webhook-events" element={<WebhookEventsPage />} />
        <Route path="webhook-events/:id" element={<WebhookEventPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

it('shows a loading circle, then the events', async () => {
  openList();
  screen.getByRole('status', { name: 'Loading' });
  await screen.findByText('evt_1');
  expect(screen.queryByRole('status')).toBeNull();
  screen.getByText('$150.00');
  expect(screen.queryByText('Load more')).toBeNull();
});

it('adds the next page below the first', async () => {
  getWebhookEvents.mockResolvedValueOnce({ items: [event], nextCursor: 'page2' });
  getWebhookEvents.mockResolvedValueOnce({
    items: [{ ...event, id: 'id-2', eventId: 'evt_2' }],
    nextCursor: null,
  });
  openList('?range=all');
  await userEvent.click(await screen.findByText('Load more'));
  await screen.findByText('evt_2');
  screen.getByText('evt_1');
  expect(getWebhookEvents).toHaveBeenLastCalledWith({}, 'page2');
});

it('shows the last 7 days by default, and the statistics of the same events', async () => {
  openList();
  await screen.findByText('1,200');
  screen.getByText('91.8% of events'); // 1101 of 1200, not rounded up to 92%
  const weekStart = new Date();
  weekStart.setDate(weekStart.getDate() - 6);
  weekStart.setHours(0, 0, 0, 0);
  const filters = { receivedFrom: weekStart.toISOString() };
  expect(getWebhookEvents).toHaveBeenCalledExactlyOnceWith(filters);
  expect(getWebhookEventStats).toHaveBeenCalledExactlyOnceWith(filters);
});

it('applies a ready-made range at once', async () => {
  openList();
  await userEvent.selectOptions(screen.getByLabelText('Date range'), 'All time');
  await screen.findByText('evt_1');
  expect(getWebhookEvents).toHaveBeenLastCalledWith({});
  expect(getWebhookEventStats).toHaveBeenLastCalledWith({});
});

it('applies a custom range on Apply dates, with the last day included', async () => {
  openList('?status=failed');
  await userEvent.selectOptions(screen.getByLabelText('Date range'), 'Custom range…');
  await userEvent.type(screen.getByLabelText('From'), '2026-12-01');
  await userEvent.type(screen.getByLabelText('To'), '2026-12-31');
  expect(getWebhookEvents).toHaveBeenCalledTimes(1); // choosing dates sends nothing
  await userEvent.click(screen.getByText('Apply dates'));
  expect(getWebhookEvents).toHaveBeenLastCalledWith({
    status: 'failed', // the other filters stay
    receivedFrom: new Date(2026, 11, 1).toISOString(),
    receivedTo: new Date(2027, 0, 1).toISOString(),
  });
});

it('follows browser back, also with unapplied custom dates open', async () => {
  openList('?range=all');
  const picker = screen.getByLabelText<HTMLSelectElement>('Date range');
  await userEvent.selectOptions(picker, 'Today');
  await userEvent.selectOptions(picker, 'Custom range…');
  await userEvent.click(screen.getByText('browser back'));
  expect(picker.value).toBe('all');
  expect(screen.queryByText('Apply dates')).toBeNull();
});

it('sends the menu filters on Apply, and Clear removes them but keeps the dates', async () => {
  openList('?range=all');
  await userEvent.click(screen.getByText('Filters'));
  await userEvent.type(screen.getByLabelText('Merchant ID'), ' mrc_7 ');
  await userEvent.selectOptions(screen.getByLabelText('Status'), 'failed');
  expect(getWebhookEvents).toHaveBeenCalledTimes(1); // typing sends nothing
  await userEvent.click(screen.getByText('Apply'));
  expect(getWebhookEvents).toHaveBeenLastCalledWith({ merchantId: 'mrc_7', status: 'failed' });
  expect(screen.queryByLabelText('Merchant ID')).toBeNull(); // the panel closed

  await userEvent.click(screen.getByText('Filters (2)'));
  expect(screen.getByLabelText<HTMLInputElement>('Merchant ID').value).toBe('mrc_7');
  await userEvent.click(screen.getByText('Clear'));
  expect(getWebhookEvents).toHaveBeenLastCalledWith({});
  screen.getByText('Filters');
});

it('closes the filter panel with Escape, sending nothing', async () => {
  openList();
  await userEvent.click(screen.getByText('Filters'));
  await userEvent.type(screen.getByLabelText('Provider'), 'x{Escape}');
  expect(screen.queryByLabelText('Provider')).toBeNull();
  expect(getWebhookEvents).toHaveBeenCalledTimes(1);
});

it('still shows the list when the statistics fail', async () => {
  getWebhookEventStats.mockRejectedValue(new Error('down'));
  openList();
  await screen.findByText(/Could not load the statistics/);
  await screen.findByText('evt_1');
});

it('shows an error, and Refresh tries again', async () => {
  getWebhookEvents.mockRejectedValueOnce(new Error('down'));
  openList();
  await screen.findByRole('alert');
  await userEvent.click(screen.getByText('Refresh'));
  await screen.findByText('evt_1');
  expect(screen.queryByRole('alert')).toBeNull();
});

it('opens the page of an event, and goes back to the same filters', async () => {
  openList('?range=all&status=succeeded');
  await userEvent.click(await screen.findByText('evt_1'));
  await screen.findByText(/"card_brand": "visa"/);
  expect(getWebhookEvent).toHaveBeenCalledWith('id-1');
  await userEvent.click(screen.getByText(/Back to webhook events/));
  await screen.findByText('Filters (1)');
  expect(getWebhookEvents).toHaveBeenLastCalledWith({ status: 'succeeded' });
});

it('replays an event only after the confirmation', async () => {
  openList();
  await userEvent.click(await screen.findByText('evt_1'));
  await userEvent.click(await screen.findByText('Replay event'));
  await userEvent.click(screen.getByText('Cancel'));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(replayWebhookEvent).not.toHaveBeenCalled();

  await userEvent.click(screen.getByText('Replay event'));
  await userEvent.click(screen.getByRole('button', { name: 'Replay' }));
  await screen.findByText(/Published again/);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(replayWebhookEvent).toHaveBeenCalledExactlyOnceWith('id-1');
  await userEvent.click(screen.getByRole('button', { name: 'Close message' }));
  expect(screen.queryByText(/Published again/)).toBeNull();
});

it('shows why a replay failed in a message that can be closed', async () => {
  replayWebhookEvent.mockRejectedValue(new Error('down'));
  openList();
  await userEvent.click(await screen.findByText('evt_1'));
  await userEvent.click(await screen.findByText('Replay event'));
  await userEvent.click(screen.getByRole('button', { name: 'Replay' }));
  await screen.findByRole('alert');
  await userEvent.click(screen.getByRole('button', { name: 'Close message' }));
  expect(screen.queryByRole('alert')).toBeNull();
  screen.getByText('$150.00'); // the event is still there
});
