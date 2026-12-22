"""ConversationRepository against the real database: `uv run pytest -m integration`.

Needs the ai_copilot database with migrations applied (`pnpm compose:infra`, then
`pnpm migration:run ai-copilot`), reached with the settings in .env. Each test deletes the
conversations it created (messages go with them: ON DELETE CASCADE), so it can run against
your local database without touching your own conversations.
"""

import asyncio
import uuid
from collections.abc import Awaitable, Callable

import pytest
from sqlalchemy import delete, func, insert, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config import Settings
from app.conversations import repository as repository_module
from app.conversations.models import Conversation, Message
from app.conversations.repository import ConversationRepository, Turn
from app.db import create_engine, create_sessionmaker
from app.pagination import InvalidCursorError, encode_cursor

pytestmark = pytest.mark.integration


class Database:
    """The repository plus a direct session factory, tracking what to delete afterwards."""

    def __init__(
        self, repository: ConversationRepository, sessions: async_sessionmaker[AsyncSession]
    ) -> None:
        self.repository = repository
        self.sessions = sessions
        self.created: list[uuid.UUID] = []

    async def start(self, title: str, user: str = "hello", answer: str = "Hi!") -> Turn:
        turn = await self.repository.create_conversation(title, user, answer)
        self.created.append(turn.conversation.id)
        return turn

    async def messages(self, conversation_id: uuid.UUID) -> list[Message]:
        async with self.sessions() as session:
            query = (
                select(Message)
                .where(Message.conversation_id == conversation_id)
                .order_by(Message.seq)
            )
            return list((await session.scalars(query)).all())


def run(test: Callable[[Database], Awaitable[None]]) -> None:
    """Run an async test with its own engine (bound to this event loop), then clean up."""

    async def main() -> None:
        engine = create_engine(Settings())
        sessions = create_sessionmaker(engine)
        database = Database(ConversationRepository(sessions), sessions)
        try:
            await test(database)
        finally:
            if database.created:
                async with sessions() as session, session.begin():
                    await session.execute(
                        delete(Conversation).where(Conversation.id.in_(database.created))
                    )
            await engine.dispose()

    asyncio.run(main())


def test_create_saves_the_conversation_with_its_first_turn() -> None:
    async def test(db: Database) -> None:
        turn = await db.start("Greeting", "hello", "Hi!")

        saved = await db.messages(turn.conversation.id)
        assert [(m.role, m.content) for m in saved] == [("user", "hello"), ("assistant", "Hi!")]
        assert turn.user_message.seq < turn.assistant_message.seq
        # One transaction: one now() for all three rows.
        assert turn.conversation.last_message_at == turn.conversation.created_at
        assert turn.user_message.created_at == turn.conversation.created_at

    run(test)


def test_a_failure_inside_create_leaves_no_conversation(monkeypatch: pytest.MonkeyPatch) -> None:
    title = f"rolled back {uuid.uuid4()}"

    async def failing_insert_turn(*args: object) -> None:
        raise RuntimeError("the process died between the inserts")

    monkeypatch.setattr(repository_module, "_insert_turn", failing_insert_turn)

    async def test(db: Database) -> None:
        with pytest.raises(RuntimeError):
            await db.start(title)
        async with db.sessions() as session:
            count = await session.scalar(
                select(func.count()).select_from(Conversation).where(Conversation.title == title)
            )
        assert count == 0

    run(test)


def test_add_turn_appends_and_moves_the_conversation_to_the_top() -> None:
    async def test(db: Database) -> None:
        older = await db.start("older")
        await db.start("newer")

        turn = await db.repository.add_turn(older.conversation.id, "again", "Sure.")

        assert turn is not None
        assert turn.conversation.last_message_at > older.conversation.last_message_at
        saved = await db.messages(older.conversation.id)
        assert [m.content for m in saved] == ["hello", "Hi!", "again", "Sure."]
        first_page = await db.repository.list_conversations(limit=1, cursor=None)
        assert first_page.items[0].id == older.conversation.id

    run(test)


def test_add_turn_to_a_missing_conversation_saves_nothing() -> None:
    async def test(db: Database) -> None:
        missing = uuid.uuid4()

        assert await db.repository.add_turn(missing, "hi", "Hi!") is None
        assert await db.messages(missing) == []

    run(test)


def test_concurrent_turns_in_one_conversation_keep_their_messages_together() -> None:
    async def test(db: Database) -> None:
        start = await db.start("busy")

        # Separate sessions (connections), at the same time.
        await asyncio.gather(
            *(
                db.repository.add_turn(start.conversation.id, f"question {n}", f"answer {n}")
                for n in range(5)
            )
        )

        saved = await db.messages(start.conversation.id)
        pairs = [(saved[i].content, saved[i + 1].content) for i in range(2, len(saved), 2)]
        assert sorted(pairs) == [(f"question {n}", f"answer {n}") for n in range(5)]
        assert [m.role for m in saved] == ["user", "assistant"] * 6

    run(test)


