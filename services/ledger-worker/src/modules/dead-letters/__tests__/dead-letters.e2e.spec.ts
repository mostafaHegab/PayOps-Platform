import {
  ConflictException,
  type INestApplication,
  NotFoundException,
  UnprocessableEntityException,
  ValidationPipe,
} from '@nestjs/common';
import { APP_PIPE } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { DeadLettersController } from '../dead-letters.controller';
import { DeadLettersService } from '../dead-letters.service';
import { FailedMessageStatus } from '../enums';

const ID = '3f0c2a8e-7b1d-4c55-9a51-0f6f1f7c2d10';

type Mocked<K extends keyof DeadLettersService> = jest.Mock<
  ReturnType<DeadLettersService[K]>,
  Parameters<DeadLettersService[K]>
>;

/** A typed jest.fn() for one method of DeadLettersService. */
const mockOf = <K extends keyof DeadLettersService>(): Mocked<K> =>
  jest.fn<ReturnType<DeadLettersService[K]>, Parameters<DeadLettersService[K]>>();

/**
 * The controller with the same global ValidationPipe as AppModule; the service is mocked.
 * The SQL and the requeue publish are covered by test/ledger.int-spec.ts.
 */
describe('/dead-letters (HTTP)', () => {
  let app: INestApplication;
  let baseUrl: string;
  const list = mockOf<'list'>();
  const stats = mockOf<'stats'>();
  const findById = mockOf<'findById'>();
  const requeue = mockOf<'requeue'>();
  const deleteOne = mockOf<'delete'>();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [DeadLettersController],
      providers: [
        {
          provide: DeadLettersService,
          useValue: { list, stats, findById, requeue, delete: deleteOne },
        },
        { provide: APP_PIPE, useValue: new ValidationPipe({ whitelist: true, transform: true }) },
      ],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    await app.listen(0);
    baseUrl = `${await app.getUrl()}/dead-letters`;
  });

  beforeEach(() => {
    for (const mock of [list, stats, findById, requeue, deleteOne]) mock.mockReset();
    list.mockResolvedValue({ items: [], nextCursor: null });
    requeue.mockResolvedValue({
      id: ID,
      status: FailedMessageStatus.Requeued,
      queue: 'ledger-worker.webhook-events',
    });
  });

  afterAll(() => app.close());

  it('passes the filters through', async () => {
    const res = await fetch(
      `${baseUrl}?status=pending&limit=5&messageId=mockpay:evt_1&deadLetteredFrom=2026-12-01T00:00:00Z`,
    );
    expect(res.status).toBe(200);
    expect(list).toHaveBeenCalledWith({
      status: 'pending',
      limit: 5,
      messageId: 'mockpay:evt_1',
      deadLetteredFrom: '2026-12-01T00:00:00Z',
    });
  });

  it('returns the statistics, not a dead letter with the id "stats"', async () => {
    const counts = { total: 3, pending: 1, requeued: 2 };
    stats.mockResolvedValue(counts);
    const res = await fetch(`${baseUrl}/stats?deadLetteredTo=2026-12-02T00:00:00Z`);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual(counts);
    expect(stats).toHaveBeenCalledWith({ deadLetteredTo: '2026-12-02T00:00:00Z' });
    expect(findById).not.toHaveBeenCalled();
  });

  it.each([
    ['status=done'],
    ['deadLetteredFrom=yesterday'],
    ['limit=0'],
    [`cursor=${'a'.repeat(65)}`],
  ])('rejects %s with 400', async (qs) => {
    expect((await fetch(`${baseUrl}?${qs}`)).status).toBe(400);
    expect(list).not.toHaveBeenCalled();
  });

  it('answers 400 for an id that is not a UUID, and passes 404 through', async () => {
    expect((await fetch(`${baseUrl}/abc`)).status).toBe(400);
    findById.mockRejectedValue(new NotFoundException());
    expect((await fetch(`${baseUrl}/${ID}`)).status).toBe(404);
  });

  it('deletes with 204, and passes 404 through', async () => {
    const remove = (id: string) => fetch(`${baseUrl}/${id}`, { method: 'DELETE' });
    deleteOne.mockResolvedValue();
    expect((await remove(ID)).status).toBe(204);
    expect(deleteOne).toHaveBeenCalledWith(ID);
    deleteOne.mockRejectedValue(new NotFoundException());
    expect((await remove(ID)).status).toBe(404);
    expect((await remove('abc')).status).toBe(400);
  });

  it('requeues with 202 and the correlation id', async () => {
    const res = await fetch(`${baseUrl}/${ID}/requeue`, {
      method: 'POST',
      headers: { 'x-correlation-id': 'corr-1' },
    });
    expect(res.status).toBe(202);
    await expect(res.json()).resolves.toMatchObject({ id: ID, status: 'requeued' });
    expect(requeue).toHaveBeenCalledWith(ID, expect.any(String));
  });

  it.each([
    [404, new NotFoundException()],
    [409, new ConflictException()],
    [422, new UnprocessableEntityException()],
  ])('passes %i from the service through', async (status, error) => {
    requeue.mockRejectedValue(error);
    expect((await fetch(`${baseUrl}/${ID}/requeue`, { method: 'POST' })).status).toBe(status);
  });
});
