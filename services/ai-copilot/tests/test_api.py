import json
import uuid
from collections.abc import AsyncIterator, Iterator
from typing import cast

import anthropic
import httpx2
import pytest
from fastapi.testclient import TestClient

from app.api import health
from app.api.dependencies import (
    get_conversation_service,
    get_copilot,
    get_engine,
    get_ledger_worker,
)
from app.conversations.models import Conversation, Message, MessageRole
from app.conversations.repository import Page, Turn
from app.conversations.service import (
    AnswerDelta,
    ConversationNotFoundError,
    StreamEvent,
    TurnSaved,
)
from app.copilot import READINESS_CHECK_TIMEOUT_SECONDS, StreamTimeoutError
from app.language import Language
from app.main import app
from app.pagination import InvalidCursorError
from tests.conftest import make_conversation, make_message

# No `with`: the lifespan doesn't run, so no real client or database pool is created.
client = TestClient(app)

_REQUEST = httpx2.Request("POST", "https://api.anthropic.com/v1/messages")


def _turn(conversation: Conversation, text: str = "hello", answer: str = "Hi!") -> Turn:
    return Turn(
        conversation,
        make_message(conversation, MessageRole.USER, text, seq=1),
        make_message(conversation, MessageRole.ASSISTANT, answer, seq=2),
    )


class FakeRepository:
    """The read side of ConversationRepository, from in-memory rows."""

    def __init__(self) -> None:
        self.conversations: dict[uuid.UUID, Conversation] = {}
        self.page_error: Exception | None = None
        self.list_calls: list[tuple[int, str | None]] = []

    async def list_conversations(self, limit: int, cursor: str | None) -> Page[Conversation]:
        self.list_calls.append((limit, cursor))
        if self.page_error:
            raise self.page_error
        return Page(list(self.conversations.values()), next_cursor="next")

    async def get_conversation(self, conversation_id: uuid.UUID) -> Conversation | None:
        return self.conversations.get(conversation_id)

    async def list_messages(
        self, conversation_id: uuid.UUID, limit: int, cursor: str | None
    ) -> Page[Message]:
        if self.page_error:
            raise self.page_error
        conversation = self.conversations[conversation_id]
        return Page(
            [
                make_message(conversation, MessageRole.ASSISTANT, "Hi!", seq=2),
                make_message(conversation, MessageRole.USER, "hello", seq=1),
            ],
            next_cursor=None,
        )


class FakeService:
    """Stands in for ConversationService: returns `turn`, or raises `error`."""

    def __init__(self) -> None:
        self.repository = FakeRepository()
        self.error: Exception | None = None
        self.started: list[str] = []
        self.replies: list[tuple[uuid.UUID, str]] = []
        self.languages: list[Language] = []

    async def start(self, message: str, language: Language) -> Turn:
        self.languages.append(language)
        self.started.append(message)
        if self.error:
            raise self.error
        return _turn(make_conversation(title="Greeting"), text=message)

    async def reply(self, conversation_id: uuid.UUID, message: str, language: Language) -> Turn:
        self.languages.append(language)
        self.replies.append((conversation_id, message))
        if self.error:
            raise self.error
        return _turn(self.repository.conversations[conversation_id], text=message)

    async def start_stream(self, message: str, language: Language) -> AsyncIterator[StreamEvent]:
        self.languages.append(language)
        self.started.append(message)
        yield AnswerDelta("Hi")
        yield AnswerDelta("!")
        if self.error:
            raise self.error
        yield TurnSaved(_turn(make_conversation(title="Greeting"), text=message))

    async def reply_stream(
        self, conversation_id: uuid.UUID, message: str, language: Language
    ) -> AsyncIterator[StreamEvent]:
        self.languages.append(language)
        conversation = self.repository.conversations.get(conversation_id)
        if conversation is None:
            raise ConversationNotFoundError(str(conversation_id))
        self.replies.append((conversation_id, message))
        return self._events(conversation, message)

    async def _events(self, conversation: Conversation, message: str) -> AsyncIterator[StreamEvent]:
        yield AnswerDelta("Hi!")
        if self.error:
            raise self.error
        yield TurnSaved(_turn(conversation, text=message))

    async def rename(self, conversation_id: uuid.UUID, title: str) -> Conversation:
        conversation = self.repository.conversations.get(conversation_id)
        if conversation is None:
            raise ConversationNotFoundError(str(conversation_id))
        conversation.title = title
        return conversation

    async def delete(self, conversation_id: uuid.UUID) -> None:
        if self.repository.conversations.pop(conversation_id, None) is None:
            raise ConversationNotFoundError(str(conversation_id))


