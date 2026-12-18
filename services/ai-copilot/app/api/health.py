"""Liveness and readiness probes."""

from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter(tags=["health"])


class HealthStatus(BaseModel):
    """Body of /healthz."""

    status: Literal["ok"] = "ok"


class ReadinessStatus(BaseModel):
    """Body of /readyz; same shape as in the NestJS services."""

    status: Literal["ok"] = "ok"
    # One entry per dependency ("postgres": "up"). Empty: the service has none yet.
    checks: dict[str, Literal["up", "down"]] = {}


@router.get("/healthz")
async def healthz() -> HealthStatus:
    """Liveness: the process answers. Never checks dependencies."""
    return HealthStatus()


@router.get("/readyz")
async def readyz() -> ReadinessStatus:
    """Readiness: can the service take traffic? Always yes until it has a dependency to check."""
    return ReadinessStatus()
