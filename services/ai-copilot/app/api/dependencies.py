"""FastAPI dependencies shared by the routers."""

from fastapi import Request

from app.copilot import Copilot


def get_copilot(request: Request) -> Copilot:
    """The Copilot created at startup (main.lifespan). Overridden in tests."""
    copilot: Copilot = request.app.state.copilot
    return copilot
