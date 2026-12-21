"""Liveness and readiness probes."""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from app.api.dependencies import get_copilot
from app.copilot import Copilot

router = APIRouter(tags=["health"])


class HealthStatus(BaseModel):
    """Body of /healthz."""

    status: Literal["ok"] = "ok"


class ReadinessStatus(BaseModel):
    """Body of /readyz, with 200 (ok) or 503 (unavailable); same shape as in the NestJS services."""

    status: Literal["ok", "unavailable"]
    # One entry per dependency.
    checks: dict[Literal["anthropic"], Literal["up", "down"]]


@router.get("/healthz")
async def healthz() -> HealthStatus:
    """Liveness: the process answers. Never checks dependencies: an Anthropic outage must not
    restart every pod (a restart can't fix it), only take the pods out of the Service."""
    return HealthStatus()


@router.get(
    "/readyz",
    response_model=ReadinessStatus,
    responses={503: {"model": ReadinessStatus, "description": "A dependency is down"}},
)
async def readyz(
    copilot: Annotated[Copilot, Depends(get_copilot)],
) -> ReadinessStatus | JSONResponse:
    """Readiness: the Anthropic API answers with our credentials. 503 takes the pod out of the
    Service (no restart)."""
    if await copilot.is_reachable():
        return ReadinessStatus(status="ok", checks={"anthropic": "up"})
    body = ReadinessStatus(status="unavailable", checks={"anthropic": "down"})
    return JSONResponse(status_code=503, content=body.model_dump())
