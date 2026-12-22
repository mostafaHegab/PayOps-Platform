"""Database access for conversations and messages. The only module that writes SQL."""

import uuid
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from sqlalchemy import ScalarSelect, Select, exists, func, insert, select, tuple_, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from sqlalchemy.orm import InstrumentedAttribute

from app.conversations.models import Conversation, Message, MessageRole
from app.pagination import InvalidCursorError, decode_cursor, encode_cursor


@dataclass(frozen=True)
class Page[T]:
    """One page of a keyset-paginated list."""

    items: list[T]
    # Cursor of the next page; None on the last one.
    next_cursor: str | None


@dataclass(frozen=True)
class Turn:
    """A saved turn: the conversation as it is after it, and its two new messages."""

    conversation: Conversation
    user_message: Message
    assistant_message: Message


class ConversationRepository:
    """Reads and writes conversations. Each method uses its own session and transaction."""

    def __init__(self, sessions: async_sessionmaker[AsyncSession]) -> None:
        """:param sessions: Creates a session per call (app.db.create_sessionmaker)."""
        self._sessions = sessions

    async def list_conversations(self, limit: int, cursor: str | None) -> Page[Conversation]:
        """List conversations, the most recently active first, one page at a time.

        Keyset pagination: `(last_message_at, id) < (the cursor row's)`, served by the
        (last_message_at DESC, id DESC) index, so a page costs the same however deep it is (an
        OFFSET would read and skip every earlier row). id breaks ties between equal times.

        last_message_at changes when a conversation is continued, so one continued while a
        client pages can move above the cursor (not shown again on this pass) or appear on two
        pages. Clients dedupe by id.

        :param limit: Page size.
        :param cursor: The previous page's next_cursor, or None for the first page.
        :returns: The page.
        :raises InvalidCursorError: The cursor is malformed or points at no conversation.
        """
        query = select(Conversation)
        cursor_id = decode_cursor(cursor) if cursor is not None else None
        if cursor_id is not None:
            # The cursor carries only the id; its sort values are looked up here, in SQL (two
            # primary-key lookups), so a client can't send made-up times.
            def of_cursor(column: InstrumentedAttribute[Any]) -> ScalarSelect[Any]:
                return select(column).where(Conversation.id == cursor_id).scalar_subquery()

            query = query.where(
                tuple_(Conversation.last_message_at, Conversation.id)
                < tuple_(of_cursor(Conversation.last_message_at), of_cursor(Conversation.id))
            )
        query = query.order_by(Conversation.last_message_at.desc(), Conversation.id.desc())
        # One extra row tells whether there is a next page, without a COUNT.
        query = query.limit(limit + 1)

        async with self._sessions() as session:
            rows = list((await session.scalars(query)).all())
            if not rows and cursor_id is not None:
                await _check_cursor(
                    session, select(Conversation.id).where(Conversation.id == cursor_id)
                )
        return _page(rows, limit, lambda row: row.id)

    async def get_conversation(self, conversation_id: uuid.UUID) -> Conversation | None:
        """Find one conversation.

        :param conversation_id: Its id.
        :returns: The conversation, or None if there is none with this id.
        """
        async with self._sessions() as session:
            return await session.get(Conversation, conversation_id)

    async def list_messages(
        self, conversation_id: uuid.UUID, limit: int, cursor: str | None
    ) -> Page[Message]:
        """List a conversation's messages, newest first, one page at a time.

        Keyset pagination on seq (the insert order), served by the (conversation_id, seq)
        index. Messages are never edited or moved, so pages are stable.

        :param conversation_id: The conversation.
        :param limit: Page size.
        :param cursor: The previous page's next_cursor, or None for the newest messages.
        :returns: The page; empty if the conversation has no messages or doesn't exist.
        :raises InvalidCursorError: The cursor is malformed or points at no message of this
            conversation.
        """
        query = select(Message).where(Message.conversation_id == conversation_id)
        cursor_id = decode_cursor(cursor) if cursor is not None else None
        if cursor_id is not None:
            cursor_seq = (
                select(Message.seq)
                .where(Message.id == cursor_id, Message.conversation_id == conversation_id)
                .scalar_subquery()
            )
            query = query.where(Message.seq < cursor_seq)
        query = query.order_by(Message.seq.desc()).limit(limit + 1)

        async with self._sessions() as session:
            rows = list((await session.scalars(query)).all())
            if not rows and cursor_id is not None:
                await _check_cursor(
                    session,
                    select(Message.id).where(
                        Message.id == cursor_id, Message.conversation_id == conversation_id
                    ),
                )
        return _page(rows, limit, lambda row: row.id)

    async def recent_messages(self, conversation_id: uuid.UUID, limit: int) -> list[Message]:
        """The newest messages of a conversation, oldest first: the history sent to the model.

        :param conversation_id: The conversation.
        :param limit: How many at most. Even, so the history starts with a user message
            (messages are saved in user/assistant pairs).
        :returns: The messages in conversation order.
        """
        query = (
            select(Message)
            .where(Message.conversation_id == conversation_id)
            .order_by(Message.seq.desc())
            .limit(limit)
        )
        async with self._sessions() as session:
            rows = list((await session.scalars(query)).all())
        rows.reverse()
        return rows

    async def create_conversation(self, title: str, user_text: str, answer: str) -> Turn:
        """Create a conversation together with its first turn, in one transaction.

        All three rows commit, or none does: a conversation never exists without messages,
        even if the process dies between the inserts.

        :param title: The conversation's title.
        :param user_text: The user's first message.
        :param answer: The model's answer to it.
        :returns: The new conversation and its two messages.
        """
        async with self._sessions() as session, session.begin():
            conversation = (
                await session.scalars(
                    insert(Conversation)
                    # now() is the transaction's start time, so last_message_at equals
                    # created_at and both messages' created_at.
                    .values(title=title, last_message_at=func.now())
                    .returning(Conversation)
                )
            ).one()
            user_message, assistant_message = await _insert_turn(
                session, conversation.id, user_text, answer
            )
        # session.begin() commits on leaving the block, or rolls back if it raised.
        return Turn(conversation, user_message, assistant_message)

    async def add_turn(
        self, conversation_id: uuid.UUID, user_text: str, answer: str
    ) -> Turn | None:
        """Append a turn to a conversation, in one transaction.

        The UPDATE comes first, and it locks the conversation's row until the commit. A second
        turn saved at the same time for the same conversation waits at its own UPDATE, so the
        two turns' messages never interleave (user A, user B, answer A, answer B): each pair
        gets consecutive seq values.

        :param conversation_id: The conversation.
        :param user_text: The user's message.
        :param answer: The model's answer to it.
        :returns: The updated conversation and the two messages, or None if the conversation
            doesn't exist (nothing is saved then).
        """
        async with self._sessions() as session, session.begin():
            conversation = (
                await session.scalars(
                    update(Conversation)
                    .where(Conversation.id == conversation_id)
                    .values(last_message_at=func.now())
                    .returning(Conversation)
                )
            ).one_or_none()
            if conversation is None:
                # Leaving the block commits a transaction that changed nothing.
                return None
            user_message, assistant_message = await _insert_turn(
                session, conversation_id, user_text, answer
            )
        return Turn(conversation, user_message, assistant_message)


