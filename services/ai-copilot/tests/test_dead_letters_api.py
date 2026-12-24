import uuid
from collections.abc import Iterator

import anthropic
import httpx2
import pytest
from fastapi.testclient import TestClient

from app.api.dependencies import get_dead_letter_classifier
from app.copilot import ModelOutputError
from app.dead_letters.classification import DeadLetterClassification
from app.dead_letters.classifier import DeadLetterNotFoundError
from app.dead_letters.client import LedgerWorkerError, LedgerWorkerTimeoutError
from app.language import Language
from app.main import app

client = TestClient(app)
_REQUEST = httpx2.Request("POST", "https://api.anthropic.com/v1/messages")


class FakeClassifier:
    def __init__(self) -> None:
        self.error: Exception | None = None
        self.ids: list[uuid.UUID] = []
        self.languages: list[Language] = []

    async def classify(
        self, dead_letter_id: uuid.UUID, language: Language
    ) -> DeadLetterClassification:
        self.languages.append(language)
        self.ids.append(dead_letter_id)
        if self.error:
            raise self.error
        return DeadLetterClassification(
            category="invalid_payload",
            action="discard",
            confidence="high",
            summary="The body is not JSON; the provider must resend the event.",
        )


@pytest.fixture
def classifier() -> Iterator[FakeClassifier]:
    fake = FakeClassifier()
    app.dependency_overrides[get_dead_letter_classifier] = lambda: fake
    yield fake
    app.dependency_overrides.clear()


def test_returns_the_classification(classifier: FakeClassifier) -> None:
    dead_letter_id = uuid.uuid4()

    response = client.post(f"/api/v1/dead-letters/{dead_letter_id}/classification")

    assert response.status_code == 200
    assert response.json() == {
        "category": "invalid_payload",
        "action": "discard",
        "confidence": "high",
        "summary": "The body is not JSON; the provider must resend the event.",
    }
    assert classifier.ids == [dead_letter_id]


def test_passes_the_requested_language(classifier: FakeClassifier) -> None:
    path = f"/api/v1/dead-letters/{uuid.uuid4()}/classification"

    client.post(path, headers={"Accept-Language": "ar"})
    client.post(path)

    assert classifier.languages == ["ar", "en"]


def test_a_malformed_id_is_a_422(classifier: FakeClassifier) -> None:
    assert client.post("/api/v1/dead-letters/nope/classification").status_code == 422
    assert classifier.ids == []


@pytest.mark.parametrize(
    ("error", "status", "message"),
    [
        (DeadLetterNotFoundError("x"), 404, "Dead letter not found."),
        (LedgerWorkerTimeoutError("slow"), 504, "The ledger worker did not answer in time."),
        (LedgerWorkerError("down"), 502, "The ledger worker is unavailable."),
        (ModelOutputError("bad"), 502, "The model's answer was not a valid classification."),
        (anthropic.APITimeoutError(request=_REQUEST), 504, "The model did not answer in time."),
        (anthropic.APIConnectionError(request=_REQUEST), 502, "The model is unavailable."),
    ],
    ids=[
        "not found",
        "ledger timeout",
        "ledger down",
        "invalid answer",
        "model timeout",
        "model down",
    ],
)
def test_errors_are_mapped(
    classifier: FakeClassifier, error: Exception, status: int, message: str
) -> None:
    classifier.error = error

    response = client.post(f"/api/v1/dead-letters/{uuid.uuid4()}/classification")

    assert response.status_code == status
    assert response.json() == {"message": message}
