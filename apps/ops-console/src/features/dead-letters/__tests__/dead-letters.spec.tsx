import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import * as api from '../api';
import { DeadLetterPage } from '../DeadLetterPage';
import { DeadLettersPage } from '../DeadLettersPage';

// Replaces the API functions, so no request is sent.
vi.mock('../api');
const getDeadLetters = vi.mocked(api.getDeadLetters);
const getDeadLetterStats = vi.mocked(api.getDeadLetterStats);
const getDeadLetter = vi.mocked(api.getDeadLetter);
const requeueDeadLetter = vi.mocked(api.requeueDeadLetter);
const deleteDeadLetter = vi.mocked(api.deleteDeadLetter);
const classifyDeadLetter = vi.mocked(api.classifyDeadLetter);

const letter: api.DeadLetterDetail = {
  id: 'id-1',
  sourceQueue: 'ledger-worker.webhook-events',
  messageId: 'mockpay:evt_1',
  reason: 'not-retryable',
  lastError: 'InvalidMessageError: invalid fields: currency',
  attempts: 1,
  status: 'pending',
  deadLetteredAt: '2026-12-10T15:57:49.581Z',
  requeuedAt: null,
  headers: { 'x-retry-attempt': 1 },
  body: '{"eventId":"evt_1"}',
};

beforeEach(() => {
  vi.resetAllMocks();
  getDeadLetters.mockResolvedValue({ items: [letter], nextCursor: null });
  getDeadLetterStats.mockResolvedValue({ total: 1234, pending: 34, requeued: 1200 });
  getDeadLetter.mockResolvedValue(letter);
  requeueDeadLetter.mockResolvedValue();
  deleteDeadLetter.mockResolvedValue();
});

