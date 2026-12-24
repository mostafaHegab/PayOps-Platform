import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, AxiosHeaders } from 'axios';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { intersect } from '../../../test/setup';
import { ApiError } from '../../../lib/api';
import { setLanguage } from '../../../i18n/language';
import * as api from '../api';
import type { Conversation, Message, Turn } from '../api';
import { CopilotPage } from '../CopilotPage';

// Replaces only the requests; the limits and types stay the real ones.
vi.mock('../api', async (importOriginal) => ({
  ...(await importOriginal<typeof api>()),
  listConversations: vi.fn(),
  getConversation: vi.fn(),
  listMessages: vi.fn(),
  startConversation: vi.fn(),
  sendMessage: vi.fn(),
  renameConversation: vi.fn(),
  deleteConversation: vi.fn(),
}));
const listConversations = vi.mocked(api.listConversations);
const getConversation = vi.mocked(api.getConversation);
const listMessages = vi.mocked(api.listMessages);
const startConversation = vi.mocked(api.startConversation);
const sendMessage = vi.mocked(api.sendMessage);
const renameConversation = vi.mocked(api.renameConversation);
const deleteConversation = vi.mocked(api.deleteConversation);

const conversation = (id: string, title: string): Conversation => ({
  id,
  title,
  createdAt: '2026-12-20T10:00:00Z',
  lastMessageAt: '2026-12-20T10:00:00Z',
});
const message = (id: string, role: Message['role'], content: string): Message => ({
  id,
  role,
  content,
  createdAt: '2026-12-20T10:00:00Z',
});
const turn = (of: Conversation, question: string, answer: string): Turn => ({
  conversation: { ...of, lastMessageAt: '2026-12-21T09:00:00Z' },
  messages: [message(`${of.id}-q`, 'user', question), message(`${of.id}-a`, 'assistant', answer)],
});

const OLD = conversation('c-old', 'Refund timing');
const OTHER = conversation('c-other', 'Card declines');

/** Shows the current path, so tests can check navigation. */
function Location() {
  return <output aria-label="path">{useLocation().pathname}</output>;
}

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/copilot" element={<CopilotPage />} />
        <Route path="/copilot/:conversationId" element={<CopilotPage />} />
      </Routes>
      <Location />
    </MemoryRouter>,
  );
}

const input = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Message' });
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const chat = () => screen.getByRole('log', { name: 'Chat' });
const sidebar = () => screen.getByRole('navigation', { name: 'Conversations' });
const titles = () =>
  within(sidebar())
    .queryAllByRole('link')
    .map((link) => link.querySelector('span')?.textContent);
const path = () => screen.getByRole('status', { name: 'path' }).textContent;

// The page loads the Markdown renderer lazily. Import it once up front: react-router navigates
// in a transition, which React holds back until lazy parts are loaded, so a cold import under
// a busy test run could delay the URL change past waitFor's time.
beforeAll(async () => {
  await import('../Markdown');
});

beforeEach(() => {
  vi.resetAllMocks();
  listConversations.mockResolvedValue({ items: [OLD, OTHER], nextCursor: null });
  getConversation.mockImplementation(async (id) => (id === OLD.id ? OLD : OTHER));
  listMessages.mockResolvedValue({
    items: [message('m2', 'assistant', 'Refunds take 5 days.'), message('m1', 'user', 'How long?')],
    nextCursor: null,
  });
});

// ---- The list ---------------------------------------------------------------------------------

it('lists the conversations, newest first, with a loader while they load', async () => {
  let resolve: (page: api.Page<Conversation>) => void = () => {};
  listConversations.mockReturnValueOnce(new Promise((r) => (resolve = r)));
  renderAt('/copilot');

  expect(within(sidebar()).getByRole('status', { name: 'Loading' })).toBeTruthy();
  resolve({ items: [OLD, OTHER], nextCursor: null });
  await within(sidebar()).findByText('Refund timing');
  expect(titles()).toEqual(['Refund timing', 'Card declines']);
  expect(within(sidebar()).queryByRole('status', { name: 'Loading' })).toBeNull();
});

