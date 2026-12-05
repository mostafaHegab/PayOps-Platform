import { createServer, type Server } from 'node:http';
import { connect, type AddressInfo } from 'node:net';
import { applyHttpServerTimeouts } from '../http-server-timeouts';

describe('applyHttpServerTimeouts', () => {
  it('sets the three timeouts on the server', () => {
    const server = createServer();
    applyHttpServerTimeouts(server, {
      headersTimeoutMs: 10_000,
      requestTimeoutMs: 15_000,
      keepAliveTimeoutMs: 65_000,
    });
    expect(server.headersTimeout).toBe(10_000);
    expect(server.requestTimeout).toBe(15_000);
    expect(server.keepAliveTimeout).toBe(65_000);
  });

  describe('against a real socket', () => {
    let server: Server;
    let port: number;

    beforeAll(async () => {
      // Check every 20 ms instead of Node's default 30 s so the test is fast.
      server = createServer({ connectionsCheckingInterval: 20 }, (_req, res) => res.end('ok'));
      applyHttpServerTimeouts(server, {
        headersTimeoutMs: 100,
        requestTimeoutMs: 200,
        keepAliveTimeoutMs: 1_000,
      });
      await new Promise<void>((resolve) => server.listen(0, resolve));
      port = (server.address() as AddressInfo).port;
    });

    afterAll(() => new Promise((resolve) => server.close(resolve)));

    it('cuts off a client that sends headers too slowly (slowloris) with 408', async () => {
      const socket = connect(port, '127.0.0.1');
      let received = '';
      socket.on('data', (chunk: Buffer) => (received += chunk.toString()));
      const closed = new Promise<void>((resolve) => socket.on('close', () => resolve()));

      socket.write('GET / HTTP/1.1\r\nHost: localhost\r\n'); // headers never finished
      const started = Date.now();
      await closed;

      expect(received).toMatch(/^HTTP\/1\.1 408/);
      expect(Date.now() - started).toBeLessThan(1_000);
    });
  });
});
