import asyncio
from types import SimpleNamespace
from typing import cast

import anthropic
import httpx2
import pytest
from anthropic import AsyncAnthropic, omit

from app.config import Settings
from app.copilot import TITLE_MAX_LENGTH, TITLE_SYSTEM_PROMPT, Copilot


class FakeMessages:
    """Records the create() arguments and returns a canned response."""

    def __init__(self, response: SimpleNamespace) -> None:
        self.response = response
        self.calls: list[dict[str, object]] = []

    async def create(self, **kwargs: object) -> SimpleNamespace:
        self.calls.append(kwargs)
        return self.response


def _copilot(*blocks: SimpleNamespace) -> tuple[Copilot, FakeMessages]:
    messages = FakeMessages(SimpleNamespace(content=list(blocks)))
    fake_client = SimpleNamespace(messages=messages)
    settings = Settings(anthropic_model="claude-opus-5-5", anthropic_max_tokens=1000)
    return Copilot(cast(AsyncAnthropic, fake_client), settings), messages


def test_sends_the_message_with_the_configured_model() -> None:
    copilot, messages = _copilot(SimpleNamespace(type="text", text="ok"))

    asyncio.run(copilot.answer([], "What is the capital of France?"))

    call = messages.calls[0]
    assert call["model"] == "claude-opus-5-5"
    assert call["max_tokens"] == 1000
    assert call["messages"] == [{"role": "user", "content": "What is the capital of France?"}]
    assert "system" not in call or call["system"] is omit


def test_sends_the_history_before_the_new_message() -> None:
    copilot, messages = _copilot(SimpleNamespace(type="text", text="ok"))

    asyncio.run(
        copilot.answer([("user", "Capital of France?"), ("assistant", "Paris.")], "And Spain?")
    )

    assert messages.calls[0]["messages"] == [
        {"role": "user", "content": "Capital of France?"},
        {"role": "assistant", "content": "Paris."},
        {"role": "user", "content": "And Spain?"},
    ]


def test_title_wraps_the_message_as_data() -> None:
    copilot, messages = _copilot(SimpleNamespace(type="text", text="Card decline codes"))

    assert asyncio.run(copilot.title("What does code 51 mean?")) == "Card decline codes"

    call = messages.calls[0]
    assert call["system"] == TITLE_SYSTEM_PROMPT
    assert call["messages"] == [
        {"role": "user", "content": "<message>\nWhat does code 51 mean?\n</message>"}
    ]


@pytest.mark.parametrize(
    ("text", "title"),
    [
        ('"Card decline codes."', "Card decline codes"),
        ("**Refund timing**\nSome explanation", "Refund timing"),
        ("x" * 200, "x" * TITLE_MAX_LENGTH),
        ("", ""),
    ],
    ids=["quotes and period", "first line only", "too long", "empty"],
)
def test_title_is_cleaned(text: str, title: str) -> None:
    copilot, _ = _copilot(SimpleNamespace(type="text", text=text))

    assert asyncio.run(copilot.title("hi")) == title


def test_returns_only_the_text_blocks() -> None:
    copilot, _ = _copilot(
        SimpleNamespace(type="thinking", thinking=""),
        SimpleNamespace(type="text", text="Paris"),
        SimpleNamespace(type="text", text=" is the capital."),
    )

    assert asyncio.run(copilot.answer([], "hi")) == "Paris is the capital."


class FakeModels:
    """models.retrieve(): returns, raises `error`, or takes `delay` seconds."""

    def __init__(self, error: Exception | None = None, delay: float = 0) -> None:
        self.error = error
        self.delay = delay
        self.retrieved: list[str] = []

    async def retrieve(self, model_id: str) -> SimpleNamespace:
        self.retrieved.append(model_id)
        await asyncio.sleep(self.delay)
        if self.error is not None:
            raise self.error
        return SimpleNamespace(id=model_id)


def _copilot_with_models(models: FakeModels) -> Copilot:
    fake_client = SimpleNamespace(models=models)
    settings = Settings(anthropic_model="claude-opus-5-5")
    return Copilot(cast(AsyncAnthropic, fake_client), settings)


def test_reachable_when_the_model_lookup_succeeds() -> None:
    models = FakeModels()

    assert asyncio.run(_copilot_with_models(models).is_reachable()) is True
    assert models.retrieved == ["claude-opus-5-5"]


@pytest.mark.parametrize(
    "error",
    [
        anthropic.AuthenticationError(
            "invalid key",
            response=httpx2.Response(401, request=httpx2.Request("GET", "https://x")),
            body=None,
        ),
        anthropic.APIConnectionError(request=httpx2.Request("GET", "https://x")),
        anthropic.CredentialsError("no credentials"),
    ],
    ids=["bad key", "connection", "no credentials"],
)
def test_not_reachable_when_the_lookup_fails(error: Exception) -> None:
    assert asyncio.run(_copilot_with_models(FakeModels(error=error)).is_reachable()) is False


def test_not_reachable_when_the_lookup_is_too_slow(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("app.copilot.READINESS_CHECK_TIMEOUT_SECONDS", 0.05)

    assert asyncio.run(_copilot_with_models(FakeModels(delay=1)).is_reachable()) is False
