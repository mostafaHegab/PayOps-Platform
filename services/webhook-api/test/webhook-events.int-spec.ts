/**
 * Integration tests for GET /webhook-events and GET /webhook-events/:id against real
 * PostgreSQL (the app also connects to RabbitMQ, so the whole Compose infrastructure is
 * needed; see webhooks.int-spec.ts for the commands).
 *
 * Rows are inserted with SQL so their received_at is exact, down to the microsecond. Each
 * run uses its own provider name and filters on it, so other rows in the table never show
 * up; the rows are deleted at the end.
 */
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { encodeCursor, getRepositoryToken } from '@payops/common';
import type { Repository } from 'typeorm';
import { AppModule } from '../src/app.module';
import type {
  ListWebhookEventsResponseDto,
  WebhookEventDetailDto,
} from '../src/modules/webhooks/dto';
import { WebhookEventEntity } from '../src/modules/webhooks/entities';

jest.setTimeout(30_000);

const PROVIDER = `itest${randomUUID().replaceAll('-', '').slice(0, 12)}`;

interface Seed {
  eventId: string;
  receivedAt: string; // Postgres timestamptz literal, microseconds allowed
  merchantId?: string;
  status?: string;
  operation?: string;
}

/**
 * Newest first is the expected order. e4/e5 share a received_at (the id breaks the tie);
 * e2/e3 are 1 µs apart within the same millisecond, which a cursor that went through a JS
 * Date (millisecond precision) would get wrong.
 */
const SEEDS: Seed[] = [
  { eventId: 'e1', receivedAt: '2026-12-10 10:00:05.000000+00' },
  { eventId: 'e2', receivedAt: '2026-12-10 10:00:04.000002+00', status: 'failed' },
  { eventId: 'e3', receivedAt: '2026-12-10 10:00:04.000001+00', merchantId: 'mrc_other' },
  { eventId: 'e4', receivedAt: '2026-12-10 10:00:03.000000+00', operation: 'refund' },
  { eventId: 'e5', receivedAt: '2026-12-10 10:00:03.000000+00' },
  { eventId: 'e6', receivedAt: '2026-12-10 10:00:02.000000+00' },
  { eventId: 'e7', receivedAt: '2026-12-10 10:00:01.000000+00' },
];

