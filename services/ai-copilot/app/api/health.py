"""Liveness and readiness probes."""

import asyncio
import logging
from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncEngine

from app.api.dependencies import get_copilot, get_engine
from app.copilot import READINESS_CHECK_TIMEOUT_SECONDS, Copilot
from app.db import ping

logger = logging.getLogger(__name__)

router = APIRouter(tags=["health"])

Status = Literal["up", "down"]


class HealthStatus(BaseModel):
    """Body of /healthz."""

    status: Literal["ok"] = "ok"


class ReadinessStatus(BaseModel):
    """Body of /readyz, with 200 (ok) or 503 (unavailable); same shape as in the NestJS services."""

    status: Literal["ok", "unavailable"]
    # One entry per dependency.
    checks: dict[Literal["postgres", "anthropic"], Status]


@router.get("/healthz")
async def healthz() -> HealthStatus:
    """Liveness: the process answers. Never checks dependencies: an outage must not restart
    every pod (a restart can't fix it), only take the pods out of the Service."""
    return HealthStatus()


@router.get(
    "/readyz",
    response_model=ReadinessStatus,
    responses={503: {"model": ReadinessStatus, "description": "A dependency is down"}},
)
async def readyz(
    copilot: Annotated[Copilot, Depends(get_copilot)],
    engine: Annotated[AsyncEngine, Depends(get_engine)],
) -> ReadinessStatus | JSONResponse:
    """Readiness: Postgres and the Anthropic API both answer. The checks run in parallel, so
    this answers within about 1.5 s. 503 takes the pod out of the Service (no restart)."""
    postgres, anthropic_up = await asyncio.gather(_postgres(engine), copilot.is_reachable())
    checks: dict[Literal["postgres", "anthropic"], Status] = {
        "postgres": postgres,
        "anthropic": "up" if anthropic_up else "down",
    }
    if all(value == "up" for value in checks.values()):
        return ReadinessStatus(status="ok", checks=checks)
    body = ReadinessStatus(status="unavailable", checks=checks)
    return JSONResponse(status_code=503, content=body.model_dump())


async def _postgres(engine: AsyncEngine) -> Status:
    """SELECT 1 on a pooled connection, within READINESS_CHECK_TIMEOUT_SECONDS."""
    try:
        async with asyncio.timeout(READINESS_CHECK_TIMEOUT_SECONDS):
            await ping(engine)
    except Exception as error:  # noqa: BLE001 - any failure means "down"; the type is logged
        logger.warning("postgres down: %s", type(error).__name__)
        return "down"
    return "up"
