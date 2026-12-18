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

it('shows an answer as text, not as HTML', async () => {
  sendMessage.mockResolvedValueOnce('<img src="x">');
  await userEvent.type(input(), 'hello{Enter}');
  await screen.findByText('<img src="x">');
  expect(document.querySelector('img')).toBeNull();
});

it('clears the messages on New chat', async () => {
  await userEvent.type(input(), 'hello{Enter}');
  await screen.findByText('An answer');
  await userEvent.click(button('New chat'));
  expect(chat()).not.toContain('hello');
});
