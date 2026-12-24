import asyncio
import uuid
from collections.abc import AsyncIterator
from typing import cast

import anthropic
import pytest

from app.conversations.models import Conversation, Message, MessageRole
from app.conversations.repository import ConversationRepository, Turn
from app.conversations.service import (
    HISTORY_MESSAGES,
    AnswerDelta,
    ConversationNotFoundError,
    ConversationService,
    StreamEvent,
    TurnSaved,
)
from app.copilot import TITLE_MAX_LENGTH, Copilot
from app.language import Language
from tests.conftest import make_conversation, make_message


class FakeCopilot:
    """answer()/title() return canned text or raise; `delay` makes answer() slow."""

    def __init__(self) -> None:
        self.answer_text = "Hi!"
        self.answer_error: Exception | None = None
        self.title_text = "Greeting"
        self.title_error: Exception | None = None
        self.answer_delay = 0.0
        self.histories: list[list[tuple[str, str]]] = []
        self.title_cancelled = False
        self.stream_pieces = ["Hi", "!"]
        self.languages: list[Language] = []

    async def answer(self, history: list[tuple[str, str]], message: str, language: Language) -> str:
        self.languages.append(language)
        self.histories.append(list(history))
        await asyncio.sleep(self.answer_delay)
        if self.answer_error:
            raise self.answer_error
        return self.answer_text

    async def stream_answer(
        self, history: list[tuple[str, str]], message: str, language: Language
    ) -> AsyncIterator[str]:
        """Yields stream_pieces, answer_delay apart; then raises answer_error, if set."""
        self.languages.append(language)
        self.histories.append(list(history))
        for piece in self.stream_pieces:
            await asyncio.sleep(self.answer_delay)
            yield piece
        if self.answer_error:
            raise self.answer_error

    async def title(self, message: str) -> str:
        try:
            await asyncio.sleep(0.05)
        except asyncio.CancelledError:
            self.title_cancelled = True
            raise
        if self.title_error:
            raise self.title_error
        return self.title_text


class FakeRepository:
    """Records writes; holds one optional conversation with history."""

    def __init__(self) -> None:
        self.conversation: Conversation | None = None
        self.history: list[Message] = []
        self.created: list[tuple[str, str, str]] = []
        self.added: list[tuple[uuid.UUID, str, str]] = []
        self.history_limits: list[int] = []
        self.deleted_before_save = False
        self.renamed: list[tuple[uuid.UUID, str]] = []
        self.deletes: list[uuid.UUID] = []

    async def get_conversation(self, conversation_id: uuid.UUID) -> Conversation | None:
        return self.conversation

    async def recent_messages(self, conversation_id: uuid.UUID, limit: int) -> list[Message]:
        self.history_limits.append(limit)
        return self.history

    async def create_conversation(self, title: str, user_text: str, answer: str) -> Turn:
        self.created.append((title, user_text, answer))
        conversation = make_conversation(title=title)
        return Turn(
            conversation,
            make_message(conversation, MessageRole.USER, user_text, 1),
            make_message(conversation, MessageRole.ASSISTANT, answer, 2),
        )

    async def add_turn(
        self, conversation_id: uuid.UUID, user_text: str, answer: str
    ) -> Turn | None:
        self.added.append((conversation_id, user_text, answer))
        if self.deleted_before_save or self.conversation is None:
            return None
        return Turn(
            self.conversation,
            make_message(self.conversation, MessageRole.USER, user_text, 3),
            make_message(self.conversation, MessageRole.ASSISTANT, answer, 4),
        )

    async def rename_conversation(
        self, conversation_id: uuid.UUID, title: str
    ) -> Conversation | None:
        self.renamed.append((conversation_id, title))
        if self.conversation is None:
            return None
        self.conversation.title = title
        return self.conversation

    async def delete_conversation(self, conversation_id: uuid.UUID) -> bool:
        self.deletes.append(conversation_id)
        existed = self.conversation is not None
        self.conversation = None
        return existed


def _service() -> tuple[ConversationService, FakeRepository, FakeCopilot]:
    repository, copilot = FakeRepository(), FakeCopilot()
    service = ConversationService(cast(ConversationRepository, repository), cast(Copilot, copilot))
    return service, repository, copilot