class FakeLedgerWorker:
    def __init__(self) -> None:
        self.reachable = True
        self.timeouts: list[float] = []

    async def is_reachable(self, timeout_seconds: float) -> bool:
        self.timeouts.append(timeout_seconds)
        return self.reachable


class FakeCopilot:
    def __init__(self) -> None:
        self.reachable = True
        # The probes' other remote dependency, set up by the same fixture.
        self.ledger_worker = FakeLedgerWorker()

    async def is_reachable(self) -> bool:
        return self.reachable


@pytest.fixture
def service() -> Iterator[FakeService]:
    fake = FakeService()
    app.dependency_overrides[get_conversation_service] = lambda: fake
    yield fake
    app.dependency_overrides.clear()


@pytest.fixture
def copilot(monkeypatch: pytest.MonkeyPatch) -> Iterator[FakeCopilot]:
    fake = FakeCopilot()
    app.dependency_overrides[get_copilot] = lambda: fake
    app.dependency_overrides[get_engine] = lambda: None
    app.dependency_overrides[get_ledger_worker] = lambda: fake.ledger_worker
    yield fake
    app.dependency_overrides.clear()


def _status_error(cls: type[anthropic.APIStatusError], status: int) -> anthropic.APIStatusError:
    return cls("error", response=httpx2.Response(status, request=_REQUEST), body=None)


# ---- Probes ---------------------------------------------------------------------------------


def _postgres(up: bool, monkeypatch: pytest.MonkeyPatch) -> None:
    async def ping(_: object) -> None:
        if not up:
            raise OSError("connection refused")

    monkeypatch.setattr(health, "ping", ping)


def test_healthz_does_not_check_dependencies(
    copilot: FakeCopilot, monkeypatch: pytest.MonkeyPatch
) -> None:
    copilot.reachable = False
    _postgres(False, monkeypatch)

    response = client.get("/healthz")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def _checks(postgres: str, anthropic_: str, ledger_worker: str) -> dict[str, str]:
    return {"postgres": postgres, "anthropic": anthropic_, "ledger-worker": ledger_worker}


@pytest.mark.parametrize(
    ("postgres", "anthropic_up", "ledger_worker_up", "status", "body"),
    [
        (True, True, True, 200, {"status": "ok", "checks": _checks("up", "up", "up")}),
        (False, True, True, 503, {"status": "unavailable", "checks": _checks("down", "up", "up")}),
        (True, False, True, 503, {"status": "unavailable", "checks": _checks("up", "down", "up")}),
        # Reported, but not required: only classifying dead letters needs ledger-worker.
        (True, True, False, 200, {"status": "ok", "checks": _checks("up", "up", "down")}),
        (
            False,
            False,
            False,
            503,
            {"status": "unavailable", "checks": _checks("down", "down", "down")},
        ),
    ],
    ids=["all up", "postgres down", "anthropic down", "ledger-worker down", "all down"],
)
def test_readyz(
    copilot: FakeCopilot,
    monkeypatch: pytest.MonkeyPatch,
    postgres: bool,
    anthropic_up: bool,
    ledger_worker_up: bool,
    status: int,
    body: dict[str, object],
) -> None:
    _postgres(postgres, monkeypatch)
    copilot.reachable = anthropic_up
    copilot.ledger_worker.reachable = ledger_worker_up

    response = client.get("/readyz")

    assert response.status_code == status
    assert response.json() == body
    # Within the same limit as the other checks.
    assert copilot.ledger_worker.timeouts == [READINESS_CHECK_TIMEOUT_SECONDS]


