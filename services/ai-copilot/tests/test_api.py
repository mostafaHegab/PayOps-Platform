from collections.abc import Iterator

import anthropic
import httpx2
import pytest
from fastapi.testclient import TestClient

from app.api.dependencies import get_copilot
from app.main import app

# No `with`: the lifespan doesn't run, so no real Anthropic client is created.
client = TestClient(app)

_REQUEST = httpx2.Request("POST", "https://api.anthropic.com/v1/messages")


class FakeCopilot:
    """Stands in for app.copilot.Copilot: returns `answer`, or raises `error`."""

    def __init__(self, answer: str = "", error: Exception | None = None) -> None:
        self.answer_text = answer
        self.error = error
        self.messages: list[str] = []
        self.reachable = True

    async def is_reachable(self) -> bool:
        return self.reachable

    async def answer(self, message: str) -> str:
        self.messages.append(message)
        if self.error is not None:
            raise self.error
        return self.answer_text


@pytest.fixture
def copilot() -> Iterator[FakeCopilot]:
    fake = FakeCopilot(answer="A webhook is retried until it is acknowledged.")
    app.dependency_overrides[get_copilot] = lambda: fake
    yield fake
    app.dependency_overrides.clear()


def _status_error(cls: type[anthropic.APIStatusError], status: int) -> anthropic.APIStatusError:
    return cls("error", response=httpx2.Response(status, request=_REQUEST), body=None)


def test_healthz_does_not_check_anthropic(copilot: FakeCopilot) -> None:
    copilot.reachable = False

    response = client.get("/healthz")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_readyz_when_anthropic_is_up(copilot: FakeCopilot) -> None:
    response = client.get("/readyz")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "checks": {"anthropic": "up"}}


def test_readyz_when_anthropic_is_down(copilot: FakeCopilot) -> None:
    copilot.reachable = False

    response = client.get("/readyz")

    assert response.status_code == 503
    assert response.json() == {"status": "unavailable", "checks": {"anthropic": "down"}}


def test_chat_returns_the_model_answer(copilot: FakeCopilot) -> None:
    response = client.post("/api/v1/chat", json={"message": "  Why did this payment fail?  "})

    assert response.status_code == 200
    assert response.json() == {"answer": "A webhook is retried until it is acknowledged."}
    # The message is sent trimmed, as validated.
    assert copilot.messages == ["Why did this payment fail?"]


@pytest.mark.parametrize(
    ("error", "status"),
    [
        (anthropic.APITimeoutError(request=_REQUEST), 504),
        (_status_error(anthropic.RateLimitError, 429), 502),
        (_status_error(anthropic.AuthenticationError, 401), 502),
        (anthropic.APIConnectionError(request=_REQUEST), 502),
        (anthropic.CredentialsError("no credentials"), 502),
    ],
    ids=["timeout", "rate limited", "bad key", "connection", "no credentials"],
)
def test_chat_maps_model_errors(copilot: FakeCopilot, error: Exception, status: int) -> None:
    copilot.error = error

    response = client.post("/api/v1/chat", json={"message": "hello"})

    assert response.status_code == status
    assert set(response.json()) == {"message"}


@pytest.mark.parametrize(
    "body",
    [{}, {"message": ""}, {"message": "   "}, {"message": "x" * 4001}],
    ids=["missing", "empty", "blank", "too long"],
)
def test_chat_rejects_an_invalid_message(copilot: FakeCopilot, body: dict[str, str]) -> None:
    assert client.post("/api/v1/chat", json=body).status_code == 422
    assert copilot.messages == []
