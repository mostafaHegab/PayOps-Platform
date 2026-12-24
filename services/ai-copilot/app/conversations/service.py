"""Runs a conversation turn: history, model call(s), then one transaction to save it."""

import asyncio
import logging
import uuid
from collections.abc import AsyncIterator
from dataclasses import dataclass

import anthropic

from app.conversations.models import Conversation
from app.conversations.repository import ConversationRepository, Turn
from app.copilot import TITLE_MAX_LENGTH, Copilot
from app.language import DEFAULT_LANGUAGE, Language

logger = logging.getLogger(__name__)

# Messages of history sent with a new message: the last 20 turns. Even, so the history starts
# with a user message. Bounds the request size (and cost) of a long conversation.
HISTORY_MESSAGES = 40


class ConversationNotFoundError(Exception):
    """No conversation with this id."""


@dataclass(frozen=True)
class AnswerDelta:
    """The next piece of a streamed answer."""

    text: str


@dataclass(frozen=True)
class TurnSaved:
    """The last event of a stream: the whole turn, saved."""

    turn: Turn


type StreamEvent = AnswerDelta | TurnSaved


class ConversationService:
    """Starts, continues, renames and deletes conversations. Model calls come before writes."""

    def __init__(self, repository: ConversationRepository, copilot: Copilot) -> None:
        """:param repository: Storage. :param copilot: The model."""
        self.repository = repository  # public: the read endpoints use it directly
        self._copilot = copilot

    async def start(self, message: str, language: Language = DEFAULT_LANGUAGE) -> Turn:
        """Answer a first message, title the conversation, and save both in one transaction.

        The answer and the title are two model calls, made at the same time, so the turn
        takes as long as the slower one, not their sum. Nothing is saved until both are done:
        if the answer fails, there is no conversation (it can't exist without messages).

        :param message: The user's first message.
        :param language: The console's language, for an answer to a message without a clear one.
        :returns: The new conversation and its first two messages.
        :raises anthropic.AnthropicError: The answer failed (a failed title doesn't fail
            the turn).
        """
        # TaskGroup: if the answer fails, the title call is cancelled instead of left running.
        try:
            async with asyncio.TaskGroup() as group:
                answer = group.create_task(self._copilot.answer([], message, language))
                title = group.create_task(self._title(message))
        except ExceptionGroup as failed:
            # A TaskGroup reports errors wrapped in an ExceptionGroup, which the API's handlers
            # (for AnthropicError) wouldn't match: a 500 instead of a 502/504. Only the answer
            # can fail (_title never raises), so the group holds one error: raise it as is.
            raise failed.exceptions[0] from None
        return await self.repository.create_conversation(title.result(), message, answer.result())

    async def reply(
        self, conversation_id: uuid.UUID, message: str, language: Language = DEFAULT_LANGUAGE
    ) -> Turn:
        """Answer a message in an existing conversation, with its recent history, and save it.

        Two requests at once in the same conversation each read the history before the other
        is saved, so neither answer sees the other turn; the repository still keeps each
        turn's two messages together. The console sends one message at a time.

        :param conversation_id: The conversation.
        :param message: The user's message.
        :param language: As for start().
        :returns: The updated conversation and the two new messages.
        :raises ConversationNotFoundError: No such conversation (checked before calling the
            model, so a wrong id costs nothing).
        :raises anthropic.AnthropicError: The answer failed; nothing is saved.
        """
        history = await self._history(conversation_id)
        answer = await self._copilot.answer(history, message, language)
        return await self._save_reply(conversation_id, message, answer)

    async def start_stream(
        self, message: str, language: Language = DEFAULT_LANGUAGE
    ) -> AsyncIterator[StreamEvent]:
        """start(), streamed: the answer's pieces as they come, then the saved turn.

        As in start(), the title is asked for at the same time, and nothing is saved until
        the whole answer is in. If the consumer stops early (the client disconnected), the
        model call and the title call are cancelled and nothing is saved.

        :param message: The user's first message.
        :param language: As for start().
        :returns: AnswerDelta events, then one TurnSaved.
        :raises StreamTimeoutError: The answer stalled or took too long; nothing is saved.
        :raises anthropic.AnthropicError: The answer failed; nothing is saved.
        """
        # A plain task, not a TaskGroup: a TaskGroup can't stay open across the yields below
        # (its cancellation would land in the consumer). The finally does the cleanup instead.
        title = asyncio.create_task(self._title(message))
        try:
            parts: list[str] = []
            async for text in self._copilot.stream_answer([], message, language):
                parts.append(text)
                yield AnswerDelta(text)
            # Usually done by now (a title is short); _title never raises.
            title_text = await title
        finally:
            # Answer failed, or the client left: stop the title call too. No-op once it's done.
            title.cancel()
        turn = await self.repository.create_conversation(title_text, message, "".join(parts))
        yield TurnSaved(turn)

    async def reply_stream(
        self, conversation_id: uuid.UUID, message: str, language: Language = DEFAULT_LANGUAGE
    ) -> AsyncIterator[StreamEvent]:
        """reply(), streamed. Checks the conversation and loads its history first, on await.

        So an unknown id raises here, before any response is sent (a plain 404), and the
        returned stream starts with the model call.

        :param conversation_id: The conversation.
        :param message: The user's message.
        :param language: As for start().
        :returns: AnswerDelta events, then one TurnSaved.
        :raises ConversationNotFoundError: No such conversation (on await, before streaming),
            or it was deleted while the model was answering (from the stream).
        :raises StreamTimeoutError: From the stream; nothing is saved.
        :raises anthropic.AnthropicError: From the stream; nothing is saved.
        """
        history = await self._history(conversation_id)
        return self._reply_events(conversation_id, history, message, language)

    async def _reply_events(
        self,
        conversation_id: uuid.UUID,
        history: list[tuple[str, str]],
        message: str,
        language: Language,
    ) -> AsyncIterator[StreamEvent]:
        """The stream of reply_stream(): the answer's pieces, then the saved turn."""
        parts: list[str] = []
        async for text in self._copilot.stream_answer(history, message, language):
            parts.append(text)
            yield AnswerDelta(text)
        yield TurnSaved(await self._save_reply(conversation_id, message, "".join(parts)))

    async def _history(self, conversation_id: uuid.UUID) -> list[tuple[str, str]]:
        """The conversation's recent messages as (role, content), oldest first.

        :raises ConversationNotFoundError: No such conversation (checked before any model
            call, so a wrong id costs nothing).
        """
        if await self.repository.get_conversation(conversation_id) is None:
            raise ConversationNotFoundError(str(conversation_id))
        history = await self.repository.recent_messages(conversation_id, HISTORY_MESSAGES)
        return [(item.role, item.content) for item in history]

    async def _save_reply(self, conversation_id: uuid.UUID, message: str, answer: str) -> Turn:
        """Save a turn of an existing conversation.

        :raises ConversationNotFoundError: Deleted while the model was answering.
        """
        turn = await self.repository.add_turn(conversation_id, message, answer)
        if turn is None:
            raise ConversationNotFoundError(str(conversation_id))
        return turn

    async def rename(self, conversation_id: uuid.UUID, title: str) -> Conversation:
        """Give a conversation a new title (the user's, replacing the model's).

        :param conversation_id: The conversation.
        :param title: The new title, already validated (1..TITLE_MAX_LENGTH, stripped).
        :returns: The renamed conversation.
        :raises ConversationNotFoundError: No such conversation.
        """
        conversation = await self.repository.rename_conversation(conversation_id, title)
        if conversation is None:
            raise ConversationNotFoundError(str(conversation_id))
        return conversation

    async def delete(self, conversation_id: uuid.UUID) -> None:
        """Delete a conversation with all its messages.

        :param conversation_id: The conversation.
        :raises ConversationNotFoundError: No such conversation (already deleted, or never was).
        """
        if not await self.repository.delete_conversation(conversation_id):
            raise ConversationNotFoundError(str(conversation_id))

    async def _title(self, message: str) -> str:
        """The model's title for the message, or the message's start if that fails or is empty.

        Never raises (except on cancellation): a title isn't worth losing the turn over.
        """
        try:
            title = await self._copilot.title(message)
        except anthropic.AnthropicError:
            logger.warning("title generation failed; using the first message", exc_info=True)
            title = ""
        return title or _fallback_title(message)


def _fallback_title(message: str) -> str:
    """The message's first line, cut at TITLE_MAX_LENGTH with an ellipsis."""
    first_line = message.strip().splitlines()[0]
    if len(first_line) <= TITLE_MAX_LENGTH:
        return first_line
    return first_line[: TITLE_MAX_LENGTH - 1].rstrip() + "…"