def _api_error() -> anthropic.APIConnectionError:
    import httpx2

    return anthropic.APIConnectionError(request=httpx2.Request("POST", "https://x"))


def test_start_saves_the_title_question_and_answer() -> None:
    service, repository, copilot = _service()

    turn = asyncio.run(service.start("hello"))

    assert repository.created == [("Greeting", "hello", "Hi!")]
    assert turn.conversation.title == "Greeting"
    # A new conversation has no history.
    assert copilot.histories == [[]]


def test_start_calls_the_model_for_answer_and_title_at_the_same_time() -> None:
    service, _, copilot = _service()
    copilot.answer_delay = 0.05  # the title also takes 0.05 s

    async def timed() -> float:
        loop = asyncio.get_running_loop()
        started = loop.time()
        await service.start("hello")
        return loop.time() - started

    # In sequence it would take about 0.1 s.
    assert asyncio.run(timed()) < 0.09


def test_start_saves_nothing_when_the_answer_fails_and_cancels_the_title() -> None:
    service, repository, copilot = _service()
    copilot.answer_error = _api_error()

    # The model's own error, not the TaskGroup's ExceptionGroup: the API maps it to 502/504.
    with pytest.raises(anthropic.APIConnectionError):
        asyncio.run(service.start("hello"))

    assert repository.created == []
    assert copilot.title_cancelled


@pytest.mark.parametrize("failure", ["error", "empty"])
def test_start_falls_back_to_the_message_when_the_title_fails(failure: str) -> None:
    service, repository, copilot = _service()
    if failure == "error":
        copilot.title_error = _api_error()
    else:
        copilot.title_text = ""

    asyncio.run(service.start("Why was card 4111 declined?\nMore details below"))

    assert repository.created[0][0] == "Why was card 4111 declined?"


def test_the_fallback_title_is_cut_with_an_ellipsis() -> None:
    service, repository, copilot = _service()
    copilot.title_error = _api_error()

    asyncio.run(service.start("x" * 300))

    title = repository.created[0][0]
    assert len(title) == TITLE_MAX_LENGTH
    assert title.endswith("…")


def test_reply_sends_the_history_and_saves_the_turn() -> None:
    service, repository, copilot = _service()
    conversation = make_conversation()
    repository.conversation = conversation
    repository.history = [
        make_message(conversation, MessageRole.USER, "Capital of France?", 1),
        make_message(conversation, MessageRole.ASSISTANT, "Paris.", 2),
    ]

    asyncio.run(service.reply(conversation.id, "And Spain?"))

    assert copilot.histories == [[("user", "Capital of France?"), ("assistant", "Paris.")]]
    assert repository.history_limits == [HISTORY_MESSAGES]
    assert repository.added == [(conversation.id, "And Spain?", "Hi!")]


def test_the_history_limit_is_even() -> None:
    # Turns are saved in user/assistant pairs: an even window starts with a user message.
    assert HISTORY_MESSAGES % 2 == 0


def test_reply_to_an_unknown_conversation_does_not_call_the_model() -> None:
    service, repository, copilot = _service()

    with pytest.raises(ConversationNotFoundError):
        asyncio.run(service.reply(uuid.uuid4(), "hi"))

    assert copilot.histories == []
    assert repository.added == []


def test_reply_saves_nothing_when_the_answer_fails() -> None:
    service, repository, copilot = _service()
    repository.conversation = make_conversation()
    copilot.answer_error = _api_error()

    with pytest.raises(anthropic.APIConnectionError):
        asyncio.run(service.reply(repository.conversation.id, "hi"))

    assert repository.added == []


def test_reply_to_a_conversation_deleted_meanwhile_is_not_found() -> None:
    service, repository, _ = _service()
    repository.conversation = make_conversation()
    repository.deleted_before_save = True

    with pytest.raises(ConversationNotFoundError):
        asyncio.run(service.reply(repository.conversation.id, "hi"))


def test_rename_returns_the_renamed_conversation() -> None:
    service, repository, _ = _service()
    repository.conversation = make_conversation(title="Old")

    renamed = asyncio.run(service.rename(repository.conversation.id, "New"))

    assert renamed.title == "New"
    assert repository.renamed == [(renamed.id, "New")]


