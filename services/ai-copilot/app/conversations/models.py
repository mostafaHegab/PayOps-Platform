"""ORM models: conversations and their messages. Tables and columns are snake_case."""

import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Identity,
    Index,
    Text,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class MessageRole(StrEnum):
    """Who wrote a message; the same values as the Anthropic API's roles."""

    USER = "user"
    ASSISTANT = "assistant"


class Conversation(Base):
    """A chat with the Copilot. Created together with its first turn, so never empty."""

    __tablename__ = "conversations"

    # gen_random_uuid() is built into Postgres 13+; set by the database, not the app.
    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True, server_default=text("gen_random_uuid()")
    )
    title: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Time of the newest turn: the list is ordered by it, newest first.
    last_message_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    __table_args__ = (
        # Serves the list's ORDER BY and its keyset condition (see repository.list_conversations).
        Index("ix_conversations_last_message_at_id", last_message_at.desc(), id.desc()),
    )


class Message(Base):
    """One message of a conversation: the user's, or the model's answer."""

    __tablename__ = "messages"

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True, server_default=text("gen_random_uuid()")
    )
    # The order of messages. Not created_at: now() is the transaction's start time, so a turn's
    # two messages (saved in one transaction) get the same timestamp. An identity column
    # increases with every insert, so the user's message always comes before the answer.
    seq: Mapped[int] = mapped_column(BigInteger, Identity(always=True))
    conversation_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("conversations.id", ondelete="CASCADE")
    )
    role: Mapped[str] = mapped_column(Text)
    content: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        CheckConstraint("role IN ('user', 'assistant')", name="ck_messages_role"),
        # Serves paging through one conversation's messages, newest first.
        Index("ix_messages_conversation_id_seq", "conversation_id", "seq"),
    )