async def _check_cursor(session: AsyncSession, cursor_row: Select[uuid.UUID]) -> None:
    """Tell an unknown cursor from a real last page.

    The keyset subquery returns NULL for a cursor that matches no row, the comparison is then
    NULL, and the page comes back empty, like the end of the list. A client sending a made-up
    (or another conversation's) cursor gets a 400 instead.

    :param session: The session of the query that came back empty.
    :param cursor_row: SELECT of the cursor's row, in the list's scope.
    :raises InvalidCursorError: The cursor's row doesn't exist (in that scope).
    """
    if not await session.scalar(select(exists(cursor_row))):
        raise InvalidCursorError("cursor points at no row")


async def _insert_turn(
    session: AsyncSession, conversation_id: uuid.UUID, user_text: str, answer: str
) -> tuple[Message, Message]:
    """Insert a turn's two messages, the user's first.

    Two statements, not one multi-row INSERT, so the order of the seq values (the order of
    the messages) doesn't depend on how the database processes a VALUES list.
    """
    user_message = (
        await session.scalars(
            insert(Message)
            .values(conversation_id=conversation_id, role=MessageRole.USER, content=user_text)
            .returning(Message)
        )
    ).one()
    assistant_message = (
        await session.scalars(
            insert(Message)
            .values(conversation_id=conversation_id, role=MessageRole.ASSISTANT, content=answer)
            .returning(Message)
        )
    ).one()
    return user_message, assistant_message


def _page[T](rows: list[T], limit: int, row_id: Callable[[T], uuid.UUID]) -> Page[T]:
    """Cut the extra row off and build the next cursor from the last row kept."""
    has_more = len(rows) > limit
    items = rows[:limit]
    next_cursor = encode_cursor(row_id(items[-1])) if has_more and items else None
    return Page(items, next_cursor)