# ---- Conversations ----------------------------------------------------------------------------


def test_start_returns_the_conversation_and_both_messages(service: FakeService) -> None:
    response = client.post("/api/v1/conversations", json={"message": "  hello  "})

    assert response.status_code == 201
    body = response.json()
    assert body["conversation"]["title"] == "Greeting"
    # camelCase in JSON
    assert set(body["conversation"]) == {"id", "title", "createdAt", "lastMessageAt"}
    assert [(m["role"], m["content"]) for m in body["messages"]] == [
        ("user", "hello"),
        ("assistant", "Hi!"),
    ]
    # The message is sent trimmed, as validated.
    assert service.started == ["hello"]


@pytest.mark.parametrize(
    "body",
    [{}, {"message": ""}, {"message": "   "}, {"message": "x" * 4001}],
    ids=["missing", "empty", "blank", "too long"],
)
def test_start_rejects_an_invalid_message(service: FakeService, body: dict[str, str]) -> None:
    assert client.post("/api/v1/conversations", json=body).status_code == 422
    assert service.started == []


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
def test_model_errors_are_mapped(service: FakeService, error: Exception, status: int) -> None:
    service.error = error

    response = client.post("/api/v1/conversations", json={"message": "hello"})

    assert response.status_code == status
    assert set(response.json()) == {"message"}


def test_list_conversations(service: FakeService) -> None:
    conversation = make_conversation()
    service.repository.conversations[conversation.id] = conversation

    response = client.get("/api/v1/conversations", params={"limit": 5, "cursor": "abc"})

    assert response.status_code == 200
    assert response.json()["nextCursor"] == "next"
    assert [item["id"] for item in response.json()["items"]] == [str(conversation.id)]
    assert service.repository.list_calls == [(5, "abc")]


def test_list_conversations_uses_a_default_page_size(service: FakeService) -> None:
    client.get("/api/v1/conversations")

    assert service.repository.list_calls == [(20, None)]


@pytest.mark.parametrize("limit", [0, 101])
def test_list_conversations_rejects_a_bad_limit(service: FakeService, limit: int) -> None:
    assert client.get("/api/v1/conversations", params={"limit": limit}).status_code == 422


def test_an_invalid_cursor_is_a_400(service: FakeService) -> None:
    service.repository.page_error = InvalidCursorError("x")

    response = client.get("/api/v1/conversations", params={"cursor": "x"})

    assert response.status_code == 400
    assert response.json() == {"message": "Invalid cursor."}


def test_get_conversation(service: FakeService) -> None:
    conversation = make_conversation(title="Refunds")
    service.repository.conversations[conversation.id] = conversation

    response = client.get(f"/api/v1/conversations/{conversation.id}")

    assert response.status_code == 200
    assert response.json()["title"] == "Refunds"


def test_an_unknown_conversation_is_a_404(service: FakeService) -> None:
    unknown = uuid.uuid4()

    assert client.get(f"/api/v1/conversations/{unknown}").status_code == 404
    assert client.get(f"/api/v1/conversations/{unknown}/messages").status_code == 404


def test_a_malformed_id_is_a_422(service: FakeService) -> None:
    assert client.get("/api/v1/conversations/not-a-uuid").status_code == 422


