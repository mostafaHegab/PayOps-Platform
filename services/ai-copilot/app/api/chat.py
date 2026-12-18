"""Chat endpoint. Stub: it validates the request and returns a fixed answer."""

from typing import Annotated

from fastapi import APIRouter
from pydantic import BaseModel, StringConstraints

router = APIRouter(prefix="/api/v1", tags=["chat"])

STUB_ANSWER = "The AI Copilot is not implemented yet."


class ChatRequest(BaseModel):
    """Body of POST /api/v1/chat."""

    # Whitespace is stripped before the length check, so a blank message is rejected.
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)]


class ChatResponse(BaseModel):
    """Answer to one chat message."""

    answer: str


@router.post("/chat")
async def chat(request: ChatRequest) -> ChatResponse:
    """Stub: returns the same answer for every valid message. No model is called."""
    return ChatResponse(answer=STUB_ANSWER)
