import asyncio
import uuid

import httpx
import pytest

from app.dead_letters.client import (
    DeadLetterRecord,
    LedgerWorkerClient,
    LedgerWorkerError,
    LedgerWorkerTimeoutError,
)

ID = uuid.uuid4()
DEAD_LETTER = {
    "id": str(ID),
    "sourceQueue": "ledger-worker.webhook-events",
    "messageId": "mockpay:evt_01",
    "reason": "retries-exhausted",
    "lastError": "QueryFailedError: deadlock detected",
    "attempts": 5,
    "status": "pending",
    "deadLetteredAt": "2026-12-22T10:00:00.000Z",
    "requeuedAt": None,
    "headers": {"x-retry-attempt": 5},
    "body": "{}",
}


def _client(handler: httpx.MockTransport) -> LedgerWorkerClient:
    return LedgerWorkerClient(
        httpx.AsyncClient(base_url="http://ledger-worker:3001", transport=handler, timeout=3)
    )


def _get(handler: httpx.MockTransport) -> DeadLetterRecord | None:
    async def run() -> DeadLetterRecord | None:
        client = _client(handler)
        try:
            return await client.get_dead_letter(ID)
        finally:
            await client.close()

    return asyncio.run(run())


def test_reads_the_dead_letter_by_id() -> None:
    requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(200, json=DEAD_LETTER)

    record = _get(httpx.MockTransport(handler))

    assert str(requests[0].url) == f"http://ledger-worker:3001/dead-letters/{ID}"
    assert record is not None
    assert record.reason == "retries-exhausted"
    assert record.attempts == 5
    # Not even read: never sent to the model.
    assert not hasattr(record, "lastError")


def test_an_unknown_dead_letter_is_none() -> None:
    assert _get(httpx.MockTransport(lambda _: httpx.Response(404, json={}))) is None


@pytest.mark.parametrize(
    "response",
    [
        httpx.Response(500, json={}),
        httpx.Response(200, json={"id": "x"}),
        httpx.Response(200, text="<html>"),
    ],
    ids=["error status", "wrong shape", "not json"],
)
def test_an_unusable_answer_is_an_error(response: httpx.Response) -> None:
    with pytest.raises(LedgerWorkerError):
        _get(httpx.MockTransport(lambda _: response))


def test_a_timeout_is_its_own_error() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("slow", request=request)

    with pytest.raises(LedgerWorkerTimeoutError):
        _get(httpx.MockTransport(handler))


def test_unreachable_is_an_error() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused", request=request)

    with pytest.raises(LedgerWorkerError) as raised:
        _get(httpx.MockTransport(handler))
    assert not isinstance(raised.value, LedgerWorkerTimeoutError)
