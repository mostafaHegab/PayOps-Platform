import asyncio
import json
import uuid
from types import SimpleNamespace
from typing import cast

import httpx2
import pydantic
import pytest
from anthropic import AsyncAnthropic
from anthropic.lib._parse._transform import transform_schema

from app.config import Settings
from app.copilot import Copilot, ModelOutputError
from app.dead_letters.classification import DeadLetterClassification
from app.dead_letters.classifier import (
    CLASSIFY_SYSTEM_PROMPT,
    CLASSIFY_TASK,
    DeadLetterClassifier,
    DeadLetterNotFoundError,
)
from app.dead_letters.client import DeadLetterRecord, LedgerWorkerClient

VALID = {
    "category": "database_unavailable",
    "action": "requeue",
    "confidence": "medium",
    "summary": "All five deliveries failed with a transient error; Postgres was likely down.",
}

# ---- The classification type -----------------------------------------------------------------


def test_the_sdk_can_send_the_schema() -> None:
    # What messages.parse() does with output_format (private: a change there should fail here,
    # not at the first real call).
    schema = transform_schema(DeadLetterClassification)

    assert schema["additionalProperties"] is False
    assert set(schema["required"]) == {"category", "action", "confidence", "summary"}
    assert schema["properties"]["category"]["enum"][0] == "invalid_payload"


@pytest.mark.parametrize(
    "change",
    [
        {"category": "network"},
        {"action": "retry"},
        {"confidence": "certain"},
        {"summary": "x" * 301},
        {"summary": "   "},
        {"extra": "field"},
    ],
    ids=["unknown category", "unknown action", "unknown confidence", "too long", "blank", "extra"],
)
def test_anything_outside_the_schema_fails_validation(change: dict[str, str]) -> None:
    with pytest.raises(pydantic.ValidationError):
        DeadLetterClassification.model_validate_json(json.dumps({**VALID, **change}))


# ---- Copilot.structured ----------------------------------------------------------------------


class FakeParse:
    def __init__(self, response: SimpleNamespace | Exception) -> None:
        self.response = response
        self.calls: list[dict[str, object]] = []

    async def parse(self, **kwargs: object) -> SimpleNamespace:
        self.calls.append(kwargs)
        if isinstance(self.response, Exception):
            raise self.response
        return self.response


def _copilot(response: SimpleNamespace | Exception) -> tuple[Copilot, FakeParse]:
    messages = FakeParse(response)
    copilot = Copilot(cast(AsyncAnthropic, SimpleNamespace(messages=messages)), Settings())
    return copilot, messages


def _classify(copilot: Copilot) -> DeadLetterClassification:
    return asyncio.run(copilot.structured("sys", "data", DeadLetterClassification, 12))


def test_structured_sends_the_type_and_its_own_timeout() -> None:
    answer = DeadLetterClassification.model_validate(VALID)
    copilot, messages = _copilot(SimpleNamespace(stop_reason="end_turn", parsed_output=answer))

    assert _classify(copilot) == answer
    call = messages.calls[0]
    assert call["output_format"] is DeadLetterClassification
    assert call["system"] == "sys"
    assert call["messages"] == [{"role": "user", "content": "data"}]
    assert call["timeout"] == 12
    assert call["output_config"] == {"effort": "low"}


@pytest.mark.parametrize(
    "response",
    [
        SimpleNamespace(stop_reason="refusal", parsed_output=None),
        SimpleNamespace(stop_reason="max_tokens", parsed_output=None),
        SimpleNamespace(stop_reason="end_turn", parsed_output=None),
    ],
    ids=["refused", "cut off", "no answer"],
)
def test_structured_rejects_an_answer_that_is_not_a_result(response: SimpleNamespace) -> None:
    copilot, _ = _copilot(response)

    with pytest.raises(ModelOutputError):
        _classify(copilot)


def test_structured_turns_a_validation_failure_into_a_model_output_error() -> None:
    try:
        DeadLetterClassification.model_validate({**VALID, "summary": "x" * 301})
    except pydantic.ValidationError as error:
        invalid = error
    copilot, _ = _copilot(invalid)

    with pytest.raises(ModelOutputError):
        _classify(copilot)


# ---- DeadLetterClassifier --------------------------------------------------------------------


class FakeLedgerWorker:
    def __init__(self, record: DeadLetterRecord | None) -> None:
        self.record = record

    async def get_dead_letter(self, dead_letter_id: uuid.UUID) -> DeadLetterRecord | None:
        return self.record