/** Opens a URL, with the same two routes as App.tsx. */
function open(path = '') {
  render(
    <MemoryRouter initialEntries={[`/ledger-accounts/dead-letter${path}`]}>
      <Routes>
        <Route path="ledger-accounts/dead-letter" element={<DeadLettersPage />} />
        <Route path="ledger-accounts/dead-letter/:id" element={<DeadLetterPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

/** Opens the message's page, and confirms the requeue. */
async function requeue() {
  open('/id-1');
  await userEvent.click(await screen.findByText('Requeue message'));
  await userEvent.click(screen.getByRole('button', { name: 'Requeue' }));
}

it('opens on every dead letter, with the statistics', async () => {
  open();
  await screen.findByText('mockpay:evt_1');
  await screen.findByText('1,234');
  expect(getDeadLetters).toHaveBeenCalledExactlyOnceWith({});
  expect(getDeadLetterStats).toHaveBeenCalledExactlyOnceWith({});
});

it('sends the filters and the dates to the list and the statistics', async () => {
  open('?range=today');
  await userEvent.click(screen.getByText('Filters'));
  await userEvent.type(screen.getByLabelText('Message ID'), 'mockpay:evt_1');
  await userEvent.selectOptions(screen.getByLabelText('Status'), 'pending');
  await userEvent.click(screen.getByText('Apply'));
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const filters = {
    messageId: 'mockpay:evt_1',
    status: 'pending',
    deadLetteredFrom: today.toISOString(),
  };
  expect(getDeadLetters).toHaveBeenLastCalledWith(filters);
  expect(getDeadLetterStats).toHaveBeenLastCalledWith(filters);
});

it('adds the next page below the first', async () => {
  getDeadLetters.mockResolvedValueOnce({ items: [letter], nextCursor: 'page2' });
  getDeadLetters.mockResolvedValueOnce({
    items: [{ ...letter, id: 'id-2', messageId: null }],
    nextCursor: null,
  });
  open();
  await userEvent.click(await screen.findByText('Load more'));
  await screen.findByText('No message ID');
  screen.getByText('mockpay:evt_1');
  expect(getDeadLetters).toHaveBeenLastCalledWith({}, 'page2');
});

it('shows an error, and an empty result after Refresh', async () => {
  getDeadLetters.mockRejectedValueOnce(new Error('down'));
  open();
  await screen.findByRole('alert');
  expect(screen.queryByText(/No dead letters found/)).toBeNull();
  getDeadLetters.mockResolvedValue({ items: [], nextCursor: null });
  await userEvent.click(screen.getByText('Refresh'));
  await screen.findByText(/No dead letters found/);
  expect(screen.queryByRole('alert')).toBeNull();
});

it('still shows the list when the statistics fail', async () => {
  getDeadLetterStats.mockRejectedValue(new Error('down'));
  open();
  await screen.findByText(/Could not load the statistics/);
  await screen.findByText('mockpay:evt_1');
});

it('opens a message, and goes back to the same filters', async () => {
  open('?status=pending');
  await userEvent.click(await screen.findByText('mockpay:evt_1'));
  await screen.findByText('InvalidMessageError: invalid fields: currency');
  screen.getByText(/"x-retry-attempt": 1/);
  expect(getDeadLetter).toHaveBeenCalledWith('id-1');
  await userEvent.click(screen.getByText('← Back to dead letters'));
  await screen.findByText('Filters (1)');
});

it.each([
  ['adds line breaks to JSON', '{"a":100}', '{\n  "a": 100\n}'],
  ['leaves JSON that JavaScript would change', '{"a":100.0}', '{"a":100.0}'],
  ['leaves text that is not JSON', '{not json', '{not json'],
])('%s in the body', async (_name, body, shown) => {
  getDeadLetter.mockResolvedValue({ ...letter, body });
  open('/id-1');
  const heading = await screen.findByRole('heading', { name: 'Body' });
  expect(heading.parentElement?.querySelector('pre')?.textContent).toBe(shown);
});

it('requeues only after the confirmation, and then no longer offers it', async () => {
  open('/id-1');
  await userEvent.click(await screen.findByText('Requeue message'));
  await userEvent.click(screen.getByText('Cancel'));
  expect(requeueDeadLetter).not.toHaveBeenCalled();

  await userEvent.click(screen.getByText('Requeue message'));
  await userEvent.click(screen.getByRole('button', { name: 'Requeue' }));
  await screen.findByText(/Sent back to the queue/);
  expect(requeueDeadLetter).toHaveBeenCalledExactlyOnceWith('id-1');
  expect(screen.queryByText('Requeue message')).toBeNull();
  screen.getByText('requeued');
});

it('shows why a requeue failed, and still offers it', async () => {
  requeueDeadLetter.mockRejectedValue(new Error('down'));
  await requeue();
  await screen.findByRole('alert');
  screen.getByText('pending');
  screen.getByText('Requeue message');
});

it('deletes only after the confirmation, and goes back to the same filters', async () => {
  open('?status=pending');
  await userEvent.click(await screen.findByText('mockpay:evt_1'));
  await userEvent.click(await screen.findByText('Delete message'));
  screen.getByText(/the ledger may be missing its transaction/);
  await userEvent.click(screen.getByText('Cancel'));
  expect(deleteDeadLetter).not.toHaveBeenCalled();

  getDeadLetters.mockResolvedValue({ items: [], nextCursor: null });
  await userEvent.click(screen.getByText('Delete message'));
  await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
  await screen.findByText(/No dead letters found/);
  expect(deleteDeadLetter).toHaveBeenCalledExactlyOnceWith('id-1');
  expect(getDeadLetters).toHaveBeenLastCalledWith({ status: 'pending' });
});

it('stays on the message when the delete fails', async () => {
  deleteDeadLetter.mockRejectedValue(new Error('down'));
  open('/id-1');
  await userEvent.click(await screen.findByText('Delete message'));
  await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
  await screen.findByRole('alert');
  expect(screen.getByText<HTMLButtonElement>('Delete message').disabled).toBe(false);
});

it('can delete a requeued message too, but not requeue it', async () => {
  getDeadLetter.mockResolvedValue({ ...letter, status: 'requeued' });
  open('/id-1');
  await userEvent.click(await screen.findByText('Delete message'));
  screen.getByText(/already went back to the queue/);
  expect(screen.queryByText('Requeue message')).toBeNull();
});

// ---- The AI Copilot's classification ------------------------------------------------------

it("doesn't classify until asked, then shows the cause, the action and why", async () => {
  let resolve: (value: api.DeadLetterClassification) => void = () => {};
  classifyDeadLetter.mockReturnValueOnce(new Promise((r) => (resolve = r)));
  open('/id-1');
  await screen.findByText('Classify');
  // A paid call: not made just by opening the page.
  expect(classifyDeadLetter).not.toHaveBeenCalled();

  await userEvent.click(screen.getByText('Classify'));
  expect(classifyDeadLetter).toHaveBeenCalledExactlyOnceWith('id-1');
  expect((screen.getByText('Classifying…') as HTMLButtonElement).disabled).toBe(true);
  resolve({
    category: 'invalid_payload',
    action: 'discard',
    confidence: 'high',
    summary: 'The currency field is invalid; the provider must resend the event.',
  });

  await screen.findByText('Invalid payload');
  screen.getByText('Delete it (it can never succeed)');
  screen.getByText('High');
  screen.getByText('The currency field is invalid; the provider must resend the event.');
  screen.getByText('Classify again');
  // A suggestion only: nothing was requeued or deleted.
  expect(requeueDeadLetter).not.toHaveBeenCalled();
  expect(deleteDeadLetter).not.toHaveBeenCalled();
});

it('shows why a classification failed, and offers it again', async () => {
  classifyDeadLetter.mockRejectedValueOnce(new Error('down'));
  open('/id-1');

  await userEvent.click(await screen.findByText('Classify'));

  expect((await screen.findByRole('alert')).textContent).toContain("Couldn't classify it");
  expect((screen.getByText('Classify') as HTMLButtonElement).disabled).toBe(false);
});
