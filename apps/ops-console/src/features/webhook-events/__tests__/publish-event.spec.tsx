import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, AxiosHeaders } from 'axios';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import * as api from '../api';
import { PublishEventPage } from '../PublishEventPage';
import { WebhookEventPage } from '../WebhookEventPage';
import { WebhookEventsPage } from '../WebhookEventsPage';

// Replaces the API functions, so no request is sent.
vi.mock('../api');
const createWebhookEvent = vi.mocked(api.createWebhookEvent);

const stored: api.WebhookEventDetail = {
  id: 'id-1',
  provider: 'mockpay',
  eventId: 'evt_1',
  merchantId: 'mrc_1001',
  transactionId: 'txn_1',
  operation: 'refund',
  status: 'succeeded',
  amountMinor: 115,
  currency: 'USD',
  merchantOrderId: 'ORD-1',
  occurredAt: null,
  source: 'manual',
  receivedAt: '2026-12-10T15:57:49.581Z',
  metadata: null,
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.getWebhookEvents).mockResolvedValue({ items: [], nextCursor: null });
  vi.mocked(api.getWebhookEventStats).mockRejectedValue(new Error('not in this test'));
  vi.mocked(api.getWebhookEvent).mockResolvedValue(stored);
  createWebhookEvent.mockResolvedValue({ id: 'id-1', published: true });
});

function open(url = '/webhook-events/new') {
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="webhook-events" element={<WebhookEventsPage />} />
        <Route path="webhook-events/new" element={<PublishEventPage />} />
        <Route path="webhook-events/:id" element={<WebhookEventPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

async function fillAndSubmit(amount = '1.15') {
  await userEvent.type(screen.getByLabelText('Provider'), 'mockpay');
  await userEvent.type(screen.getByLabelText(/^Event ID/), ' evt_1 ');
  await userEvent.type(screen.getByLabelText('Merchant ID'), 'mrc_1001');
  await userEvent.type(screen.getByLabelText('Merchant order ID'), 'ORD-1');
  await userEvent.type(screen.getByLabelText('Transaction ID'), 'txn_1');
  await userEvent.type(screen.getByLabelText('Amount (USD)'), amount);
  await userEvent.selectOptions(screen.getByLabelText('Operation'), 'refund');
  await userEvent.selectOptions(screen.getByLabelText('Status'), 'succeeded');
  await userEvent.click(screen.getByText('Publish event'));
}

const confirm = () => userEvent.click(screen.getByRole('button', { name: 'Publish' }));

it('publishes after the confirmation, opens the event, and goes back to the same filters', async () => {
  open('/webhook-events?status=failed');
  await userEvent.click(screen.getByText('Publish Event'));
  await fillAndSubmit();
  screen.getByText(/A succeeded refund of \$1\.15 for mrc_1001/);
  await userEvent.click(screen.getByText('Cancel'));
  expect(createWebhookEvent).not.toHaveBeenCalled();

  await userEvent.click(screen.getByText('Publish event')); // the fields are still filled in
  await confirm();
  await screen.findByText('Stored and published to the ledger.');
  expect(createWebhookEvent).toHaveBeenCalledExactlyOnceWith({
    provider: 'mockpay',
    eventId: 'evt_1',
    merchantId: 'mrc_1001',
    merchantOrderId: 'ORD-1',
    transactionId: 'txn_1',
    operation: 'refund',
    status: 'succeeded',
    amountMinor: 115,
    currency: 'USD',
    occurredAt: undefined,
  });
  await userEvent.click(screen.getByText(/Back to webhook events/));
  screen.getByText('Filters (1)');
});

it('says when the event was stored but not published', async () => {
  createWebhookEvent.mockResolvedValue({ id: 'id-1', published: false });
  open();
  await fillAndSubmit();
  await confirm();
  await screen.findByText(/not published: this event moves no money/);
});

it('asks for nothing to confirm while a field is missing or wrong', async () => {
  open();
  await userEvent.click(screen.getByText('Publish event'));
  expect(screen.queryByRole('dialog')).toBeNull();
  await fillAndSubmit('1.234');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(createWebhookEvent).not.toHaveBeenCalled();
});

it('links to the stored event when it already exists, and keeps the form', async () => {
  const message = 'An event with this provider and eventId is already stored';
  const config = { headers: new AxiosHeaders() };
  createWebhookEvent.mockRejectedValue(
    new AxiosError('Conflict', undefined, undefined, undefined, {
      status: 409,
      statusText: 'Conflict',
      data: { message, id: 'id-1' },
      headers: {},
      config,
    }),
  );
  open();
  await fillAndSubmit();
  await confirm();
  await screen.findByText(message);
  expect(screen.getByLabelText<HTMLInputElement>('Merchant ID').value).toBe('mrc_1001');
  await userEvent.click(screen.getByText('Open the stored event'));
  await screen.findByText('$1.15');
});