it('loads the next page when the end of the list scrolls into view', async () => {
  listConversations.mockResolvedValueOnce({ items: [OLD], nextCursor: 'page-2' });
  let resolve: (page: api.Page<Conversation>) => void = () => {};
  listConversations.mockReturnValueOnce(new Promise((r) => (resolve = r)));
  renderAt('/copilot');
  await within(sidebar()).findByText('Refund timing');

  act(() => intersect(sidebar()));

  expect(listConversations).toHaveBeenLastCalledWith('page-2');
  expect(within(sidebar()).getByRole('status', { name: 'Loading' })).toBeTruthy();
  // A conversation already shown (it moved up on the server) isn't listed twice.
  resolve({ items: [OLD, OTHER], nextCursor: null });
  await within(sidebar()).findByText('Card declines');
  expect(titles()).toEqual(['Refund timing', 'Card declines']);
});

it('stops loading at the last page', async () => {
  renderAt('/copilot');
  await within(sidebar()).findByText('Refund timing');

  act(() => intersect(sidebar()));

  expect(listConversations).toHaveBeenCalledTimes(1);
});

it('says when there are no conversations', async () => {
  listConversations.mockResolvedValue({ items: [], nextCursor: null });
  renderAt('/copilot');

  expect(await within(sidebar()).findByText('No conversations yet.')).toBeTruthy();
});

// ---- A new conversation ---------------------------------------------------------------------

it('creates a conversation with the first message, then opens it', async () => {
  const created = conversation('c-new', 'Settlement times');
  startConversation.mockResolvedValue(turn(created, 'When do we settle?', 'Daily at 2 AM.'));
  renderAt('/copilot');
  await within(sidebar()).findByText('Refund timing');

  await userEvent.type(input(), '  When do we settle?  {Enter}');

  await within(chat()).findByText('Daily at 2 AM.');
  expect(startConversation).toHaveBeenCalledExactlyOnceWith(
    'When do we settle?',
    expect.any(Function),
  );
  // react-router navigates in a transition: the URL can change just after the answer shows.
  await waitFor(() => expect(path()).toBe('/copilot/c-new'));
  // The title from the service, in the header and at the top of the list.
  expect(screen.getByRole('heading', { name: 'Settlement times' })).toBeTruthy();
  expect(titles()[0]).toBe('Settlement times');
  // What was just saved isn't fetched again.
  expect(listMessages).not.toHaveBeenCalled();
});

it('saves nothing until the first message is sent', async () => {
  renderAt(`/copilot/${OLD.id}`);
  await within(chat()).findByText('How long?');

  await userEvent.click(button('New chat'));

  expect(path()).toBe('/copilot');
  expect(chat().textContent).not.toContain('How long?');
  expect(startConversation).not.toHaveBeenCalled();
  expect(sendMessage).not.toHaveBeenCalled();
  // Already on an empty new chat: nothing to start over.
  expect(button('New chat').disabled).toBe(true);
});

it('shows an error and puts the message back when sending fails', async () => {
  startConversation.mockRejectedValueOnce(new Error('down'));
  renderAt('/copilot');

  await userEvent.type(input(), 'hello{Enter}');

  await screen.findByText('Something went wrong.');
  expect(input().value).toBe('hello');
  expect(chat().textContent).not.toContain('hello');
  expect(path()).toBe('/copilot');
});

it('does not send a blank message, and sends one message at a time', async () => {
  let answer: (value: Turn) => void = () => {};
  startConversation.mockReturnValueOnce(new Promise((r) => (answer = r)));
  renderAt('/copilot');

  await userEvent.type(input(), '   {Enter}');
  expect(button('Send').disabled).toBe(true);
  await userEvent.type(input(), 'first{Enter}');
  await userEvent.type(input(), 'second{Enter}');

  expect(startConversation).toHaveBeenCalledTimes(1);
  answer(turn(conversation('c-new', 'First'), 'first', 'ok'));
  await within(chat()).findByText('ok');
  expect(input().value).toBe('second');
});

