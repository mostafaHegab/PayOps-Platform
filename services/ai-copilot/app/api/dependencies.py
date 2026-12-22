"""FastAPI dependencies shared by the routers. The objects are created in main.lifespan."""

from fastapi import Request
from sqlalchemy.ext.asyncio import AsyncEngine

from app.conversations.service import ConversationService
from app.copilot import Copilot
from app.dead_letters.classifier import DeadLetterClassifier
from app.dead_letters.client import LedgerWorkerClient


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


def get_dead_letter_classifier(request: Request) -> DeadLetterClassifier:
    """The dead-letter classifier created at startup. Overridden in tests."""
    classifier: DeadLetterClassifier = request.app.state.dead_letter_classifier
    return classifier


def get_ledger_worker(request: Request) -> LedgerWorkerClient:
    """The ledger-worker client created at startup. Overridden in tests."""
    client: LedgerWorkerClient = request.app.state.ledger_worker
    return client
