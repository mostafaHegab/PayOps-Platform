"""Conversations API: list, read, start, continue, rename and delete Copilot conversations."""

import logging
import uuid
from collections.abc import AsyncIterator
from typing import Annotated, Any

import anthropic
from fastapi import APIRouter, Depends, FastAPI, Query, Request, Response, status
from fastapi.responses import JSONResponse, StreamingResponse

from app.api.dependencies import RequestLanguage, get_conversation_service
from app.conversations.schemas import (
    ConversationOut,
    ConversationPage,
    DeltaOut,
    ErrorOut,
    MessageOut,
    MessagePage,
    RenameConversationRequest,
    SendMessageRequest,
    StreamErrorOut,
    TurnOut,
)
from app.conversations.service import (
    AnswerDelta,
    ConversationNotFoundError,
    ConversationService,
    StreamEvent,
)
from app.copilot import StreamTimeoutError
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
STREAM: Responses = {
    200: {
        "description": (
            "With `Accept: text/event-stream`: server-sent events. `delta` events "
            '(`{"text"}`, the answer as it is written), then `done` (the saved turn, as in '
            'the 201) or `error` (`{"message", "status"}`, nothing saved).'
        ),
        "content": {"text/event-stream": {}},
    }
}

# The same texts as the error handlers below, for errors inside a stream.
NOT_FOUND_MESSAGE = "Conversation not found."
TIMEOUT_MESSAGE = "The model did not answer in time."
UNAVAILABLE_MESSAGE = "The model is unavailable."


@router.get("", responses=BAD_CURSOR)
async def list_conversations(
    service: Service, limit: Limit = 20, cursor: str | None = None
) -> ConversationPage:
    """Conversations, the most recently active first. Pass `nextCursor` as `cursor` for more."""
    page = await service.repository.list_conversations(limit, cursor)
    return ConversationPage(
        items=[ConversationOut.of(row) for row in page.items], next_cursor=page.next_cursor
    )


def _wants_stream(request: Request) -> bool:
    """The client asked for server-sent events (Accept: text/event-stream)."""
    return "text/event-stream" in request.headers.get("accept", "")


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=TurnOut,
    responses={**MODEL_ERRORS, **STREAM},
)
async def start_conversation(
    body: SendMessageRequest, service: Service, request: Request, language: RequestLanguage
) -> TurnOut | StreamingResponse:
    """Start a conversation with its first message. The model answers and titles it."""
    if _wants_stream(request):
        return _event_stream(service.start_stream(body.message, language))
    return TurnOut.of(await service.start(body.message, language))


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
    response_model=TurnOut,
    responses={**NOT_FOUND, **MODEL_ERRORS, **STREAM},
)
async def send_message(
    conversation_id: uuid.UUID,
    body: SendMessageRequest,
    service: Service,
    request: Request,
    language: RequestLanguage,
) -> TurnOut | StreamingResponse:
    """Continue a conversation: the model answers with the recent history as context."""
    if _wants_stream(request):
        # Awaited here: an unknown conversation is a plain 404, before the stream starts.
        return _event_stream(await service.reply_stream(conversation_id, body.message, language))
    return TurnOut.of(await service.reply(conversation_id, body.message, language))


def _event_stream(events: AsyncIterator[StreamEvent]) -> StreamingResponse:
    """Send a turn's events as server-sent events. 200, not 201: nothing exists yet when the
    status goes out (the turn is saved at the end), and a failure comes as an `error` event.
    """
    return StreamingResponse(
        _sse(events),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            # nginx (the console's proxy) buffers responses by default, which would hold the
            # events back; this header turns buffering off for this response only.
            "X-Accel-Buffering": "no",
        },
    )


async def _sse(events: AsyncIterator[StreamEvent]) -> AsyncIterator[str]:
    """Format the events; turn a failure into a last `error` event.

    Once the 200 is sent, the exception handlers can't answer any more, so failures are
    mapped here, with the same texts. When the client disconnects, Starlette cancels this
    generator; the CancelledError isn't caught (it's not an Exception), so it reaches the
    model call and stops it.
    """
    try:
        async for event in events:
            if isinstance(event, AnswerDelta):
                yield _event("delta", DeltaOut(text=event.text))
            else:
                yield _event("done", TurnOut.of(event.turn))
    except ConversationNotFoundError:
        yield _event("error", StreamErrorOut(message=NOT_FOUND_MESSAGE, status=404))
    except (StreamTimeoutError, anthropic.APITimeoutError):
        logger.warning("anthropic stream timed out")
        yield _event("error", StreamErrorOut(message=TIMEOUT_MESSAGE, status=504))
    except anthropic.AnthropicError:
        logger.error("anthropic stream failed", exc_info=True)
        yield _event("error", StreamErrorOut(message=UNAVAILABLE_MESSAGE, status=502))
    except Exception:
        # E.g. the database, when saving the turn. Without an event the client would only see
        # the stream end early.
        logger.exception("streamed turn failed")
        yield _event("error", StreamErrorOut(message="Something went wrong.", status=500))


def _event(name: str, data: DeltaOut | TurnOut | StreamErrorOut) -> str:
    """One server-sent event. The JSON has no newlines, so it fits on one data: line."""
    return f"event: {name}\ndata: {data.model_dump_json(by_alias=True)}\n\n"


def register_error_handlers(app: FastAPI) -> None:
    """Map the domain and model errors to HTTP responses with an ErrorOut body.

    Details (status codes, request ids, missing key) go to the log, never to the client.
    """

    def error(status_code: int, message: str) -> JSONResponse:
        return JSONResponse(status_code=status_code, content=ErrorOut(message=message).model_dump())

    async def not_found(_: Request, __: Exception) -> JSONResponse:
        return error(404, NOT_FOUND_MESSAGE)

    async def bad_cursor(_: Request, __: Exception) -> JSONResponse:
        return error(400, "Invalid cursor.")

    async def timed_out(_: Request, __: Exception) -> JSONResponse:
        logger.warning("anthropic request timed out")
        return error(504, TIMEOUT_MESSAGE)

    async def model_failed(_: Request, exc: Exception) -> JSONResponse:
        logger.error("anthropic request failed", exc_info=exc)
        return error(502, UNAVAILABLE_MESSAGE)

    app.add_exception_handler(ConversationNotFoundError, not_found)
    app.add_exception_handler(InvalidCursorError, bad_cursor)
    # Starlette picks the handler of the most specific class in the exception's MRO, so the
    # timeout (a subclass of AnthropicError) gets its own 504.
    app.add_exception_handler(anthropic.APITimeoutError, timed_out)
    app.add_exception_handler(anthropic.AnthropicError, model_failed)
