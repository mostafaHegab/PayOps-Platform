import { describe, expect, it } from 'vitest';
import { readEvents, type ServerSentEvent } from '../sse';

/** A body that arrives in these chunks, as the network might split it. */
function body(
  ...chunks: (string | Uint8Array<ArrayBuffer>)[]
): ReadableStream<Uint8Array<ArrayBuffer>> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(typeof chunk === 'string' ? encoder.encode(chunk) : chunk);
      }
      controller.close();
    },
  });
}

async function all(stream: ReadableStream<Uint8Array<ArrayBuffer>>): Promise<ServerSentEvent[]> {
  const events: ServerSentEvent[] = [];
  for await (const event of readEvents(stream)) events.push(event);
  return events;
}

describe('readEvents', () => {
  it('reads named events with their data', async () => {
    const events = await all(
      body('event: delta\ndata: {"text":"Hi"}\n\nevent: done\ndata: {}\n\n'),
    );

    expect(events).toEqual([
      { name: 'delta', data: '{"text":"Hi"}' },
      { name: 'done', data: '{}' },
    ]);
  });

  it('keeps an event split across chunks until its blank line arrives', async () => {
    const events = await all(body('event: del', 'ta\ndata: {"te', 'xt":"Hi"}\n', '\n'));

    expect(events).toEqual([{ name: 'delta', data: '{"text":"Hi"}' }]);
  });

  it('decodes a character split across chunks', async () => {
    // "é" is two bytes in UTF-8; the network may deliver them apart.
    const bytes = new TextEncoder().encode('data: café\n\n');
    const split = bytes.indexOf(0xc3) + 1;

    const events = await all(body(bytes.slice(0, split), bytes.slice(split)));

    expect(events).toEqual([{ name: 'message', data: 'café' }]);
  });

  it('skips comments and blocks without data, and joins several data lines', async () => {
    const events = await all(body(': keep-alive\n\nevent: x\ndata: a\ndata: b\n\n'));

    expect(events).toEqual([{ name: 'x', data: 'a\nb' }]);
  });

  it('drops an event cut off by the end of the stream', async () => {
    expect(await all(body('event: delta\ndata: {"text":"Hi"}\n'))).toEqual([]);
  });
});
