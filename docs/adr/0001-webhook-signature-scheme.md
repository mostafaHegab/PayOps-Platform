# ADR 0001: Webhook signature scheme

- Status: Accepted
- Date: 2026-12-05
- Applies to: `services/webhook-api` (`POST /webhooks/:provider`)

## Context

Payment providers notify us of transaction state changes by webhook. Anyone who knows the URL can POST to it, so we must prove that each request:

1. comes from a party holding the shared secret (authenticity),
2. carries the values the provider sent (integrity).

Deliveries are at-least-once, so the same event can legitimately arrive more than once. Duplicate _processing_ is handled by deduplicating on `(provider, event_id)`. This ADR covers proving the request is genuine; replayed requests are handled by that deduplication (see Consequences).

## Decision

### Header

```
X-Payment-Signature: 3f1c0a9d4e2b...(64 hex chars)
```

The value is only the signature: lowercase hex of an HMAC-SHA256 (64 characters). Uppercase hex is accepted.

### Signed content

A colon-joined string of body fields, in this exact order:

```
<merchant_id>:<transaction_id>:<operation>:<status>:<amount_minor>:<currency>:<merchant_order_id>:<event_id>

signature = hex( HMAC_SHA256(secret, signed_string) )
```

Example body and its signed string:

```json
{
  "merchant_id": "mrc_1001",
  "transaction_id": "txn_8842100391",
  "operation": "purchase",
  "status": "succeeded",
  "amount_minor": 15000,
  "currency": "USD",
  "merchant_order_id": "ORD-2026-000123",
  "event_id": "evt_01JF3Z8Q2M7X",
  "occurred_at": "2026-12-05T10:15:30Z",
  "metadata": { "card_brand": "visa" }
}
```

```
mrc_1001:txn_8842100391:purchase:succeeded:15000:USD:ORD-2026-000123:evt_01JF3Z8Q2M7X
```

Test vector (implementations on either side should reproduce this exactly):

```
secret         test_secret_do_not_use_0123456789
signed string  mrc_1001:txn_8842100391:purchase:succeeded:15000:USD:ORD-2026-000123:evt_01JF3Z8Q2M7X
signature      a7132561eec7df82efd1ee8c92512a2ad103d7ce47f7fe04b463a2161d8cf9ae
```

Formatting rules, so both sides produce byte-identical strings:

- Strings are used as sent (UTF-8), no trimming or case changes. All signed fields are required.
- `amount_minor` is a JSON integer, written in plain decimal (`15000`, never `15000.0` or `1.5e4`).
- **No signed string field may contain `:`.** Without this rule, `merchant_id="a:b", transaction_id="c"` and `merchant_id="a", transaction_id="b:c"` would produce the same signed string, so one could be passed off as the other.

Why these fields beyond the ones that describe the payment:

- `currency`: the system only handles USD today, so any other value is rejected. It stays in the body and the signed string because money always carries an explicit currency (CLAUDE.md domain rules), and adding a second currency later then won't change the signature format.
- `event_id`: it's the deduplication key, and with no timestamp it is the only replay protection. If it weren't signed, a replayed request could change it to get processed again.

### Verification rules

1. `X-Payment-Signature` present, exactly 64 hex characters.
2. Every signed field present with the right type and no `:`. Otherwise the signature can't be checked and the request is rejected.
3. Recompute the HMAC with each configured secret (`WEBHOOK_SIGNING_SECRET`, plus `WEBHOOK_SIGNING_SECRET_PREVIOUS` during a rotation) and compare using a **constant-time** comparison (`crypto.timingSafeEqual`).
4. Any failure returns **401** with the same generic body. The specific reason is logged server-side only, so the response doesn't help an attacker probe the scheme.

Verification runs in a Nest guard, before the body is validated (400) or used.

### Body

JSON, snake_case. Signed: the eight fields above. Unsigned: `occurred_at` (ISO 8601) and `metadata` (any object). Unknown top-level fields are accepted and ignored, because providers add fields over time.

`operation` is one of `purchase`, `authorize`, `capture`, `refund`, `void`, `chargeback`. `status` is one of `pending`, `succeeded`, `failed`.

## Consequences

- **Unsigned fields are not trustworthy.** `occurred_at`, `metadata` and any unknown field can be changed by an attacker without breaking the signature. Nothing that affects money or state may be taken from them; they are informational only. A field becomes trustworthy only by adding it to the signed string, which is a breaking change for the provider.
- The signature covers values, not bytes, so the raw body is not needed for verification. Formatting differences (whitespace, key order) don't matter.
- **Signatures never expire.** There is no timestamp, so a captured request stays valid forever and can be re-sent at any time. This deviates from PRD 1's 5-minute timestamp window. It is safe only because of two requirements on the processing side:
  - **Deduplication on `(provider, event_id)` is mandatory and permanent.** A replayed request carries an `event_id` that was already processed and is dropped. Deduplication records must never expire or be purged; if they are, old events can be replayed and processed again.
  - **Status changes must never go backwards.** A replayed `pending` event for a transaction that is already `succeeded` must not move it back, even if its `event_id` is somehow new to us.
- Without a timestamp, a retry of the same event produces the same signature. That's expected: it's the same event.
- One secret is shared by all providers for now. Per-provider secrets (looked up by `:provider`) are the next step before onboarding a second provider.
- Rotation without downtime: set the new secret as `WEBHOOK_SIGNING_SECRET`, move the old one to `WEBHOOK_SIGNING_SECRET_PREVIOUS`, let the provider switch, then remove the previous secret.
