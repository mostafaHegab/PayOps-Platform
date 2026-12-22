"""Reads dead letters from ledger-worker's HTTP API, which owns them."""

import asyncio
import logging
import uuid

import httpx
from pydantic import BaseModel, ValidationError

from app.config import Settings

logger = logging.getLogger(__name__)


class LedgerWorkerError(Exception):
    """ledger-worker couldn't be asked: unreachable, an error status, or an unexpected body."""


class LedgerWorkerTimeoutError(LedgerWorkerError):
    """ledger-worker didn't answer within ledger_worker_timeout_seconds."""


class DeadLetterRecord(BaseModel):
    """The fields of GET /dead-letters/{id} this service reads (the others are ignored).

    lastError and headers are left out on purpose: they are never sent to the model (see
    facts.py), so they aren't read either.
    """

    id: uuid.UUID
    sourceQueue: str  # noqa: N815 (ledger-worker's JSON field name)
    reason: str
    attempts: int | None
    body: str


class LedgerWorkerClient:
    """One connection pool to ledger-worker for the process; close() on shutdown."""

    def __init__(self, client: httpx.AsyncClient) -> None:
        """Wrap an existing client, so tests can pass one with a mock transport.

        :param client: With base_url and timeout set (from_settings does).
        """
        self._client = client
        # Last readiness result, so the log shows changes only. None: not checked yet.
        self._last_reachable: bool | None = None

    @classmethod
    def from_settings(cls, settings: Settings) -> "LedgerWorkerClient":
        """A client for settings.ledger_worker_url, with its timeout.

        :param settings: The service settings.
        :returns: A client that owns its connection pool.
        """
        return cls(
            httpx.AsyncClient(
                base_url=settings.ledger_worker_url,
                # One limit for each phase (connect, write, read, pool), as for the NestJS
                # services' outbound calls. No retries: the user can click again.
                timeout=settings.ledger_worker_timeout_seconds,
            )
        )

    async def get_dead_letter(self, dead_letter_id: uuid.UUID) -> DeadLetterRecord | None:
        """Fetch one dead letter.

        :param dead_letter_id: Its id.
        :returns: The dead letter, or None if ledger-worker has none with this id (404).
        :raises LedgerWorkerTimeoutError: No answer in time.
        :raises LedgerWorkerError: Unreachable, any other error status, or a body that isn't
            a dead letter.
        """
        try:
            response = await self._client.get(f"/dead-letters/{dead_letter_id}")
        except httpx.TimeoutException as error:
            raise LedgerWorkerTimeoutError("ledger-worker timed out") from error
        except httpx.HTTPError as error:
            raise LedgerWorkerError(f"ledger-worker unreachable: {type(error).__name__}") from error
        if response.status_code == httpx.codes.NOT_FOUND:
            return None
        if response.status_code != httpx.codes.OK:
            raise LedgerWorkerError(f"ledger-worker answered {response.status_code}")
        try:
            return DeadLetterRecord.model_validate_json(response.content)
        except ValidationError as error:
            raise LedgerWorkerError("ledger-worker sent an unexpected body") from error

    async def is_reachable(self, timeout_seconds: float) -> bool:
        """Check that ledger-worker answers: GET /healthz, for /readyz.

        Its /healthz, not its /readyz: the question is whether this service can reach it.
        Its /readyz queries its own Postgres and RabbitMQ, which its own probe already does;
        asking again from every probe of every ai-copilot pod would only add load. Logs only
        changes (down, back up), not every probe.

        :param timeout_seconds: The whole check, connecting included.
        :returns: True if it answered 200 in time.
        """
        try:
            # asyncio.timeout bounds the whole call; the client's timeout is per phase.
            async with asyncio.timeout(timeout_seconds):
                response = await self._client.get("/healthz")
            up = response.status_code == httpx.codes.OK
            failure = f"status {response.status_code}"
        except (httpx.HTTPError, TimeoutError) as error:
            up = False
            failure = type(error).__name__
        if not up and self._last_reachable is not False:
            logger.warning("ledger-worker down: %s", failure)
        if up and self._last_reachable is False:
            logger.info("ledger-worker back up")
        self._last_reachable = up
        return up

    async def close(self) -> None:
        """Close the connection pool."""
        await self._client.aclose()
