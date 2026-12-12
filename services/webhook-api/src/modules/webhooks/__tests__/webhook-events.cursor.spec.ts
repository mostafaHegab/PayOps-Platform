import { BadRequestException } from '@nestjs/common';
import { decodeCursor, encodeCursor } from '../webhook-events.service';

describe('webhook event cursors', () => {
  const id = '3f0c2a8e-7b1d-4c55-9a51-0f6f1f7c2d10';

  it('round-trips an id', () => {
    expect(decodeCursor(encodeCursor(id))).toBe(id);
  });

  it('is URL-safe (no +, / or =)', () => {
    expect(encodeCursor(id)).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it.each([
    ['not base64 of a UUID', 'abc'],
    ['a raw UUID (not encoded)', id],
    ['a SQL fragment', Buffer.from("x' OR '1'='1").toString('base64url')],
    ['empty after decoding', ''],
  ])('rejects %s', (_label, cursor) => {
    expect(() => decodeCursor(cursor)).toThrow(BadRequestException);
  });
});