// ---- An existing conversation -----------------------------------------------------------------

it('opens a conversation from the list, oldest message first', async () => {
  renderAt('/copilot');
  await userEvent.click(await within(sidebar()).findByText('Refund timing'));

  await within(chat()).findByText('Refunds take 5 days.');
  expect(path()).toBe(`/copilot/${OLD.id}`);
  expect(listMessages).toHaveBeenCalledWith(OLD.id, null);
  expect(chat().textContent).toBe('YouHow long?CopilotRefunds take 5 days.');
  expect(screen.getByRole('heading', { name: 'Refund timing' })).toBeTruthy();
});

it('continues a conversation and moves it to the top of the list', async () => {
  sendMessage.mockResolvedValue(turn(OTHER, 'Code 51?', 'Insufficient funds.'));
  renderAt(`/copilot/${OTHER.id}`);
  await within(chat()).findByText('How long?');

  await userEvent.type(input(), 'Code 51?{Enter}');

  await within(chat()).findByText('Insufficient funds.');
  expect(sendMessage).toHaveBeenCalledExactlyOnceWith(OTHER.id, 'Code 51?', expect.any(Function));
  expect(chat().textContent).toContain('How long?');
  expect(titles()).toEqual(['Card declines', 'Refund timing']);
});

it('loads older messages when the top of the chat scrolls into view', async () => {
  listMessages.mockResolvedValueOnce({
    items: [message('m4', 'assistant', 'newest answer'), message('m3', 'user', 'newest question')],
    nextCursor: 'older',
  });
  let resolve: (page: api.Page<Message>) => void = () => {};
  listMessages.mockReturnValueOnce(new Promise((r) => (resolve = r)));
  renderAt(`/copilot/${OLD.id}`);
  await within(chat()).findByText('newest answer');

  act(() => intersect(chat()));

  expect(listMessages).toHaveBeenLastCalledWith(OLD.id, 'older');
  expect(within(chat()).getByRole('status', { name: 'Loading' })).toBeTruthy();
  resolve({
    items: [message('m2', 'assistant', 'old answer'), message('m1', 'user', 'old question')],
    nextCursor: null,
  });
  await within(chat()).findByText('old answer');
  expect(chat().textContent).toBe(
    'Youold questionCopilotold answerYounewest questionCopilotnewest answer',
  );
});

it('says when a conversation does not exist', async () => {
  const notFound = new AxiosError('Not Found', '404', undefined, undefined, {
    status: 404,
    statusText: 'Not Found',
    data: { message: 'Conversation not found.' },
    headers: {},
    config: { headers: new AxiosHeaders() },
  });
  getConversation.mockRejectedValue(notFound);
  renderAt('/copilot/c-missing');

  expect(await screen.findByText("This conversation doesn't exist.")).toBeTruthy();
  expect(input().disabled).toBe(true);
});

it('shows an answer in the list but not in another chat the user opened meanwhile', async () => {
  let answer: (value: Turn) => void = () => {};
  sendMessage.mockReturnValueOnce(new Promise((r) => (answer = r)));
  renderAt(`/copilot/${OLD.id}`);
  await within(chat()).findByText('How long?');
  await userEvent.type(input(), 'still there?{Enter}');

  await userEvent.click(within(sidebar()).getByText('Card declines'));
  answer(turn(OLD, 'still there?', 'yes, in the other chat'));

  await waitFor(() => expect(titles()[0]).toBe('Refund timing'));
  expect(path()).toBe(`/copilot/${OTHER.id}`);
  expect(chat().textContent).not.toContain('yes, in the other chat');
});

// ---- Streaming ------------------------------------------------------------------------------

