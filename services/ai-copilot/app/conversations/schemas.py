"""Request and response bodies of the conversations API. JSON fields are camelCase."""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, StringConstraints
from pydantic.alias_generators import to_camel

from app.conversations.models import Conversation, Message
from app.conversations.repository import Turn
from app.copilot import TITLE_MAX_LENGTH


class ApiModel(BaseModel):
    """camelCase in JSON (last_message_at -> lastMessageAt), as in the NestJS services' APIs.

    FastAPI writes responses by alias; populate_by_name lets the code use the Python names.
    """

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class SendMessageRequest(ApiModel):
    """Body of POST /conversations and POST /conversations/{id}/messages."""

    # Whitespace is stripped before the length check, so a blank message is rejected.
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)]


class RenameConversationRequest(ApiModel):
    """Body of PATCH /conversations/{id}."""

    # Same limit as the model's titles; stripped first, so a blank title is rejected.
    title: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=TITLE_MAX_LENGTH)
    ]


class ConversationOut(ApiModel):
    """A conversation, without its messages."""

    id: uuid.UUID
    title: str
    created_at: datetime
    last_message_at: datetime

    @classmethod
    def of(cls, row: Conversation) -> "ConversationOut":
        """From the ORM row."""
        return cls(
            id=row.id,
            title=row.title,
            created_at=row.created_at,
            last_message_at=row.last_message_at,
        )


class MessageOut(ApiModel):
    """One message of a conversation."""

    id: uuid.UUID
    role: Literal["user", "assistant"]
    content: str
    created_at: datetime

    @classmethod
    def of(cls, row: Message) -> "MessageOut":
        """From the ORM row."""
        role: Literal["user", "assistant"] = "assistant" if row.role == "assistant" else "user"
        return cls(id=row.id, role=role, content=row.content, created_at=row.created_at)


class TurnOut(ApiModel):
    """Answer to a sent message: the conversation after the turn, and the turn's messages."""

    conversation: ConversationOut
    # The user's message, then the answer.
    messages: list[MessageOut]

    @classmethod
    def of(cls, turn: Turn) -> "TurnOut":
        """From the saved turn."""
        return cls(
            conversation=ConversationOut.of(turn.conversation),
            messages=[MessageOut.of(turn.user_message), MessageOut.of(turn.assistant_message)],
        )


class ConversationPage(ApiModel):
    """A page of conversations, the most recently active first."""

    items: list[ConversationOut]
    # Pass as `cursor` for the next page; null on the last page.
    next_cursor: str | None


class MessagePage(ApiModel):
    """A page of messages, newest first."""

    items: list[MessageOut]
    next_cursor: str | None


class DeltaOut(ApiModel):
    """Data of a `delta` event: the next piece of the answer (Markdown, split anywhere)."""

    text: str


class StreamErrorOut(ApiModel):
    """Data of an `error` event: the stream failed after it started; nothing was saved."""

    message: str
    # The status the same failure gets without streaming (404, 502, 504, 500): the response's
    # own status was already sent, as 200.
    status: int


class ErrorOut(BaseModel):
    """Body of an error. `message`, as in the NestJS services: the console shows it."""

    message: str
