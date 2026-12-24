import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLanguage } from '../../../i18n/language';
import { ApiError, getErrorMessage } from '../../../lib/api';
import { isNotFound, sendMessage, startConversation, type Turn } from '../api';

const TURN: Turn = {
  conversation: {
    id: 'c-1',
    title: 'Greeting',
    createdAt: '2026-12-22T10:00:00Z',
    lastMessageAt: '2026-12-22T10:00:00Z',
  },
  messages: [],
};

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

function events(text: string, status = 200): Response {
  return new Response(text, { status, headers: { 'Content-Type': 'text/event-stream' } });
}

describe('streamed turns', () => {
  it('posts the message asking for a stream, and hands over each piece', async () => {
    fetchMock.mockResolvedValueOnce(
      events(
        'event: delta\ndata: {"text":"Hi"}\n\n' +
          'event: delta\ndata: {"text":"!"}\n\n' +
          `event: done\ndata: ${JSON.stringify(TURN)}\n\n`,
      ),
    );
    const pieces: string[] = [];

    const turn = await startConversation('hello', (text) => pieces.push(text));

    expect(turn).toEqual(TURN);
    expect(pieces).toEqual(['Hi', '!']);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/v1/conversations');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toMatchObject({ Accept: 'text/event-stream' });
    expect(init?.body).toBe('{"message":"hello"}');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('asks for the language of the console', async () => {
    fetchMock.mockImplementation(async () =>
      events(`event: done\ndata: ${JSON.stringify(TURN)}\n\n`),
    );
    setLanguage('ar');
    await startConversation('evt_1001', () => {});
    setLanguage('en');

    expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({ 'Accept-Language': 'ar' });
  });

  it('sends to the conversation in the path', async () => {
    fetchMock.mockResolvedValueOnce(events(`event: done\ndata: ${JSON.stringify(TURN)}\n\n`));

    await sendMessage('c 1', 'more', () => {});

    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/conversations/c%201/messages');
  });

  it('throws the error event, with its status and message', async () => {
    fetchMock.mockResolvedValueOnce(
      events(
        'event: delta\ndata: {"text":"Hi"}\n\n' +
          'event: error\ndata: {"message":"The model did not answer in time.","status":504}\n\n',
      ),
    );

    const error = await startConversation('hello', () => {}).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(504);
    expect(getErrorMessage(error)).toBe('The model did not answer in time.');
  });

  it('throws the JSON error sent before the stream, e.g. a 404', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('{"message":"Conversation not found."}', {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const error = await sendMessage('gone', 'hi', () => {}).catch((e: unknown) => e);

    expect(isNotFound(error)).toBe(true);
    expect(getErrorMessage(error)).toBe('Conversation not found.');
  });

  it('fails when the stream ends without a done event', async () => {
    fetchMock.mockResolvedValueOnce(events('event: delta\ndata: {"text":"Hi"}\n\n'));

    const error = await startConversation('hello', () => {}).catch((e: unknown) => e);

    expect(getErrorMessage(error)).toBe('The answer was cut off. Please send the message again.');
  });

  it('reports a timeout and an unreachable service in words', async () => {
    fetchMock.mockRejectedValueOnce(new DOMException('timed out', 'TimeoutError'));
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));

    const timeout = await startConversation('a', () => {}).catch((e: unknown) => e);
    const offline = await startConversation('b', () => {}).catch((e: unknown) => e);

    expect(getErrorMessage(timeout)).toBe('The model did not answer in time.');
    expect(getErrorMessage(offline)).toBe("Couldn't reach the AI Copilot.");
  });
});
