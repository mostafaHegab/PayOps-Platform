/** One server-sent event: its `event:` name and its `data:` lines, joined. */
export interface ServerSentEvent {
  name: string;
  data: string;
}

/**
 * Reads a text/event-stream response body, one event at a time. For streams the browser's
 * EventSource can't open: it only sends GET requests, and a chat message is a POST.
 *
 * Handles the subset of the format our services send: events separated by a blank line,
 * `event:` and `data:` fields, LF line endings, `:` comment lines. An event split across
 * network chunks is kept until its blank line arrives.
 *
 * Stopping early (break, return, an exception in the loop) cancels the body, which closes
 * the connection.
 */
export async function* readEvents(
  // Uint8Array<ArrayBuffer>: what fetch bodies are, and all TextDecoderStream accepts.
  body: ReadableStream<Uint8Array<ArrayBuffer>>,
): AsyncGenerator<ServerSentEvent> {
  // TextDecoderStream: a multi-byte character split across two chunks is decoded correctly.
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return;
      buffer += value;
      let end: number;
      while ((end = buffer.indexOf('\n\n')) !== -1) {
        const event = parseEvent(buffer.slice(0, end));
        buffer = buffer.slice(end + 2);
        if (event) yield event;
      }
    }
  } finally {
    await reader.cancel();
  }
}

/** One event's lines; null for a block without data (only comments, e.g. a keep-alive). */
function parseEvent(block: string): ServerSentEvent | null {
  let name = 'message'; // the format's default event name
  const data: string[] = [];
  for (const line of block.split('\n')) {
    if (line.startsWith(':')) continue;
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    // One space after the colon belongs to the format, not the value.
    const value = colon === -1 ? '' : line.slice(colon + 1).replace(/^ /, '');
    if (field === 'event') name = value;
    else if (field === 'data') data.push(value);
  }
  return data.length > 0 ? { name, data: data.join('\n') } : null;
}
