import { deadLetterFields, toJson } from '../dead-letters.consumer';

const UUID = '3f0c2a8e-7b1d-4c55-9a51-0f6f1f7c2d10';

describe('deadLetterFields', () => {
  it('reads the headers this service sets when it dead-letters a message', () => {
    expect(
      deadLetterFields({
        'x-dead-letter-id': UUID,
        'x-dead-letter-reason': 'retries-exhausted',
        'x-last-error': 'Error: db down',
        'x-retry-attempt': 5,
      }),
    ).toEqual({
      id: UUID,
      reason: 'retries-exhausted',
      lastError: 'Error: db down',
      attempts: 5,
    });
  });

  it("falls back to RabbitMQ's reason and a new id for a message the broker dead-lettered", () => {
    const fields = deadLetterFields({ 'x-first-death-reason': 'rejected' });
    expect(fields).toMatchObject({ reason: 'rejected', lastError: null, attempts: null });
    expect(fields.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('ignores header values of the wrong type or shape', () => {
    const fields = deadLetterFields({
      'x-dead-letter-id': 'not-a-uuid',
      'x-dead-letter-reason': 42,
      'x-last-error': { nested: true },
      'x-retry-attempt': '5',
    });
    expect(fields.id).not.toBe('not-a-uuid');
    expect(fields).toMatchObject({ reason: 'unknown', lastError: null, attempts: null });
  });

  it('caps the lengths to the columns', () => {
    const fields = deadLetterFields({
      'x-dead-letter-reason': 'r'.repeat(100),
      'x-last-error': 'e'.repeat(500),
    });
    expect(fields.reason).toHaveLength(64);
    expect(fields.lastError).toHaveLength(300);
  });
});

describe('toJson', () => {
  it('turns Buffers and nested values into plain JSON', () => {
    expect(toJson({ a: 1, b: Buffer.from('x'), c: [{ d: 'e' }] })).toEqual({
      a: 1,
      b: { type: 'Buffer', data: [120] },
      c: [{ d: 'e' }],
    });
  });

  it('returns an empty object for headers that cannot be serialised', () => {
    expect(toJson({ big: 1n })).toEqual({});
  });
});