describe('GET /webhook-events (integration)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let repo: Repository<WebhookEventEntity>;
  /** eventId -> id, filled after seeding. */
  const ids = new Map<string, string>();

  const insert = async (seed: Seed): Promise<string> => {
    const rows = await repo.query<{ id: string }[]>(
      `INSERT INTO webhook_events (provider, event_id, merchant_id, transaction_id, operation,
         status, amount_minor, currency, merchant_order_id, metadata, received_at)
       VALUES ($1, $2, $3, $4, $5, $6, 15000, 'USD', 'ORD-ITEST', $7, $8)
       RETURNING id`,
      [
        PROVIDER,
        seed.eventId,
        seed.merchantId ?? 'mrc_itest',
        `txn_${seed.eventId}`,
        seed.operation ?? 'purchase',
        seed.status ?? 'succeeded',
        JSON.stringify({ card_brand: 'visa' }),
        seed.receivedAt,
      ],
    );
    const id = rows[0]?.id;
    if (!id) throw new Error('insert returned no id');
    return id;
  };

  beforeAll(async () => {
    process.env['LOG_LEVEL'] = 'silent';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    await app.listen(0);
    baseUrl = `${await app.getUrl()}/webhook-events`;
    repo = app.get(getRepositoryToken(WebhookEventEntity));

    for (const seed of SEEDS) {
      ids.set(seed.eventId, await insert(seed));
    }
  });

  afterAll(async () => {
    await repo?.delete({ provider: PROVIDER });
    await app?.close();
  });

  const list = async (params: Record<string, string>) => {
    const res = await fetch(
      `${baseUrl}?${new URLSearchParams({ provider: PROVIDER, ...params }).toString()}`,
    );
    return { status: res.status, body: (await res.json()) as ListWebhookEventsResponseDto };
  };

  /** Follows nextCursor until the last page; returns the eventIds of every page. */
  const allPages = async (params: Record<string, string>): Promise<string[][]> => {
    const pages: string[][] = [];
    let cursor: string | null = null;
    do {
      const { status, body } = await list(cursor ? { ...params, cursor } : params);
      expect(status).toBe(200);
      pages.push(body.items.map((i) => i.eventId));
      cursor = body.nextCursor;
    } while (cursor !== null && pages.length < 20);
    return pages;
  };

  /**
   * The expected order: received_at descending, then id descending. e4 and e5 share a
   * received_at, so their order depends on their random ids.
   */
  const expectedOrder = (): string[] => [
    'e1',
    'e2',
    'e3',
    ...['e4', 'e5'].sort(byIdDesc),
    'e6',
    'e7',
  ];

  const chunk = (items: string[], size: number): string[][] =>
    Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
      items.slice(i * size, i * size + size),
    );

  // Compares page by page, so pages that each look fine but skip or repeat rows fail too.
  it.each([1, 2, 3, 4, 7])(
    'pages through every event newest first with limit %i',
    async (limit) => {
      expect(await allPages({ limit: String(limit) })).toEqual(chunk(expectedOrder(), limit));
    },
  );

  it('does not skip an event stored 1 µs earlier in the same millisecond as the cursor row', async () => {
    // Page 1 ends at e2 (…04.000002); e3 (…04.000001) must start page 2.
    const pages = await allPages({ limit: '2' });
    expect(pages[1]?.[0]).toBe('e3');
  });

  it('returns nextCursor null on the last page, and on a page that is exactly full', async () => {
    const all = await list({ limit: String(SEEDS.length) });
    expect(all.body.items).toHaveLength(SEEDS.length);
    expect(all.body.nextCursor).toBeNull();
  });

  it('is not shifted by events that arrive between pages', async () => {
    const first = await list({ limit: '3' });
    const newer = await insert({ eventId: 'late', receivedAt: '2026-12-10 10:00:06+00' });
    try {
      const cursor = first.body.nextCursor;
      expect(cursor).not.toBeNull();
      const second = await list({ limit: '3', cursor: cursor ?? '' });
      expect(second.body.items.map((i) => i.eventId)).toEqual(expectedOrder().slice(3, 6));
    } finally {
      await repo.delete({ id: newer });
    }
  });

  it('filters by merchant, status, operation and received time, combined with the cursor', async () => {
    expect((await list({ merchantId: 'mrc_other' })).body.items.map((i) => i.eventId)).toEqual([
      'e3',
    ]);
    expect((await list({ status: 'failed' })).body.items.map((i) => i.eventId)).toEqual(['e2']);
    expect((await list({ operation: 'refund' })).body.items.map((i) => i.eventId)).toEqual(['e4']);

    // receivedFrom inclusive, receivedTo exclusive.
    const window = await allPages({
      limit: '1',
      receivedFrom: '2026-12-10T10:00:02Z',
      receivedTo: '2026-12-10T10:00:04Z',
    });
    expect(window.flat().sort()).toEqual(['e4', 'e5', 'e6']);
  });

  it('counts events per status, with the same filters as the list', async () => {
    const stats = async (params: Record<string, string>): Promise<unknown> => {
      const qs = new URLSearchParams({ provider: PROVIDER, ...params }).toString();
      return (await fetch(`${baseUrl}/stats?${qs}`)).json();
    };
    expect(await stats({})).toEqual({ total: 7, succeeded: 6, failed: 1, pending: 0 });
    expect(await stats({ status: 'failed' })).toEqual({
      total: 1,
      succeeded: 0,
      failed: 1,
      pending: 0,
    });
    // From inclusive, to exclusive: e4, e5 and e6.
    expect(
      await stats({ receivedFrom: '2026-12-10T10:00:02Z', receivedTo: '2026-12-10T10:00:04Z' }),
    ).toEqual({ total: 3, succeeded: 3, failed: 0, pending: 0 });
    expect(await stats({ merchantId: 'mrc_nobody' })).toEqual({
      total: 0,
      succeeded: 0,
      failed: 0,
      pending: 0,
    });
  });

  it('counts events per day, in the given time zone', async () => {
    const daily = async (timeZone: string, filters: Record<string, string> = {}) => {
      const qs = new URLSearchParams({ provider: PROVIDER, timeZone, ...filters }).toString();
      return (await fetch(`${baseUrl}/stats/daily?${qs}`)).json();
    };
    expect(await daily('UTC')).toEqual([{ day: '2026-12-10', count: 7 }]);
    expect(await daily('UTC', { status: 'failed' })).toEqual([{ day: '2026-12-10', count: 1 }]);
    // 10:00 UTC is midnight of the 11th there (UTC+14).
    expect(await daily('Pacific/Kiritimati')).toEqual([{ day: '2026-12-11', count: 7 }]);
    const midnight = await insert({ eventId: 'midnight', receivedAt: '2026-12-10 09:59:59+00' });
    try {
      expect(await daily('Pacific/Kiritimati')).toEqual([
        { day: '2026-12-10', count: 1 },
        { day: '2026-12-11', count: 7 },
      ]);
    } finally {
      await repo.delete({ id: midnight });
    }
  });

  it('leaves metadata out of the list', async () => {
    const { body } = await list({ limit: '1' });
    expect(body.items[0]).not.toHaveProperty('metadata');
  });

  it('rejects a well-formed cursor that points at no event with 400', async () => {
    const { status } = await list({ cursor: encodeCursor(randomUUID()) });
    expect(status).toBe(400);
  });

  it('returns one event with its metadata', async () => {
    const id = ids.get('e1') ?? '';
    const res = await fetch(`${baseUrl}/${id}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as WebhookEventDetailDto;
    expect(body).toMatchObject({
      id,
      provider: PROVIDER,
      eventId: 'e1',
      amountMinor: 15000,
      metadata: { card_brand: 'visa' },
      receivedAt: '2026-12-10T10:00:05.000Z',
    });
  });

  it('answers 404 for an unknown id', async () => {
    expect((await fetch(`${baseUrl}/${randomUUID()}`)).status).toBe(404);
  });

  /** Sorts eventIds by their row id, descending: the tie-break order of the endpoint. */
  function byIdDesc(a: string, b: string): number {
    const ia = ids.get(a) ?? '';
    const ib = ids.get(b) ?? '';
    return ia < ib ? 1 : ia > ib ? -1 : 0;
  }
});
