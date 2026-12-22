"""FastAPI dependencies shared by the routers. The objects are created in main.lifespan."""

from fastapi import Request
from sqlalchemy.ext.asyncio import AsyncEngine

from app.conversations.service import ConversationService
from app.copilot import Copilot


def get_copilot(request: Request) -> Copilot:
    """The Copilot created at startup. Overridden in tests."""
    copilot: Copilot = request.app.state.copilot
    return copilot


def get_engine(request: Request) -> AsyncEngine:
    """The database engine created at startup. Overridden in tests."""
    engine: AsyncEngine = request.app.state.engine
    return engine


def get_conversation_service(request: Request) -> ConversationService:
    """The conversation service created at startup. Overridden in tests."""
    service: ConversationService = request.app.state.conversations
    return service