def test_rename_returns_the_conversation_with_the_new_title(service: FakeService) -> None:
    conversation = make_conversation(title="Card declines")
    service.repository.conversations[conversation.id] = conversation

    response = client.patch(
        f"/api/v1/conversations/{conversation.id}", json={"title": "  Declines in May  "}
    )

    assert response.status_code == 200
    # Stripped by the request model before it reaches the service.
    assert response.json()["title"] == "Declines in May"
    assert response.json()["lastMessageAt"] == conversation.last_message_at.isoformat().replace(
        "+00:00", "Z"
    )


@pytest.mark.parametrize(
    "body", [{"title": "   "}, {"title": "x" * 81}, {}], ids=["blank", "too long", "missing"]
)
def test_rename_rejects_an_invalid_title(service: FakeService, body: dict[str, str]) -> None:
    conversation = make_conversation()
    service.repository.conversations[conversation.id] = conversation

    assert client.patch(f"/api/v1/conversations/{conversation.id}", json=body).status_code == 422


def test_rename_an_unknown_conversation_is_a_404(service: FakeService) -> None:
    response = client.patch(f"/api/v1/conversations/{uuid.uuid4()}", json={"title": "New"})

    assert response.status_code == 404
    assert response.json() == {"message": "Conversation not found."}


def test_delete_is_a_204_with_no_body(service: FakeService) -> None:
    conversation = make_conversation()
    service.repository.conversations[conversation.id] = conversation

    response = client.delete(f"/api/v1/conversations/{conversation.id}")

    assert response.status_code == 204
    assert response.content == b""
    assert conversation.id not in service.repository.conversations


def test_delete_an_unknown_conversation_is_a_404(service: FakeService) -> None:
    assert client.delete(f"/api/v1/conversations/{uuid.uuid4()}").status_code == 404


def test_list_messages_newest_first(service: FakeService) -> None:
    conversation = make_conversation()
    service.repository.conversations[conversation.id] = conversation

    response = client.get(f"/api/v1/conversations/{conversation.id}/messages")

    assert response.status_code == 200
    assert [m["content"] for m in response.json()["items"]] == ["Hi!", "hello"]
    assert response.json()["nextCursor"] is None


def test_send_message_continues_the_conversation(service: FakeService) -> None:
    conversation = make_conversation()
    service.repository.conversations[conversation.id] = conversation

    response = client.post(
        f"/api/v1/conversations/{conversation.id}/messages", json={"message": "and then?"}
    )

    assert response.status_code == 201
    assert [m["content"] for m in response.json()["messages"]] == ["and then?", "Hi!"]
    assert service.replies == [(conversation.id, "and then?")]


def test_send_message_to_an_unknown_conversation_is_a_404(service: FakeService) -> None:
    service.error = ConversationNotFoundError("x")

    response = client.post(f"/api/v1/conversations/{uuid.uuid4()}/messages", json={"message": "hi"})

    assert response.status_code == 404
    assert response.json() == {"message": "Conversation not found."}


def test_the_old_chat_endpoint_is_gone() -> None:
    assert client.post("/api/v1/chat", json={"message": "hi"}).status_code == 404


def test_a_failed_first_answer_is_a_504_through_the_real_service() -> None:
    """The real ConversationService behind the API: its TaskGroup must not turn the model's
    error into a 500."""
    from app.conversations.repository import ConversationRepository
    from app.conversations.service import ConversationService
    from app.copilot import Copilot

    class TimingOutCopilot:
        async def answer(self, history: object, message: str, language: object) -> str:
            raise anthropic.APITimeoutError(request=_REQUEST)

        async def title(self, message: str) -> str:
            return "never used"

    real = ConversationService(
        cast(ConversationRepository, FakeRepository()), cast(Copilot, TimingOutCopilot())
    )
    app.dependency_overrides[get_conversation_service] = lambda: real
    try:
        response = client.post("/api/v1/conversations", json={"message": "hello"})
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 504
    assert response.json() == {"message": "The model did not answer in time."}


# ---- Streaming ---------------------------------------------------------------------------------

STREAM = {"Accept": "text/event-stream"}