it('shows the answer as it streams in, then the saved turn', async () => {
  let finish: (value: Turn) => void = () => {};
  let write: api.OnAnswerText = () => {};
  sendMessage.mockImplementationOnce((_, __, onText) => {
    write = onText;
    return new Promise((r) => (finish = r));
  });
  renderAt('/copilot/c-old');
  await within(chat()).findByText('Refunds take 5 days.');

  await userEvent.type(input(), 'And cards?{Enter}');
  // Nothing written yet: the loader.
  expect(within(chat()).getByRole('status', { name: 'Loading' })).toBeTruthy();

  act(() => write('Cards take '));
  expect((await screen.findByTestId('streaming-answer')).textContent).toContain('Cards take');
  expect(within(chat()).queryByRole('status', { name: 'Loading' })).toBeNull();
  act(() => write('3 days.'));
  await waitFor(() =>
    expect(screen.getByTestId('streaming-answer').textContent).toContain('Cards take 3 days.'),
  );

  await act(async () => finish(turn(OLD, 'And cards?', 'Cards take 3 days.')));
  expect(screen.queryByTestId('streaming-answer')).toBeNull();
  expect(within(chat()).getAllByText('Cards take 3 days.')).toHaveLength(1);
});

it('shows a streaming answer only in the conversation it was sent in', async () => {
  let write: api.OnAnswerText = () => {};
  sendMessage.mockImplementationOnce((_, __, onText) => {
    write = onText;
    return new Promise(() => {});
  });
  renderAt('/copilot/c-old');
  await within(chat()).findByText('Refunds take 5 days.');
  await userEvent.type(input(), 'And cards?{Enter}');
  act(() => write('Cards take '));
  await screen.findByTestId('streaming-answer');

  await userEvent.click(within(sidebar()).getByRole('link', { name: /Card declines/ }));

  await waitFor(() => expect(path()).toBe('/copilot/c-other'));
  expect(screen.queryByTestId('streaming-answer')).toBeNull();
  expect(within(chat()).queryByText('And cards?')).toBeNull();
});

it('drops a half-streamed answer and puts the message back when the stream fails', async () => {
  sendMessage.mockImplementationOnce(async (_, __, onText) => {
    onText('Cards take ');
    throw new ApiError('The model did not answer in time.', 504);
  });
  renderAt('/copilot/c-old');
  await within(chat()).findByText('Refunds take 5 days.');

  await userEvent.type(input(), 'And cards?{Enter}');

  expect((await screen.findByRole('alert')).textContent).toContain(
    'The model did not answer in time.',
  );
  expect(screen.queryByTestId('streaming-answer')).toBeNull();
  expect(input().value).toBe('And cards?');
});

// ---- Renaming and deleting --------------------------------------------------------------------

const notFound = () =>
  new AxiosError('Not Found', 'ERR_BAD_REQUEST', undefined, undefined, {
    status: 404,
    statusText: 'Not Found',
    data: { message: 'Conversation not found.' },
    headers: {},
    config: { headers: new AxiosHeaders() },
  });
const titleBox = () =>
  screen.getByRole<HTMLInputElement>('textbox', { name: 'Conversation title' });

it('renames a conversation in place, in the list and the header', async () => {
  renameConversation.mockImplementation(async (id, title) => ({ ...OTHER, id, title }));
  renderAt('/copilot/c-other');
  await screen.findByRole('heading', { name: 'Card declines' });

  await userEvent.click(button('Rename Card declines'));
  expect(titleBox().value).toBe('Card declines');
  await userEvent.clear(titleBox());
  await userEvent.type(titleBox(), '  Declines in May  {Enter}');

  expect(renameConversation).toHaveBeenCalledWith('c-other', 'Declines in May');
  await within(sidebar()).findByText('Declines in May');
  // Same place: a rename isn't activity.
  expect(titles()).toEqual(['Refund timing', 'Declines in May']);
  expect(screen.getByRole('heading', { name: 'Declines in May' })).toBeTruthy();
  expect(screen.queryByRole('textbox', { name: 'Conversation title' })).toBeNull();
});

