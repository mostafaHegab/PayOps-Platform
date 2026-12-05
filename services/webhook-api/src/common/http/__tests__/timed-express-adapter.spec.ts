import { Controller, Get, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { connect } from 'node:net';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { applyHttpServerTimeouts } from '../http-server-timeouts';
import { TimedExpressAdapter } from '../timed-express-adapter';

@Controller()
class PingController {
  @Get('ping')
  ping(): string {
    return 'pong';
  }
}

describe('TimedExpressAdapter', () => {
  let app: INestApplication;
  let port: number;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ controllers: [PingController] }).compile();
    app = moduleRef.createNestApplication(new TimedExpressAdapter(), { logger: false });
    applyHttpServerTimeouts(app.getHttpServer() as Server, {
      headersTimeoutMs: 300,
      requestTimeoutMs: 300,
      keepAliveTimeoutMs: 1_000,
    });
    await app.listen(0);
    port = ((app.getHttpServer() as Server).address() as AddressInfo).port;
  });

  afterAll(() => app.close());

  it('serves requests like the normal Express adapter', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/ping`);
    await expect(res.text()).resolves.toBe('pong');
  });

  it('enforces the headers timeout within ~1 s, not Node’s default 30 s sweep', async () => {
    const socket = connect(port, '127.0.0.1');
    let received = '';
    socket.on('data', (chunk: Buffer) => (received += chunk.toString()));
    const closed = new Promise<void>((resolve) => socket.on('close', () => resolve()));

    const started = Date.now();
    socket.write('GET /ping HTTP/1.1\r\nHost: localhost\r\n'); // never finish the headers
    await closed;

    expect(received).toMatch(/^HTTP\/1\.1 408/);
    expect(Date.now() - started).toBeLessThan(2_500); // 300 ms limit + up to 1 s sweep
  });

  it('refuses forceCloseConnections instead of silently dropping it', async () => {
    const moduleRef = await Test.createTestingModule({ controllers: [PingController] }).compile();
    expect(() =>
      moduleRef.createNestApplication(new TimedExpressAdapter(), {
        logger: false,
        forceCloseConnections: true,
      }),
    ).toThrow(/forceCloseConnections/);
  });
});
