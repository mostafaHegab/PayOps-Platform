"""Liveness and readiness probes."""

import asyncio
import logging
from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncEngine

from app.api.dependencies import get_copilot, get_engine, get_ledger_worker
from app.copilot import READINESS_CHECK_TIMEOUT_SECONDS, Copilot
from app.db import ping
from app.dead_letters.client import LedgerWorkerClient

logger = logging.getLogger(__name__)

router = APIRouter(tags=["health"])

Status = Literal["up", "down"]
Check = Literal["postgres", "anthropic", "ledger-worker"]
# The checks that decide 200 or 503. ledger-worker is only reported: only classifying dead
# letters needs it, and a 503 would take every pod out of the Service, the chat included.
REQUIRED: tuple[Check, ...] = ("postgres", "anthropic")


class HealthStatus(BaseModel):
    """Body of /healthz."""

    status: Literal["ok"] = "ok"


class ReadinessStatus(BaseModel):
    """Body of /readyz, with 200 (ok) or 503 (unavailable); same shape as in the NestJS services."""

    status: Literal["ok", "unavailable"]
    # One entry per dependency, required or not (REQUIRED decides the status).
    checks: dict[Check, Status]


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
    ledger_worker: Annotated[LedgerWorkerClient, Depends(get_ledger_worker)],
) -> ReadinessStatus | JSONResponse:
    """Readiness: Postgres and the Anthropic API both answer; ledger-worker is reported too,
    without affecting the status. The checks run in parallel, so this answers within about
    1.5 s. 503 takes the pod out of the Service (no restart)."""
    postgres, anthropic_up, ledger_worker_up = await asyncio.gather(
        _postgres(engine),
        copilot.is_reachable(),
        ledger_worker.is_reachable(READINESS_CHECK_TIMEOUT_SECONDS),
    )
    checks: dict[Check, Status] = {
        "postgres": postgres,
        "anthropic": "up" if anthropic_up else "down",
        "ledger-worker": "up" if ledger_worker_up else "down",
    }
    if all(checks[name] == "up" for name in REQUIRED):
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