it('saves the title when the box loses focus, once', async () => {
  renameConversation.mockImplementation(async (id, title) => ({ ...OLD, id, title }));
  renderAt('/copilot');
  await within(sidebar()).findByText('Refund timing');

  await userEvent.click(button('Rename Refund timing'));
  await userEvent.clear(titleBox());
  await userEvent.type(titleBox(), 'Refunds');
  await userEvent.tab();
  await within(sidebar()).findByText('Refunds');

  expect(renameConversation).toHaveBeenCalledTimes(1);
  expect(renameConversation).toHaveBeenCalledWith('c-old', 'Refunds');
});

it.each([
  ['Escape', '{Escape}'],
  ['an unchanged title', '{Enter}'],
  ['a blank title', '{Control>}a{/Control}{Backspace}{Enter}'],
])('sends nothing for %s', async (_, keys) => {
  renderAt('/copilot');
  await within(sidebar()).findByText('Refund timing');

  await userEvent.click(button('Rename Refund timing'));
  await userEvent.type(titleBox(), keys);

  expect(renameConversation).not.toHaveBeenCalled();
  expect(titles()).toEqual(['Refund timing', 'Card declines']);
});

it('keeps the old title and shows an error when renaming fails', async () => {
  renameConversation.mockRejectedValueOnce(new Error('Network Error'));
  renderAt('/copilot');
  await within(sidebar()).findByText('Refund timing');

  await userEvent.click(button('Rename Refund timing'));
  await userEvent.clear(titleBox());
  await userEvent.type(titleBox(), 'Refunds{Enter}');

  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(titles()).toEqual(['Refund timing', 'Card declines']);
});

it('deletes the open conversation after confirming, and goes to a new chat', async () => {
  deleteConversation.mockResolvedValueOnce(undefined);
  renderAt('/copilot/c-old');
  await within(chat()).findByText('Refunds take 5 days.');

  await userEvent.click(button('Delete Refund timing'));
  const dialog = screen.getByRole('dialog', { name: 'Delete this conversation?' });
  await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

  expect(deleteConversation).toHaveBeenCalledWith('c-old');
  await waitFor(() => expect(path()).toBe('/copilot'));
  expect(titles()).toEqual(['Card declines']);
  expect(within(chat()).queryByText('Refunds take 5 days.')).toBeNull();
});

it('deletes another conversation without leaving the open one', async () => {
  deleteConversation.mockResolvedValueOnce(undefined);
  renderAt('/copilot/c-old');
  await within(chat()).findByText('Refunds take 5 days.');

  await userEvent.click(button('Delete Card declines'));
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));

  await waitFor(() => expect(titles()).toEqual(['Refund timing']));
  expect(path()).toBe('/copilot/c-old');
});

it('deletes nothing when the confirmation is cancelled', async () => {
  renderAt('/copilot');
  await within(sidebar()).findByText('Refund timing');

  await userEvent.click(button('Delete Refund timing'));
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));

  expect(deleteConversation).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(titles()).toEqual(['Refund timing', 'Card declines']);
});

it('takes a conversation already deleted elsewhere out of the list, without an error', async () => {
  deleteConversation.mockRejectedValueOnce(notFound());
  renderAt('/copilot');
  await within(sidebar()).findByText('Refund timing');

  await userEvent.click(button('Delete Refund timing'));
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));

  await waitFor(() => expect(titles()).toEqual(['Card declines']));
  expect(screen.queryByRole('alert')).toBeNull();
});

it('keeps a conversation and shows an error when deleting fails', async () => {
  deleteConversation.mockRejectedValueOnce(new Error('Network Error'));
  renderAt('/copilot');
  await within(sidebar()).findByText('Refund timing');

  await userEvent.click(button('Delete Refund timing'));
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));

  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(titles()).toEqual(['Refund timing', 'Card declines']);
});

