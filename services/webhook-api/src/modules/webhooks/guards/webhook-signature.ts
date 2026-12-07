import { createHmac, timingSafeEqual } from 'node:crypto';

// Scheme: docs/adr/0001-webhook-signature-scheme.md
//   X-Payment-Signature: <hex HMAC-SHA256>
//   signed string: merchant_id:transaction_id:operation:status:amount_minor:currency:
//                  merchant_order_id:event_id

export const SIGNATURE_HEADER = 'x-payment-signature'; // Node lower-cases header names

const SIGNATURE = /^[0-9a-fA-F]{64}$/; // SHA-256 = 32 bytes = 64 hex chars
const MAX_FIELD_LENGTH = 128;

/** Signed fields in signing order. The order is part of the contract with providers. */
const SIGNED_STRING_FIELDS = [
  'merchant_id',
  'transaction_id',
  'operation',
  'status',
  'amount_minor',
  'currency',
  'merchant_order_id',
  'event_id',
] as const;

type SignedField = (typeof SIGNED_STRING_FIELDS)[number];
export type SignedFields = Record<Exclude<SignedField, 'amount_minor'>, string> & {
  amount_minor: number;
};

export type SignatureFailure =
  'missing_header' | 'malformed_header' | 'malformed_payload' | 'no_matching_signature';

export type VerifyResult = { ok: true } | { ok: false; reason: SignatureFailure };

/**
 * Signed strings must be non-empty, bounded and free of ':'. The ':' rule makes the joined
 * string unambiguous: otherwise "a:b"+"c" and "a"+"b:c" would produce the same signature.
 */
function isSignableString(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= MAX_FIELD_LENGTH &&
    !value.includes(':')
  );
}

/**
 * Pulls the signed fields out of the parsed JSON body, or returns null if any is missing or
 * has the wrong type. Runs in the guard, before ValidationPipe, so it can't assume a valid DTO.
 */
export function extractSignedFields(body: unknown): SignedFields | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;

  // JSON numbers are doubles: integers above 2^53 - 1 can't be represented exactly, so the
  // value we'd sign could differ from what the provider signed. Reject instead.
  const amount = b['amount_minor'];
  if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount < 0) return null;

  const fields: Record<string, unknown> = { amount_minor: amount };
  for (const key of SIGNED_STRING_FIELDS) {
    if (key === 'amount_minor') continue;
    if (!isSignableString(b[key])) return null;
    fields[key] = b[key];
  }
  return fields as SignedFields;
}

/** The exact string both sides sign. String(int) is plain decimal: no ".0", no exponent. */
export function buildSignedString(fields: SignedFields): string {
  return SIGNED_STRING_FIELDS.map((key) => String(fields[key])).join(':');
}

/**
 * HMAC-SHA256 of the signed string (ADR 0001).
 * @param secret Shared signing secret.
 * @param fields The signed body fields.
 * @returns The raw 32-byte digest (hex-encode it for the header).
 */
export function computeSignature(secret: string, fields: SignedFields): Buffer {
  return createHmac('sha256', secret).update(buildSignedString(fields), 'utf8').digest();
}

/** Header value for a body. Used by tests and tools that send signed test webhooks. */
export function signWebhook(secret: string, fields: SignedFields): string {
  return computeSignature(secret, fields).toString('hex');
}

export interface VerifyOptions {
  header: string | undefined;
  body: unknown;
  secrets: readonly string[];
}

/**
 * Checks an X-Payment-Signature header against the body, trying each secret in turn (the
 * previous secret is accepted during a rotation). Comparison is constant-time.
 * @param options.header Raw header value (64 hex characters expected).
 * @param options.body Parsed JSON body; not yet validated.
 * @param options.secrets Secrets to try, current first.
 * @returns `{ ok: true }`, or `{ ok: false, reason }` for logging (never sent to the client).
 */
export function verifySignature({ header, body, secrets }: VerifyOptions): VerifyResult {
  if (!header) return { ok: false, reason: 'missing_header' };
  if (!SIGNATURE.test(header)) return { ok: false, reason: 'malformed_header' };

  const fields = extractSignedFields(body);
  if (!fields) return { ok: false, reason: 'malformed_payload' };

  const received = Buffer.from(header, 'hex'); // exactly 32 bytes, guaranteed by SIGNATURE
  for (const secret of secrets) {
    // timingSafeEqual takes the same time however many leading bytes match, so response
    // timing can't be used to guess a valid signature byte by byte. Both buffers are 32
    // bytes (it throws on a length mismatch).
    if (timingSafeEqual(computeSignature(secret, fields), received)) return { ok: true };
  }
  return { ok: false, reason: 'no_matching_signature' };
}
