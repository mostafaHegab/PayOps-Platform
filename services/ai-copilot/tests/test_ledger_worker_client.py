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


# ---- Readiness ---------------------------------------------------------------------------------


def _reachable(handler: httpx.MockTransport, timeout: float = 1.5) -> bool:
    async def run() -> bool:
        client = _client(handler)
        try:
            return await client.is_reachable(timeout)
        finally:
            await client.close()

    return asyncio.run(run())


def test_reachable_when_its_healthz_answers_200() -> None:
    paths: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        paths.append(request.url.path)
        return httpx.Response(200, json={"status": "ok"})

    assert _reachable(httpx.MockTransport(handler)) is True
    # Its liveness, not its readiness: whether it can be reached, not its own dependencies.
    assert paths == ["/healthz"]


def test_not_reachable_on_an_error_status_or_no_connection() -> None:
    def refused(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused", request=request)

    assert _reachable(httpx.MockTransport(lambda _: httpx.Response(503))) is False
    assert _reachable(httpx.MockTransport(refused)) is False


def test_not_reachable_when_too_slow() -> None:
    async def slow(request: httpx.Request) -> httpx.Response:
        await asyncio.sleep(1)
        return httpx.Response(200)

    assert _reachable(httpx.MockTransport(slow), timeout=0.05) is False


def test_logs_only_changes(caplog: pytest.LogCaptureFixture) -> None:
    responses = iter([503, 503, 200, 200])

    async def run() -> None:
        client = _client(httpx.MockTransport(lambda _: httpx.Response(next(responses))))
        for _ in range(4):
            await client.is_reachable(1.5)
        await client.close()

    with caplog.at_level("INFO", logger="app.dead_letters.client"):
        asyncio.run(run())

    assert [record.getMessage() for record in caplog.records] == [
        "ledger-worker down: status 503",
        "ledger-worker back up",
    ]
