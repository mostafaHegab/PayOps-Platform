"""Conversations API: list, read, start, continue, rename and delete Copilot conversations."""

import logging
import uuid
from typing import Annotated, Any

import anthropic
from fastapi import APIRouter, Depends, FastAPI, Query, Request, Response, status
from fastapi.responses import JSONResponse

from app.api.dependencies import get_conversation_service
from app.conversations.schemas import (
    ConversationOut,
    ConversationPage,
    ErrorOut,
    MessageOut,
    MessagePage,
    RenameConversationRequest,
    SendMessageRequest,
    TurnOut,
)
from app.conversations.service import ConversationNotFoundError, ConversationService
from app.pagination import InvalidCursorError

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/conversations", tags=["conversations"])

Service = Annotated[ConversationService, Depends(get_conversation_service)]
# Page sizes: the console asks for 20 conversations and 30 messages at a time.
Limit = Annotated[int, Query(ge=1, le=100)]

# FastAPI's own type for `responses`; without it mypy infers a narrower one.
Responses = dict[int | str, dict[str, Any]]

NOT_FOUND: Responses = {404: {"model": ErrorOut, "description": "No conversation with this id"}}
BAD_CURSOR: Responses = {
    400: {"model": ErrorOut, "description": "The cursor is not one this API issued"}
}
MODEL_ERRORS: Responses = {
    502: {"model": ErrorOut, "description": "The Anthropic API call failed; nothing was saved"},
    504: {"model": ErrorOut, "description": "The model did not answer in time; nothing was saved"},
}


@router.get("", responses=BAD_CURSOR)
async def list_conversations(
    service: Service, limit: Limit = 20, cursor: str | None = None
) -> ConversationPage:
    """Conversations, the most recently active first. Pass `nextCursor` as `cursor` for more."""
    page = await service.repository.list_conversations(limit, cursor)
    return ConversationPage(
        items=[ConversationOut.of(row) for row in page.items], next_cursor=page.next_cursor
    )


@router.post("", status_code=status.HTTP_201_CREATED, responses=MODEL_ERRORS)
async def start_conversation(body: SendMessageRequest, service: Service) -> TurnOut:
    """Start a conversation with its first message. The model answers and titles it."""
    return TurnOut.of(await service.start(body.message))


@router.get("/{conversation_id}", responses=NOT_FOUND)
async def get_conversation(conversation_id: uuid.UUID, service: Service) -> ConversationOut:
    """One conversation, without its messages."""
    row = await service.repository.get_conversation(conversation_id)
    if row is None:
        raise ConversationNotFoundError(str(conversation_id))
    return ConversationOut.of(row)


@router.patch("/{conversation_id}", responses=NOT_FOUND)
async def rename_conversation(
    conversation_id: uuid.UUID, body: RenameConversationRequest, service: Service
) -> ConversationOut:
    """Rename a conversation. Its place in the list (last message time) doesn't change."""
    return ConversationOut.of(await service.rename(conversation_id, body.title))


@router.delete("/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT, responses=NOT_FOUND)
async def delete_conversation(conversation_id: uuid.UUID, service: Service) -> Response:
    """Delete a conversation and all its messages. Can't be undone."""
    await service.delete(conversation_id)
    # An empty 204 body; returning None would make FastAPI write `null`.
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{conversation_id}/messages", responses={**NOT_FOUND, **BAD_CURSOR})
async def list_messages(
    conversation_id: uuid.UUID, service: Service, limit: Limit = 30, cursor: str | None = None
) -> MessagePage:
    """A conversation's messages, newest first. Pass `nextCursor` as `cursor` for older ones."""
    if await service.repository.get_conversation(conversation_id) is None:
        raise ConversationNotFoundError(str(conversation_id))
    page = await service.repository.list_messages(conversation_id, limit, cursor)
    return MessagePage(
        items=[MessageOut.of(row) for row in page.items], next_cursor=page.next_cursor
    )


@router.post(
    "/{conversation_id}/messages",
    status_code=status.HTTP_201_CREATED,
    responses={**NOT_FOUND, **MODEL_ERRORS},
)
async def send_message(
    conversation_id: uuid.UUID, body: SendMessageRequest, service: Service
) -> TurnOut:
    """Continue a conversation: the model answers with the recent history as context."""
    return TurnOut.of(await service.reply(conversation_id, body.message))


def register_error_handlers(app: FastAPI) -> None:
    """Map the domain and model errors to HTTP responses with an ErrorOut body.

    Details (status codes, request ids, missing key) go to the log, never to the client.
    """

    def error(status_code: int, message: str) -> JSONResponse:
        return JSONResponse(status_code=status_code, content=ErrorOut(message=message).model_dump())

    async def not_found(_: Request, __: Exception) -> JSONResponse:
        return error(404, "Conversation not found.")

    async def bad_cursor(_: Request, __: Exception) -> JSONResponse:
        return error(400, "Invalid cursor.")

    async def timed_out(_: Request, __: Exception) -> JSONResponse:
        logger.warning("anthropic request timed out")
        return error(504, "The model did not answer in time.")

    async def model_failed(_: Request, exc: Exception) -> JSONResponse:
        logger.error("anthropic request failed", exc_info=exc)
        return error(502, "The model is unavailable.")

    app.add_exception_handler(ConversationNotFoundError, not_found)
    app.add_exception_handler(InvalidCursorError, bad_cursor)
    # Starlette picks the handler of the most specific class in the exception's MRO, so the
    # timeout (a subclass of AnthropicError) gets its own 504.
    app.add_exception_handler(anthropic.APITimeoutError, timed_out)
    app.add_exception_handler(anthropic.AnthropicError, model_failed)
