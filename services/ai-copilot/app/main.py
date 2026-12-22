"""FastAPI application."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.api import conversations, dead_letters, health
from app.config import Settings
from app.conversations.repository import ConversationRepository
from app.conversations.service import ConversationService
from app.copilot import Copilot
from app.db import create_engine, create_sessionmaker
from app.dead_letters.classifier import DeadLetterClassifier
from app.dead_letters.client import LedgerWorkerClient

settings = Settings()


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """One Anthropic client, database pool and ledger-worker client for the process, closed
    on shutdown."""
    copilot = Copilot.from_settings(settings)
    engine = create_engine(settings)
    app.state.copilot = copilot
    app.state.engine = engine
    app.state.conversations = ConversationService(
        ConversationRepository(create_sessionmaker(engine)), copilot
    )
    ledger_worker = LedgerWorkerClient.from_settings(settings)
    app.state.ledger_worker = ledger_worker
    app.state.dead_letter_classifier = DeadLetterClassifier(ledger_worker, copilot, settings)
    yield
    await copilot.close()
    await ledger_worker.close()
    await engine.dispose()


app = FastAPI(
    title="PayOps AI Copilot",
    version="0.1.0",
    # Without an OpenAPI URL, FastAPI serves neither the spec nor /docs.
    openapi_url="/openapi.json" if settings.docs_enabled else None,
    redoc_url=None,
    lifespan=lifespan,
)
app.include_router(health.router)
app.include_router(conversations.router)
app.include_router(dead_letters.router)
conversations.register_error_handlers(app)
dead_letters.register_error_handlers(app)
