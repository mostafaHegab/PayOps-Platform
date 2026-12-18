"""FastAPI application."""

from fastapi import FastAPI

from app.api import chat, health
from app.config import Settings

settings = Settings()

app = FastAPI(
    title="PayOps AI Copilot",
    version="0.1.0",
    # Without an OpenAPI URL, FastAPI serves neither the spec nor /docs.
    openapi_url="/openapi.json" if settings.docs_enabled else None,
    redoc_url=None,
)
app.include_router(health.router)
app.include_router(chat.router)
