"""Shared test setup. Runs before the test modules import the app."""

import os
import uuid
from datetime import UTC, datetime, timedelta

from dotenv import dotenv_values

from app.config import ENV_FILE

# The app reads its settings on import, and the password has no default (it is a secret).
# Without one in the environment or .env, give a dummy one, so the unit tests (which never
# connect) run anywhere. Not when .env has it: a variable set here would win over .env, and
# the integration tests would log in with the dummy password.
if "POSTGRES_PASSWORD" not in os.environ and not dotenv_values(ENV_FILE).get("POSTGRES_PASSWORD"):
    os.environ["POSTGRES_PASSWORD"] = "unit-tests-do-not-connect"

from app.conversations.models import Conversation, Message, MessageRole  # noqa: E402

NOW = datetime(2026, 12, 21, 12, 0, tzinfo=UTC)


def make_conversation(title: str = "Card declines", minutes_ago: int = 0) -> Conversation:
    """An ORM row built in memory, as the repository would return it."""
    at = NOW - timedelta(minutes=minutes_ago)
    return Conversation(id=uuid.uuid4(), title=title, created_at=at, last_message_at=at)


def make_message(
    conversation: Conversation, role: MessageRole, content: str, seq: int = 1
) -> Message:
    """An ORM row built in memory."""
    return Message(
        id=uuid.uuid4(),
        seq=seq,
        conversation_id=conversation.id,
        role=role,
        content=content,
        created_at=conversation.last_message_at,
    )