def test_conversations_are_paginated_newest_first() -> None:
    async def test(db: Database) -> None:
        # Created one after the other: the third is the most recent of all rows.
        first, second, third = [await db.start(f"page {n}") for n in range(3)]

        page = await db.repository.list_conversations(limit=2, cursor=None)
        assert [c.id for c in page.items] == [third.conversation.id, second.conversation.id]
        assert page.next_cursor is not None

        next_page = await db.repository.list_conversations(limit=2, cursor=page.next_cursor)
        assert next_page.items[0].id == first.conversation.id

    run(test)


@pytest.mark.parametrize(
    "cursor", ["not-base64!", encode_cursor(uuid.uuid4())], ids=["malformed", "an id cursor"]
)
def test_a_bad_conversation_cursor_is_rejected(cursor: str) -> None:
    async def test(db: Database) -> None:
        with pytest.raises(InvalidCursorError):
            await db.repository.list_conversations(limit=2, cursor=cursor)

    run(test)


def test_the_next_page_still_works_after_its_cursor_row_is_deleted() -> None:
    async def test(db: Database) -> None:
        first, second, third = [await db.start(f"page {n}") for n in range(3)]
        page = await db.repository.list_conversations(limit=2, cursor=None)
        assert page.items[-1].id == second.conversation.id

        # The last conversation of the page (the one the cursor was made from) is deleted.
        assert await db.repository.delete_conversation(second.conversation.id)

        next_page = await db.repository.list_conversations(limit=2, cursor=page.next_cursor)
        assert next_page.items[0].id == first.conversation.id

    run(test)


def test_rename_changes_the_title_but_not_the_place_in_the_list() -> None:
    async def test(db: Database) -> None:
        older = await db.start("older")
        newer = await db.start("newer")

        renamed = await db.repository.rename_conversation(older.conversation.id, "Renamed")

        assert renamed is not None
        assert renamed.title == "Renamed"
        assert renamed.last_message_at == older.conversation.last_message_at
        page = await db.repository.list_conversations(limit=2, cursor=None)
        assert [c.id for c in page.items] == [newer.conversation.id, older.conversation.id]

    run(test)


def test_rename_a_missing_conversation_returns_none() -> None:
    async def test(db: Database) -> None:
        assert await db.repository.rename_conversation(uuid.uuid4(), "New") is None

    run(test)


def test_delete_removes_the_conversation_and_its_messages() -> None:
    async def test(db: Database) -> None:
        start = await db.start("to delete")
        await db.repository.add_turn(start.conversation.id, "more", "ok")

        assert await db.repository.delete_conversation(start.conversation.id) is True

        assert await db.repository.get_conversation(start.conversation.id) is None
        assert await db.messages(start.conversation.id) == []
        # Already gone: nothing to delete the second time.
        assert await db.repository.delete_conversation(start.conversation.id) is False

    run(test)


def test_a_turn_saved_after_a_delete_saves_nothing() -> None:
    async def test(db: Database) -> None:
        start = await db.start("deleted while answering")
        await db.repository.delete_conversation(start.conversation.id)

        assert await db.repository.add_turn(start.conversation.id, "late", "answer") is None
        assert await db.messages(start.conversation.id) == []

    run(test)


def test_messages_are_paginated_newest_first() -> None:
    async def test(db: Database) -> None:
        start = await db.start("long", "q0", "a0")
        for n in (1, 2):
            await db.repository.add_turn(start.conversation.id, f"q{n}", f"a{n}")

        page = await db.repository.list_messages(start.conversation.id, limit=4, cursor=None)
        assert [m.content for m in page.items] == ["a2", "q2", "a1", "q1"]

        older = await db.repository.list_messages(
            start.conversation.id, limit=4, cursor=page.next_cursor
        )
        assert [m.content for m in older.items] == ["a0", "q0"]
        assert older.next_cursor is None

    run(test)


def test_a_cursor_from_another_conversation_is_rejected() -> None:
    async def test(db: Database) -> None:
        one = await db.start("one")
        other = await db.start("other")

        with pytest.raises(InvalidCursorError):
            await db.repository.list_messages(
                one.conversation.id, limit=2, cursor=encode_cursor(other.user_message.id)
            )

    run(test)


def test_recent_messages_are_the_newest_in_conversation_order() -> None:
    async def test(db: Database) -> None:
        start = await db.start("history", "q0", "a0")
        await db.repository.add_turn(start.conversation.id, "q1", "a1")

        recent = await db.repository.recent_messages(start.conversation.id, limit=2)

        assert [m.content for m in recent] == ["q1", "a1"]

    run(test)


def test_the_database_rejects_an_unknown_role() -> None:
    async def test(db: Database) -> None:
        start = await db.start("roles")

        with pytest.raises(IntegrityError):
            async with db.sessions() as session, session.begin():
                await session.execute(
                    insert(Message).values(
                        conversation_id=start.conversation.id, role="system", content="x"
                    )
                )

    run(test)
