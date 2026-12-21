import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import * as api from '../api';
import { CopilotPage } from '../CopilotPage';

// Replaces only the request; the message limit stays the real one.
vi.mock('../api', async (importOriginal) => ({
  ...(await importOriginal<typeof api>()),
  sendMessage: vi.fn(),
}));
const sendMessage = vi.mocked(api.sendMessage);

const input = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Message' });
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const chat = () => screen.getByRole('log').textContent;

beforeEach(() => {
  vi.resetAllMocks();
  sendMessage.mockResolvedValue('An answer');
  render(<CopilotPage />);
});

it('sends the message on Enter, then shows it with the answer', async () => {
  await userEvent.type(input(), '  Why did it fail?  {Enter}');
  await screen.findByText('An answer');
  expect(sendMessage).toHaveBeenCalledExactlyOnceWith('Why did it fail?');
  expect(chat()).toBe('YouWhy did it fail?CopilotAn answer');
  expect(input().value).toBe('');
});

it('starts a new line on Shift+Enter', async () => {
  await userEvent.type(input(), 'one{Shift>}{Enter}{/Shift}two');
  expect(input().value).toBe('one\ntwo');
  expect(sendMessage).not.toHaveBeenCalled();
});

it('does not send a blank message', async () => {
  await userEvent.type(input(), '   {Enter}');
  expect(button('Send').disabled).toBe(true);
  expect(sendMessage).not.toHaveBeenCalled();
});

it('sends one message at a time', async () => {
  let answer: (text: string) => void = () => {};
  sendMessage.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
  await userEvent.type(input(), 'first{Enter}');
  await userEvent.type(input(), 'second{Enter}');
  expect(sendMessage).toHaveBeenCalledTimes(1);
  expect(button('New chat').disabled).toBe(true);

  answer('An answer');
  await screen.findByText('An answer');
  expect(input().value).toBe('second');
  await userEvent.click(button('Send'));
  expect(sendMessage).toHaveBeenLastCalledWith('second');
});

it('shows an error and puts the message back when sending fails', async () => {
  sendMessage.mockRejectedValueOnce(new Error('down'));
  await userEvent.type(input(), 'hello{Enter}');
  await screen.findByText('Something went wrong.');
  expect(input().value).toBe('hello');
  expect(chat()).not.toContain('hello');

  await userEvent.click(button('Send'));
  await screen.findByText('An answer');
});

it('renders Markdown in an answer', async () => {
  sendMessage.mockResolvedValueOnce(
    '## Steps\n\n1. **Check** the `status`\n2. Retry\n\n| Code | Meaning |\n| --- | --- |\n| 51 | Declined |',
  );
  await userEvent.type(input(), 'hello{Enter}');
  expect(await screen.findByRole('heading', { name: 'Steps' })).toBeTruthy();
  expect(screen.getAllByRole('listitem')).toHaveLength(2);
  expect(screen.getByText('Check').tagName).toBe('STRONG');
  expect(screen.getByText('status').tagName).toBe('CODE');
  expect(screen.getByRole('cell', { name: 'Declined' })).toBeTruthy();
});

it('shows the user message as typed, not as Markdown', async () => {
  await userEvent.type(input(), '**bold**{Enter}');
  await screen.findByText('An answer');
  expect(screen.getByText('**bold**')).toBeTruthy();
});

it('never renders raw HTML or images from an answer', async () => {
  sendMessage.mockResolvedValueOnce(
    'before <img src="x" onerror="alert(1)"> <script>alert(1)</script> after\n\n![a chart](https://example.com/c.png)',
  );
  await userEvent.type(input(), 'hello{Enter}');
  await screen.findByText(/before/);
  expect(document.querySelector('img, script')).toBeNull();
  expect(screen.getByText('a chart')).toBeTruthy();
});

it('opens links in a new tab and drops javascript: URLs', async () => {
  sendMessage.mockResolvedValueOnce('[docs](https://example.com) and [bad](javascript:alert(1))');
  await userEvent.type(input(), 'hello{Enter}');
  const docs = await screen.findByRole<HTMLAnchorElement>('link', { name: 'docs' });
  expect(docs.href).toBe('https://example.com/');
  expect(docs.target).toBe('_blank');
  expect(docs.rel).toBe('noopener noreferrer');
  expect(screen.getByText('bad').getAttribute('href') ?? '').not.toContain('javascript');
});

it('clears the messages on New chat', async () => {
  await userEvent.type(input(), 'hello{Enter}');
  await screen.findByText('An answer');
  await userEvent.click(button('New chat'));
  expect(chat()).not.toContain('hello');
});
