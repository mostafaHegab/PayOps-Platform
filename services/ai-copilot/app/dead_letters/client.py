"""Reads dead letters from ledger-worker's HTTP API, which owns them."""

import uuid

import httpx
from pydantic import BaseModel, ValidationError

from app.config import Settings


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

    async def close(self) -> None:
        """Close the connection pool."""
        await self._client.aclose()
