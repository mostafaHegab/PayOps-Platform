import {
  buildSignedString,
  extractSignedFields,
  type SignedFields,
  signWebhook,
  verifySignature,
} from '../webhook-signature';

// Test vector from docs/adr/0001-webhook-signature-scheme.md. If these fail, the code and the
// provider contract have drifted apart.
const ADR_SECRET = 'test_secret_do_not_use_0123456789';
const ADR_BODY = {
  merchant_id: 'mrc_1001',
  transaction_id: 'txn_8842100391',
  operation: 'purchase',
  status: 'succeeded',
  amount_minor: 15000,
  currency: 'USD',
  merchant_order_id: 'ORD-2026-000123',
  event_id: 'evt_01JF3Z8Q2M7X',
  occurred_at: '2026-12-05T10:15:30Z',
  metadata: { card_brand: 'visa' },
};
const ADR_SIGNED_STRING =
  'mrc_1001:txn_8842100391:purchase:succeeded:15000:USD:ORD-2026-000123:evt_01JF3Z8Q2M7X';
const ADR_SIGNATURE = 'a7132561eec7df82efd1ee8c92512a2ad103d7ce47f7fe04b463a2161d8cf9ae';

const fields = (body: unknown): SignedFields => {
  const f = extractSignedFields(body);
  if (!f) throw new Error('fixture is not signable');
  return f;
};

describe('ADR 0001 test vector', () => {
  it('builds the documented signed string', () => {
    expect(buildSignedString(fields(ADR_BODY))).toBe(ADR_SIGNED_STRING);
  });

  it('produces the documented signature', () => {
    expect(signWebhook(ADR_SECRET, fields(ADR_BODY))).toBe(ADR_SIGNATURE);
  });

  it('verifies the documented signature', () => {
    expect(
      verifySignature({ header: ADR_SIGNATURE, body: ADR_BODY, secrets: [ADR_SECRET] }),
    ).toEqual({ ok: true });
  });
});

describe('extractSignedFields', () => {
  const SIGNED_KEYS = [
    'merchant_id',
    'transaction_id',
    'operation',
    'status',
    'amount_minor',
    'currency',
    'merchant_order_id',
    'event_id',
  ] as const;

  it.each(SIGNED_KEYS)('rejects a body without %s', (key) => {
    const body: Record<string, unknown> = { ...ADR_BODY };
    delete body[key];
    expect(extractSignedFields(body)).toBeNull();
  });

  it.each(SIGNED_KEYS.filter((k) => k !== 'amount_minor'))(
    'rejects %s containing ":" (would make the signed string ambiguous)',
    (key) => {
      expect(extractSignedFields({ ...ADR_BODY, [key]: 'a:b' })).toBeNull();
    },
  );

  it('rejects empty and over-long strings', () => {
    expect(extractSignedFields({ ...ADR_BODY, merchant_id: '' })).toBeNull();
    expect(extractSignedFields({ ...ADR_BODY, merchant_id: 'x'.repeat(129) })).toBeNull();
  });

  it.each([
    ['a decimal', 150.5],
    ['a negative', -1],
    ['a numeric string', '15000'],
    ['beyond MAX_SAFE_INTEGER', Number.MAX_SAFE_INTEGER + 1],
  ])('rejects amount_minor as %s', (_label, amount) => {
    expect(extractSignedFields({ ...ADR_BODY, amount_minor: amount })).toBeNull();
  });

  it('writes integers in plain decimal (15000.0 in JSON parses to 15000)', () => {
    const parsed = JSON.parse('{"amount_minor": 15000.0}') as { amount_minor: number };
    const f = fields({ ...ADR_BODY, amount_minor: parsed.amount_minor });
    expect(buildSignedString(f)).toBe(ADR_SIGNED_STRING);
  });

  it.each([null, [], 'string', 42])('rejects a non-object body (%p)', (body) => {
    expect(extractSignedFields(body)).toBeNull();
  });
});

describe('verifySignature', () => {
  const verify = (header: string | undefined, body: unknown = ADR_BODY, secrets = [ADR_SECRET]) =>
    verifySignature({ header, body, secrets });

  it('rejects a missing header', () => {
    expect(verify(undefined)).toEqual({ ok: false, reason: 'missing_header' });
    expect(verify('')).toEqual({ ok: false, reason: 'missing_header' });
  });

  it.each([
    ['too short', ADR_SIGNATURE.slice(1)],
    ['too long', `${ADR_SIGNATURE}0`],
    ['not hex', 'z'.repeat(64)],
    ['two headers joined by Node', `${ADR_SIGNATURE}, ${ADR_SIGNATURE}`],
    ['a prefixed scheme', `sha256=${ADR_SIGNATURE}`],
  ])('rejects a malformed header: %s', (_label, header) => {
    expect(verify(header)).toEqual({ ok: false, reason: 'malformed_header' });
  });

  it('accepts uppercase hex', () => {
    expect(verify(ADR_SIGNATURE.toUpperCase())).toEqual({ ok: true });
  });

  it('rejects an unsignable body before computing anything', () => {
    expect(verify(ADR_SIGNATURE, { ...ADR_BODY, currency: undefined })).toEqual({
      ok: false,
      reason: 'malformed_payload',
    });
  });

  it.each([
    ['amount_minor', 1500000],
    ['status', 'failed'],
    ['merchant_id', 'mrc_9999'],
    ['event_id', 'evt_REPLAYED'],
    ['currency', 'EUR'],
  ])('rejects a body whose signed %s was changed', (key, value) => {
    expect(verify(ADR_SIGNATURE, { ...ADR_BODY, [key]: value })).toEqual({
      ok: false,
      reason: 'no_matching_signature',
    });
  });

  it('rejects a signature made with another secret', () => {
    const forged = signWebhook('attacker_secret_0123456789abcdef', fields(ADR_BODY));
    expect(verify(forged)).toEqual({ ok: false, reason: 'no_matching_signature' });
  });

  it('accepts the previous secret during a rotation', () => {
    expect(verify(ADR_SIGNATURE, ADR_BODY, ['new_secret_0123456789abcdef', ADR_SECRET])).toEqual({
      ok: true,
    });
  });

  it('does not protect unsigned fields (ADR 0001, Consequences)', () => {
    // Documents the trade-off: these may be changed freely, so they must stay informational.
    const tampered = { ...ADR_BODY, occurred_at: '1999-01-01T00:00:00Z', metadata: { x: 1 } };
    expect(verify(ADR_SIGNATURE, tampered)).toEqual({ ok: true });
  });

  it('ignores key order and whitespace (values are signed, not bytes)', () => {
    const reordered = JSON.parse(
      '{ "event_id":"evt_01JF3Z8Q2M7X",  "currency":"USD", "amount_minor":15000, ' +
        '"merchant_order_id":"ORD-2026-000123", "status":"succeeded", "operation":"purchase", ' +
        '"transaction_id":"txn_8842100391", "merchant_id":"mrc_1001" }',
    ) as unknown;
    expect(verify(ADR_SIGNATURE, reordered)).toEqual({ ok: true });
  });
});