def _events(body: str) -> list[tuple[str, dict[str, object]]]:
    """Parse server-sent events: blocks separated by a blank line, `event:` and `data:` lines."""
    events = []
    for block in body.strip().split("\n\n"):
        lines = dict(line.split(": ", 1) for line in block.split("\n"))
        events.append((lines["event"], json.loads(lines["data"])))
    return events


def test_start_streams_the_answer_then_the_saved_turn(service: FakeService) -> None:
    response = client.post("/api/v1/conversations", json={"message": "hello"}, headers=STREAM)

    # 200: the status goes out before anything is saved.
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")
    assert response.headers["x-accel-buffering"] == "no"
    assert response.headers["cache-control"] == "no-cache"
    events = _events(response.text)
    assert events[:2] == [("delta", {"text": "Hi"}), ("delta", {"text": "!"})]
    name, done = events[2]
    assert name == "done"
    # The same body as the JSON 201, camelCase.
    assert done["conversation"]["title"] == "Greeting"  # type: ignore[index]
    assert [m["role"] for m in done["messages"]] == ["user", "assistant"]  # type: ignore[attr-defined]


def test_without_the_accept_header_the_answer_is_json_as_before(service: FakeService) -> None:
    response = client.post("/api/v1/conversations", json={"message": "hello"})

    assert response.status_code == 201
    assert response.headers["content-type"] == "application/json"


@pytest.mark.parametrize(
    ("error", "message", "status"),
    [
        (StreamTimeoutError("quiet"), "The model did not answer in time.", 504),
        (anthropic.APITimeoutError(request=_REQUEST), "The model did not answer in time.", 504),
        (anthropic.APIConnectionError(request=_REQUEST), "The model is unavailable.", 502),
        (ConversationNotFoundError("x"), "Conversation not found.", 404),
        (RuntimeError("database down"), "Something went wrong.", 500),
    ],
    ids=["idle or total limit", "sdk timeout", "api error", "deleted meanwhile", "anything else"],
)
def test_a_failure_during_the_stream_is_a_last_error_event(
    service: FakeService, error: Exception, message: str, status: int
) -> None:
    service.error = error

    response = client.post("/api/v1/conversations", json={"message": "hello"}, headers=STREAM)

    assert response.status_code == 200
    events = _events(response.text)
    assert events[-1] == ("error", {"message": message, "status": status})
    assert all(name != "done" for name, _ in events)


def test_an_invalid_message_is_a_422_before_any_stream(service: FakeService) -> None:
    response = client.post("/api/v1/conversations", json={"message": " "}, headers=STREAM)

    assert response.status_code == 422
    assert service.started == []


def test_send_message_streams(service: FakeService) -> None:
    conversation = make_conversation()
    service.repository.conversations[conversation.id] = conversation

    response = client.post(
        f"/api/v1/conversations/{conversation.id}/messages",
        json={"message": "more"},
        headers=STREAM,
    )

    assert response.status_code == 200
    assert [name for name, _ in _events(response.text)] == ["delta", "done"]
    assert service.replies == [(conversation.id, "more")]


def test_streaming_to_an_unknown_conversation_is_a_plain_404(service: FakeService) -> None:
    response = client.post(
        f"/api/v1/conversations/{uuid.uuid4()}/messages", json={"message": "hi"}, headers=STREAM
    )

    assert response.status_code == 404
    assert response.json() == {"message": "Conversation not found."}


@pytest.mark.parametrize("accept", ["application/json", "text/event-stream"])
def test_sending_passes_the_requested_language(service: FakeService, accept: str) -> None:
    conversation = make_conversation()
    service.repository.conversations[conversation.id] = conversation
    headers = {"Accept": accept, "Accept-Language": "ar"}

    for path in ("", f"/{conversation.id}/messages"):
        client.post(f"/api/v1/conversations{path}", json={"message": "hi"}, headers=headers)

    assert service.languages == ["ar", "ar"]