def test_rename_an_unknown_conversation_is_not_found() -> None:
    service, _, _ = _service()

    with pytest.raises(ConversationNotFoundError):
        asyncio.run(service.rename(uuid.uuid4(), "New"))


def test_delete_removes_the_conversation() -> None:
    service, repository, _ = _service()
    conversation = make_conversation()
    repository.conversation = conversation

    asyncio.run(service.delete(conversation.id))

    assert repository.deletes == [conversation.id]


def test_delete_an_unknown_conversation_is_not_found() -> None:
    service, _, _ = _service()

    with pytest.raises(ConversationNotFoundError):
        asyncio.run(service.delete(uuid.uuid4()))


# ---- Streaming ---------------------------------------------------------------------------------


async def _drain(events: AsyncIterator[StreamEvent]) -> list[StreamEvent]:
    return [event async for event in events]


def test_start_stream_yields_the_pieces_then_saves_the_whole_turn() -> None:
    service, repository, _ = _service()

    events = asyncio.run(_drain(service.start_stream("hello")))

    assert events[:2] == [AnswerDelta("Hi"), AnswerDelta("!")]
    assert isinstance(events[2], TurnSaved)
    assert len(events) == 3
    # Saved once, at the end, with the joined answer and the title.
    assert repository.created == [("Greeting", "hello", "Hi!")]


def test_start_stream_saves_nothing_when_the_answer_fails_midway() -> None:
    service, repository, copilot = _service()
    copilot.answer_error = _api_error()
    copilot.answer_delay = 0.0
    received: list[StreamEvent] = []

    async def consume() -> None:
        async for event in service.start_stream("hello"):
            received.append(event)

    with pytest.raises(anthropic.APIConnectionError):
        asyncio.run(consume())

    assert received == [AnswerDelta("Hi"), AnswerDelta("!")]
    assert repository.created == []
    assert copilot.title_cancelled


def test_start_stream_stopped_early_saves_nothing_and_cancels_the_title() -> None:
    # The client disconnected after the first piece.
    service, repository, copilot = _service()

    async def first_only() -> None:
        events = service.start_stream("hello")
        assert await anext(events) == AnswerDelta("Hi")
        await events.aclose()  # type: ignore[attr-defined]

    asyncio.run(first_only())

    assert repository.created == []
    assert copilot.title_cancelled


def test_reply_stream_checks_the_conversation_before_streaming() -> None:
    service, _, copilot = _service()

    with pytest.raises(ConversationNotFoundError):
        asyncio.run(service.reply_stream(uuid.uuid4(), "hi"))

    assert copilot.histories == []


def test_reply_stream_sends_the_history_and_saves_at_the_end() -> None:
    service, repository, copilot = _service()
    conversation = make_conversation()
    repository.conversation = conversation
    repository.history = [
        make_message(conversation, MessageRole.USER, "Capital of France?", 1),
        make_message(conversation, MessageRole.ASSISTANT, "Paris.", 2),
    ]

    async def run() -> list[StreamEvent]:
        return await _drain(await service.reply_stream(conversation.id, "And Spain?"))

    events = asyncio.run(run())

    assert copilot.histories == [[("user", "Capital of France?"), ("assistant", "Paris.")]]
    assert isinstance(events[-1], TurnSaved)
    assert repository.added == [(conversation.id, "And Spain?", "Hi!")]


def test_reply_stream_to_a_conversation_deleted_meanwhile_is_not_found() -> None:
    service, repository, _ = _service()
    conversation = make_conversation()
    repository.conversation = conversation
    repository.deleted_before_save = True

    async def run() -> list[StreamEvent]:
        return await _drain(await service.reply_stream(conversation.id, "hi"))

    with pytest.raises(ConversationNotFoundError):
        asyncio.run(run())


def test_every_way_of_sending_passes_the_language_to_the_model() -> None:
    service, repository, copilot = _service()
    repository.conversation = make_conversation()
    conversation_id = repository.conversation.id

    async def send_all() -> None:
        await service.start("hi", "ar")
        await service.reply(conversation_id, "hi", "ar")
        async for _ in service.start_stream("hi", "ar"):
            pass
        async for _ in await service.reply_stream(conversation_id, "hi", "ar"):
            pass

    asyncio.run(send_all())

    assert copilot.languages == ["ar"] * 4
