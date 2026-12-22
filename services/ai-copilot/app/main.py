"""FastAPI application."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.api import conversations, health
from app.config import Settings
from app.conversations.repository import ConversationRepository
from app.conversations.service import ConversationService
from app.copilot import Copilot
from app.db import create_engine, create_sessionmaker

settings = Settings()


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """One Anthropic client and one database pool for the process, closed on shutdown."""
    copilot = Copilot.from_settings(settings)
    engine = create_engine(settings)
    app.state.copilot = copilot
    app.state.engine = engine
    app.state.conversations = ConversationService(
        ConversationRepository(create_sessionmaker(engine)), copilot
    )
    yield
    await copilot.close()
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
conversations.register_error_handlers(app)