it("can't rename or delete a conversation while a message is being sent in it", async () => {
  let resolve: (value: Turn) => void = () => {};
  sendMessage.mockReturnValueOnce(new Promise((r) => (resolve = r)));
  renderAt('/copilot/c-old');
  await within(chat()).findByText('Refunds take 5 days.');

  await userEvent.type(input(), 'And for cards?{Enter}');

  expect(button('Rename Refund timing').disabled).toBe(true);
  expect(button('Delete Refund timing').disabled).toBe(true);
  // The others can.
  expect(button('Delete Card declines').disabled).toBe(false);
  await act(async () => resolve(turn(OLD, 'And for cards?', 'Same.')));
  expect(button('Delete Refund timing').disabled).toBe(false);
});

// ---- Rendering answers ---------------------------------------------------------------------

async function answerWith(content: string) {
  startConversation.mockResolvedValueOnce({
    conversation: conversation('c-new', 'New'),
    messages: [message('q', 'user', 'hello'), message('a', 'assistant', content)],
  });
  await userEvent.type(input(), 'hello{Enter}');
}

it('renders Markdown in an answer', async () => {
  renderAt('/copilot');
  await answerWith(
    '## Steps\n\n1. **Check** the `status`\n2. Retry\n\n| Code | Meaning |\n| --- | --- |\n| 51 | Declined |',
  );
  expect(await screen.findByRole('heading', { name: 'Steps' })).toBeTruthy();
  expect(within(chat()).getAllByRole('listitem')).toHaveLength(2);
  expect(screen.getByText('Check').tagName).toBe('STRONG');
  expect(screen.getByText('status').tagName).toBe('CODE');
  expect(screen.getByRole('cell', { name: 'Declined' })).toBeTruthy();
});

it('shows the user message as typed, not as Markdown', async () => {
  startConversation.mockResolvedValueOnce(turn(conversation('c-new', 'New'), '**bold**', 'ok'));
  renderAt('/copilot');
  await userEvent.type(input(), '**bold**{Enter}');
  await within(chat()).findByText('ok');
  expect(within(chat()).getByText('**bold**')).toBeTruthy();
});

it('never renders raw HTML or images from an answer', async () => {
  renderAt('/copilot');
  await answerWith(
    'before <img src="x" onerror="alert(1)"> <script>alert(1)</script> after\n\n![a chart](https://example.com/c.png)',
  );
  await screen.findByText(/before/);
  expect(document.querySelector('img, script')).toBeNull();
  expect(screen.getByText('a chart')).toBeTruthy();
});

it('opens links in a new tab and drops javascript: URLs', async () => {
  renderAt('/copilot');
  await answerWith('[docs](https://example.com) and [bad](javascript:alert(1))');
  const docs = await screen.findByRole<HTMLAnchorElement>('link', { name: 'docs' });
  expect(docs.href).toBe('https://example.com/');
  expect(docs.target).toBe('_blank');
  expect(docs.rel).toBe('noopener noreferrer');
  expect(screen.getByText('bad').getAttribute('href') ?? '').not.toContain('javascript');
});

// ---- Languages --------------------------------------------------------------------------------

it('shows each message in its own direction, whatever the language of the console', async () => {
  listMessages.mockResolvedValue({
    items: [message('m2', 'assistant', 'يستغرق 5 أيام.'), message('m1', 'user', 'How long?')],
    nextCursor: null,
  });
  renderAt('/copilot/c-old');

  const answer = await within(chat()).findByText('يستغرق 5 أيام.');
  expect(answer.closest('[dir]')?.getAttribute('dir')).toBe('rtl');
  expect(within(chat()).getByText('How long?').closest('[dir]')?.getAttribute('dir')).toBe('ltr');
});

it('keeps the draft when the language changes', async () => {
  renderAt('/copilot');
  await userEvent.type(input(), 'evt_1001');

  act(() => setLanguage('ar'));

  const box = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'الرسالة' });
  expect(box.value).toBe('evt_1001');
  screen.getByRole('button', { name: 'إرسال' });
  act(() => setLanguage('en'));
});
