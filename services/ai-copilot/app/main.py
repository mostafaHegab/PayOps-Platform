"""FastAPI application."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.api import chat, health
from app.config import Settings
from app.copilot import Copilot

settings = Settings()


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """One Anthropic client for the process: it keeps a connection pool, closed on shutdown."""
    copilot = Copilot.from_settings(settings)
    app.state.copilot = copilot
    yield
    await copilot.close()


app = FastAPI(
    title="PayOps AI Copilot",
    version="0.1.0",
    # Without an OpenAPI URL, FastAPI serves neither the spec nor /docs.
    openapi_url="/openapi.json" if settings.docs_enabled else None,
    redoc_url=None,
    lifespan=lifespan,
)
app.include_router(health.router)
app.include_router(chat.router)
