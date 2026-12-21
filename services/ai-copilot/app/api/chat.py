"""Chat endpoint: sends the message to a Claude model and returns its answer."""

import logging
from typing import Annotated

import anthropic
from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from pydantic import BaseModel, StringConstraints

from app.api.dependencies import get_copilot
from app.copilot import Copilot

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1", tags=["chat"])


class ChatRequest(BaseModel):
    """Body of POST /api/v1/chat."""

    # Whitespace is stripped before the length check, so a blank message is rejected.
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)]


class ChatResponse(BaseModel):
    """Answer to one chat message."""

    answer: str


class ChatError(BaseModel):
    """Body of a failed chat request. `message`, as in the NestJS services: the console shows it."""

    message: str


@router.post(
    "/chat",
    response_model=ChatResponse,
    responses={
        502: {"model": ChatError, "description": "The Anthropic API call failed"},
        504: {"model": ChatError, "description": "The Anthropic API did not answer in time"},
    },
)
async def chat(
    request: ChatRequest, copilot: Annotated[Copilot, Depends(get_copilot)]
) -> ChatResponse | JSONResponse:
    """Send the message to the model and return its answer."""
    try:
        return ChatResponse(answer=await copilot.answer(request.message))
    # APITimeoutError first: it is a subclass of the errors caught below.
    except anthropic.APITimeoutError:
        logger.warning("anthropic request timed out")
        return JSONResponse(
            status_code=504, content={"message": "The model did not answer in time."}
        )
    except anthropic.AnthropicError:
        # Details (status, request id, missing key) go to the log, not to the client.
        logger.exception("anthropic request failed")
        return JSONResponse(status_code=502, content={"message": "The model is unavailable."})
