import { Controller, Get, type INestApplication } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { TimeoutInterceptor } from '../timeout.interceptor';

// Real Nest app over real HTTP: checks the 503 reaches the client through Nest's
// exception handling, not just that the interceptor throws.
@Controller()
class ProbeController {
  @Get('fast')
  fast(): { ok: true } {
    return { ok: true };
  }

  @Get('slow')
  async slow(): Promise<{ ok: true }> {
    await new Promise((resolve) => setTimeout(resolve, 500));
    return { ok: true };
  }
}

describe('TimeoutInterceptor (HTTP)', () => {
  let app: INestApplication;
  let baseUrl: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ProbeController],
      providers: [{ provide: APP_INTERCEPTOR, useValue: new TimeoutInterceptor(100) }],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    await app.listen(0);
    baseUrl = await app.getUrl();
  });

  afterAll(() => app.close());

  it('answers a fast route normally', async () => {
    const res = await fetch(`${baseUrl}/fast`);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ ok: true });
  });

  it('answers 503 with a JSON error when the handler is too slow', async () => {
    const started = Date.now();
    const res = await fetch(`${baseUrl}/slow`);
    expect(res.status).toBe(503);
    await expect(res.json()).resolves.toMatchObject({
      statusCode: 503,
      message: 'Request timed out',
    });
    expect(Date.now() - started).toBeLessThan(450); // didn't wait for the handler
  });
});
