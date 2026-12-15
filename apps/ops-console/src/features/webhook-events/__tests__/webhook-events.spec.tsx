import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import * as api from '../api';
import { WebhookEventPage } from '../WebhookEventPage';
import { WebhookEventsPage } from '../WebhookEventsPage';

// Replaces the API functions, so no request is sent.
vi.mock('../api');
const getWebhookEvents = vi.mocked(api.getWebhookEvents);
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
  getWebhookEvent.mockResolvedValue(event);
  replayWebhookEvent.mockResolvedValue();
});

/** Opens the list, with the same two routes as App.tsx. */
function openList() {
  render(
    <MemoryRouter initialEntries={['/webhook-events']}>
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
  openList();
  await userEvent.click(await screen.findByText('Load more'));
  await screen.findByText('evt_2');
  screen.getByText('evt_1');
  expect(getWebhookEvents).toHaveBeenLastCalledWith({}, 'page2');
});

it('sends the filters on Apply, with the last day included', async () => {
  openList();
  await screen.findByText('evt_1');
  await userEvent.type(screen.getByLabelText('Merchant ID'), ' mrc_7 ');
  await userEvent.selectOptions(screen.getByLabelText('Status'), 'failed');
  await userEvent.type(screen.getByLabelText('Received to'), '2026-12-31');
  expect(getWebhookEvents).toHaveBeenCalledTimes(1); // typing sends nothing
  await userEvent.click(screen.getByText('Apply'));
  expect(getWebhookEvents).toHaveBeenLastCalledWith(
    expect.objectContaining({
      merchantId: 'mrc_7',
      status: 'failed',
      provider: undefined,
      receivedTo: new Date(2027, 0, 1).toISOString(),
    }),
  );
});

it('shows an error, and Refresh tries again', async () => {
  getWebhookEvents.mockRejectedValueOnce(new Error('down'));
  openList();
  await screen.findByRole('alert');
  await userEvent.click(screen.getByText('Refresh'));
  await screen.findByText('evt_1');
  expect(screen.queryByRole('alert')).toBeNull();
});

it('opens the page of an event, and goes back to the list', async () => {
  openList();
  await userEvent.click(await screen.findByText('evt_1'));
  await screen.findByText(/"card_brand": "visa"/);
  expect(getWebhookEvent).toHaveBeenCalledWith('id-1');
  await userEvent.click(screen.getByText(/Back to webhook events/));
  await screen.findByRole('heading', { name: 'Webhook events' });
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
