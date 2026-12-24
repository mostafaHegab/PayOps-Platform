import asyncio
from types import SimpleNamespace
from typing import cast

import anthropic
import httpx2
import pytest
from anthropic import AsyncAnthropic

from app.config import Settings
from app.copilot import (
    ANSWER_SYSTEM_PROMPT,
    TITLE_MAX_LENGTH,
    TITLE_SYSTEM_PROMPT,
    Copilot,
    StreamTimeoutError,
)
from app.language import ARABIC_TERMS, LANGUAGE_NAMES, Language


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


@pytest.mark.parametrize("language", ["en", "ar"])
def test_the_system_prompt_names_the_language_to_fall_back_to(language: Language) -> None:
    expected = ANSWER_SYSTEM_PROMPT.format(
        language=LANGUAGE_NAMES[language], arabic_terms=ARABIC_TERMS
    )
    assert "السجل المالي" in expected
    copilot, messages = _copilot(SimpleNamespace(type="text", text="ok"))
    streaming, streamed = _streaming([])

    async def ask() -> None:
        await copilot.answer([], "evt_1001", language)
        async for _ in streaming.stream_answer([], "evt_1001", language):
            pass

    asyncio.run(ask())

    assert messages.calls[0]["system"] == expected
    assert streamed.calls[0]["system"] == expected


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
        ("«مواعيد الاسترداد».", "مواعيد الاسترداد"),
        ("**Refund timing**\nSome explanation", "Refund timing"),
        ("x" * 200, "x" * TITLE_MAX_LENGTH),
        ("", ""),
    ],
    ids=["quotes and period", "arabic quotes", "first line only", "too long", "empty"],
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


# ---- Streaming ---------------------------------------------------------------------------------


def _text(text: str) -> SimpleNamespace:
    return SimpleNamespace(
        type="content_block_delta", delta=SimpleNamespace(type="text_delta", text=text)
    )


class FakeStream:
    """Stands in for the SDK's stream: events after delays, and whether it was closed."""

    def __init__(self, events: list[tuple[float, SimpleNamespace]]) -> None:
        self.events = events
        self.closed = False

    async def __aenter__(self) -> "FakeStream":
        return self

    async def __aexit__(self, *_: object) -> None:
        self.closed = True

    async def __anext__(self) -> SimpleNamespace:
        if not self.events:
            raise StopAsyncIteration
        delay, event = self.events.pop(0)
        await asyncio.sleep(delay)
        return event


class FakeStreamingMessages:
    def __init__(self, stream: FakeStream) -> None:
        self.stream_obj = stream
        self.calls: list[dict[str, object]] = []

    def stream(self, **kwargs: object) -> FakeStream:
        self.calls.append(kwargs)
        return self.stream_obj


def _streaming(
    events: list[tuple[float, SimpleNamespace]], idle: float = 1.0, total: float = 5.0
) -> tuple[Copilot, FakeStreamingMessages]:
    messages = FakeStreamingMessages(FakeStream(events))
    settings = Settings(
        anthropic_model="claude-opus-5-5",
        anthropic_max_tokens=1000,
        anthropic_stream_idle_timeout_seconds=idle,
        anthropic_stream_total_timeout_seconds=total,
    )
    return Copilot(cast(AsyncAnthropic, SimpleNamespace(messages=messages)), settings), messages


async def _collect(copilot: Copilot) -> list[str]:
    return [
        text
        async for text in copilot.stream_answer([("user", "Hi"), ("assistant", "Hello")], "More?")
    ]


def test_stream_yields_only_the_text_pieces_in_order() -> None:
    copilot, messages = _streaming(
        [
            (0, SimpleNamespace(type="message_start")),
            (
                0,
                SimpleNamespace(
                    type="content_block_delta",
                    delta=SimpleNamespace(type="thinking_delta", thinking=""),
                ),
            ),
            (0, _text("Refunds ")),
            (0, _text("take 5 days.")),
            (0, SimpleNamespace(type="message_stop")),
        ]
    )

    assert asyncio.run(_collect(copilot)) == ["Refunds ", "take 5 days."]
    call = messages.calls[0]
    assert call["model"] == "claude-opus-5-5"
    assert call["messages"] == [
        {"role": "user", "content": "Hi"},
        {"role": "assistant", "content": "Hello"},
        {"role": "user", "content": "More?"},
    ]
    assert messages.stream_obj.closed


def test_stream_times_out_when_the_model_goes_quiet() -> None:
    copilot, messages = _streaming([(0, _text("Refunds ")), (0.5, _text("late"))], idle=0.05)

    with pytest.raises(StreamTimeoutError):
        asyncio.run(_collect(copilot))
    assert messages.stream_obj.closed


def test_stream_times_out_past_the_total_limit_even_if_never_idle() -> None:
    # Every gap (0.04 s) is under the idle limit, but together they pass the total (0.15 s).
    copilot, messages = _streaming([(0.04, _text("x")) for _ in range(10)], idle=0.1, total=0.15)

    received: list[str] = []

    async def consume() -> None:
        async for text in copilot.stream_answer([], "hi"):
            received.append(text)

    with pytest.raises(StreamTimeoutError):
        asyncio.run(consume())
    assert 0 < len(received) < 10
    assert messages.stream_obj.closed


def test_stopping_the_consumer_closes_the_stream() -> None:
    copilot, messages = _streaming([(0, _text("a")), (0, _text("b"))])

    async def first_only() -> None:
        answer = copilot.stream_answer([], "hi")
        assert await anext(answer) == "a"
        # What Starlette's cancellation amounts to for the generator: it is closed early.
        await answer.aclose()  # type: ignore[attr-defined]

    asyncio.run(first_only())
    assert messages.stream_obj.closed


def test_cancelling_a_wait_closes_the_stream() -> None:
    # A disconnect: Starlette cancels the task while it waits for the model's next event.
    copilot, messages = _streaming([(0, _text("a")), (10, _text("never"))], idle=20, total=30)

    async def disconnect() -> None:
        task = asyncio.create_task(_collect(copilot))
        await asyncio.sleep(0.05)
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task

    asyncio.run(disconnect())
    assert messages.stream_obj.closed
