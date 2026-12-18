import pytest
from fastapi.testclient import TestClient

from app.api.chat import STUB_ANSWER
from app.main import app

client = TestClient(app)


def test_healthz() -> None:
    response = client.get("/healthz")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_readyz() -> None:
    response = client.get("/readyz")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "checks": {}}


def test_chat_returns_the_stub_answer() -> None:
    response = client.post("/api/v1/chat", json={"message": "Why did this payment fail?"})

    assert response.status_code == 200
    assert response.json() == {"answer": STUB_ANSWER}


@pytest.mark.parametrize(
    "body",
    [{}, {"message": ""}, {"message": "   "}, {"message": "x" * 4001}],
    ids=["missing", "empty", "blank", "too long"],
)
def test_chat_rejects_an_invalid_message(body: dict[str, str]) -> None:
    assert client.post("/api/v1/chat", json=body).status_code == 422
