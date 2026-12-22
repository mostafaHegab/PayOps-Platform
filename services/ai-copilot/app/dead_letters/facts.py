"""What the model may know about a dead letter: an allowlist of fields that can't hold free text.

CLAUDE.md: card numbers, IBANs and emails are masked before any text goes to an external model.
Instead of masking, nothing that could contain them is sent. lastError, the headers and the raw
body are never sent. From the body, only a few webhook fields are taken, and only when each
value matches a strict pattern (a short lowercase token, a currency code, an integer), so
neither personal data nor instructions can reach the model through them. A value that doesn't
match is reported as invalid by field name, without the value.
"""

import json
import re
from typing import Any

from pydantic import BaseModel

from app.dead_letters.client import DeadLetterRecord

# Short identifiers: provider names, operations, statuses, queue names, reasons. Lowercase
# letters and _ . - only, no digits: none of these needs one, and without digits, "@" and
# capitals no card number, IBAN or email can match.
_TOKEN = re.compile(r"[a-z][a-z_.-]{0,63}")
_CURRENCY = re.compile(r"[A-Z]{3}")
# Larger than any real amount in minor units; an integer outside it is reported as invalid.
_MAX_AMOUNT_MINOR = 10**15

# The body fields taken, and the patterns their values must match.
_TOKEN_FIELDS = ("provider", "operation", "status")
# The other fields of a webhook event message (WebhookEventMessage in @payops/common): only
# whether each one is present is reported, never its value (ids and free text).
_PRESENCE_FIELDS = (
    "eventId",
    "merchantId",
    "transactionId",
    "merchantOrderId",
    "occurredAt",
    "receivedAt",
)


class BodyFacts(BaseModel):
    """What is known about the body, without its text."""

    is_json_object: bool
    provider: str | None = None
    operation: str | None = None
    status: str | None = None
    amount_minor: int | None = None
    currency: str | None = None
    # Expected fields that are absent, and present ones whose value is not of the expected
    # kind. Field names only.
    missing_fields: list[str] = []
    invalid_fields: list[str] = []


class DeadLetterFacts(BaseModel):
    """Everything the model is told about one dead letter."""

    source_queue: str | None
    reason: str | None
    attempts: int | None
    body: BodyFacts


def facts_of(record: DeadLetterRecord) -> DeadLetterFacts:
    """Reduce a dead letter to the allowlisted facts.

    :param record: The dead letter as ledger-worker returned it.
    :returns: The facts; values that don't match their pattern are left out (None).
    """
    return DeadLetterFacts(
        source_queue=_token(record.sourceQueue),
        reason=_token(record.reason),
        attempts=record.attempts,
        body=_body_facts(record.body),
    )


def _body_facts(body: str) -> BodyFacts:
    try:
        parsed: Any = json.loads(body)
    except ValueError:
        return BodyFacts(is_json_object=False)
    if not isinstance(parsed, dict):
        return BodyFacts(is_json_object=False)

    facts = BodyFacts(is_json_object=True)
    for field in _TOKEN_FIELDS:
        if field not in parsed:
            facts.missing_fields.append(field)
        elif (value := _token(parsed[field])) is None:
            facts.invalid_fields.append(field)
        else:
            setattr(facts, field, value)

    amount = parsed.get("amountMinor")
    if "amountMinor" not in parsed:
        facts.missing_fields.append("amountMinor")
    # bool is an int in Python; true is not an amount.
    elif (
        isinstance(amount, int)
        and not isinstance(amount, bool)
        and abs(amount) <= _MAX_AMOUNT_MINOR
    ):
        facts.amount_minor = amount
    else:
        facts.invalid_fields.append("amountMinor")

    currency = parsed.get("currency")
    if "currency" not in parsed:
        facts.missing_fields.append("currency")
    elif isinstance(currency, str) and _CURRENCY.fullmatch(currency):
        facts.currency = currency
    else:
        facts.invalid_fields.append("currency")

    facts.missing_fields.extend(field for field in _PRESENCE_FIELDS if field not in parsed)
    return facts


def _token(value: object) -> str | None:
    """The value if it is a short lowercase token, else None."""
    return value if isinstance(value, str) and _TOKEN.fullmatch(value) else None
