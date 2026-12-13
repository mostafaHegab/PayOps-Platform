import { BadRequestException } from '@nestjs/common';
import { isUUID } from 'class-validator';

/**
 * Turns a row id into an opaque page cursor for keyset pagination. Opaque so clients treat
 * it as a token, not an id they build themselves, and so its contents can change later
 * without an API change. Exported from the package root.
 *
 * @param id `id` (UUID) of the last row on the page.
 * @returns base64url string, safe in a query string without escaping.
 */
export function encodeCursor(id: string): string {
  return Buffer.from(id, 'utf8').toString('base64url');
}

/**
 * Reverses encodeCursor. Decoding never fails by itself: Node's base64url decoder skips
 * characters outside the alphabet instead of throwing, so any string decodes to something.
 * The UUID check is the actual validation, and it also keeps arbitrary client input out of
 * the keyset query.
 *
 * @param cursor Value of the `cursor` query parameter.
 * @returns The row id it points at.
 * @throws BadRequestException when the cursor doesn't decode to a UUID.
 */
export function decodeCursor(cursor: string): string {
  const id = Buffer.from(cursor, 'base64url').toString('utf8');
  if (!isUUID(id)) {
    throw new BadRequestException('Invalid cursor');
  }
  return id;
}