class FakeCopilot:
    def __init__(self) -> None:
        self.calls: list[tuple[str, str, type, float]] = []

    async def structured(
        self, system: str, content: str, output: type, timeout_seconds: float
    ) -> DeadLetterClassification:
        self.calls.append((system, content, output, timeout_seconds))
        return DeadLetterClassification.model_validate(VALID)


def _classifier(record: DeadLetterRecord | None) -> tuple[DeadLetterClassifier, FakeCopilot]:
    copilot = FakeCopilot()
    classifier = DeadLetterClassifier(
        cast(LedgerWorkerClient, FakeLedgerWorker(record)),
        cast(Copilot, copilot),
        Settings(anthropic_classify_timeout_seconds=12),
    )
    return classifier, copilot


def test_classify_sends_only_the_facts_as_tagged_data() -> None:
    record = DeadLetterRecord(
        id=uuid.uuid4(),
        sourceQueue="ledger-worker.webhook-events",
        reason="retries-exhausted",
        attempts=5,
        body=json.dumps({"provider": "mockpay", "merchantOrderId": "card 4111111111111111"}),
    )
    classifier, copilot = _classifier(record)

    result = asyncio.run(classifier.classify(record.id))

    assert result.category == "database_unavailable"
    system, content, output, timeout = copilot.calls[0]
    assert system == CLASSIFY_SYSTEM_PROMPT
    assert output is DeadLetterClassification
    assert timeout == 12
    # The data in tags first, then the task.
    assert content.startswith("<dead_letter>\n")
    assert content.endswith(f"\n</dead_letter>\n\n{CLASSIFY_TASK}")
    assert '"reason": "retries-exhausted"' in content
    assert "4111" not in content


def test_classify_asks_for_an_arabic_summary() -> None:
    record = DeadLetterRecord(
        id=uuid.uuid4(), sourceQueue="q", reason="rejected", attempts=None, body="x"
    )
    classifier, copilot = _classifier(record)

    asyncio.run(classifier.classify(record.id, "ar"))

    task = copilot.calls[0][1].split("</dead_letter>")[1]
    assert task.startswith(f"\n\n{CLASSIFY_TASK} Write the summary in Arabic")
    assert "السجل المالي" in task


def test_an_unknown_dead_letter_does_not_call_the_model() -> None:
    classifier, copilot = _classifier(None)

    with pytest.raises(DeadLetterNotFoundError):
        asyncio.run(classifier.classify(uuid.uuid4()))
    assert copilot.calls == []


# ---- Through the real SDK, without the network ------------------------------------------------


def _api_message(text: str, stop_reason: str = "end_turn") -> dict[str, object]:
    """A Messages API response body, as the API sends it."""
    return {
        "id": "msg_01",
        "type": "message",
        "role": "assistant",
        "model": "claude-opus-5-5",
        "content": [{"type": "text", "text": text}],
        "stop_reason": stop_reason,
        "stop_sequence": None,
        "usage": {"input_tokens": 400, "output_tokens": 60},
    }


def _real_sdk(answer: dict[str, object]) -> tuple[Copilot, list[httpx2.Request]]:
    """A Copilot whose real AsyncAnthropic client talks to a mock transport."""
    sent: list[httpx2.Request] = []

    def handler(request: httpx2.Request) -> httpx2.Response:
        sent.append(request)
        return httpx2.Response(200, json=answer)

    client = AsyncAnthropic(
        api_key="test",
        max_retries=0,
        http_client=httpx2.AsyncClient(transport=httpx2.MockTransport(handler)),
    )
    return Copilot(client, Settings()), sent


def test_the_real_sdk_sends_the_schema_with_the_effort_and_validates_the_answer() -> None:
    copilot, sent = _real_sdk(_api_message(json.dumps(VALID)))

    result = _classify(copilot)

    assert result == DeadLetterClassification.model_validate(VALID)
    request = json.loads(sent[0].content)
    # output_format and output_config are merged into one output_config.
    assert request["output_config"]["effort"] == "low"
    assert request["output_config"]["format"]["type"] == "json_schema"
    assert request["output_config"]["format"]["schema"]["additionalProperties"] is False
    assert request["system"] == "sys"


def test_the_real_sdk_rejects_an_answer_that_breaks_a_rule_the_schema_cannot_carry() -> None:
    # Valid JSON of the right shape, but the summary is too long: only Pydantic catches it.
    copilot, _ = _real_sdk(_api_message(json.dumps({**VALID, "summary": "x" * 301})))

    with pytest.raises(ModelOutputError):
        _classify(copilot)
