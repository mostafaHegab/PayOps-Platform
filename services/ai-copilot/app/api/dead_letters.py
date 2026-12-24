"""Dead letters API: classify why a webhook event failed, with the model."""

import logging
import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, FastAPI, Request
from fastapi.responses import JSONResponse

from app.api.dependencies import RequestLanguage, get_dead_letter_classifier
from app.conversations.schemas import ErrorOut
from app.copilot import ModelOutputError
from app.dead_letters.classification import DeadLetterClassification
from app.dead_letters.classifier import DeadLetterClassifier, DeadLetterNotFoundError
from app.dead_letters.client import LedgerWorkerError, LedgerWorkerTimeoutError

logger = logging.getLogger(__name__)

# /api/v1/dead-letters, not /api/dead-letters: that prefix is ledger-worker's own API through
# the console's proxy; this one is the Copilot's.
router = APIRouter(prefix="/api/v1/dead-letters", tags=["dead-letters"])

Classifier = Annotated[DeadLetterClassifier, Depends(get_dead_letter_classifier)]

ERRORS: dict[int | str, dict[str, Any]] = {
    404: {"model": ErrorOut, "description": "ledger-worker has no dead letter with this id"},
    502: {
        "model": ErrorOut,
        "description": "ledger-worker or the model failed, or the answer was not a valid "
        "classification",
    },
    504: {"model": ErrorOut, "description": "ledger-worker or the model did not answer in time"},
}


@router.post("/{dead_letter_id}/classification", responses=ERRORS)
async def classify_dead_letter(
    dead_letter_id: uuid.UUID, classifier: Classifier, language: RequestLanguage
) -> DeadLetterClassification:
    """Classify why a dead letter failed: its likely cause and what to do next.

    A POST: each call asks the model again (a paid call), and nothing is saved. The model sees
    only allowlisted facts (the reason, the attempts, the queue, and a few checked fields of
    the body); never the error message or the raw body. `summary` is in the language of the
    Accept-Language header (English or Arabic); the other fields are codes.
    """
    return await classifier.classify(dead_letter_id, language)


def register_error_handlers(app: FastAPI) -> None:
    """Map the dead-letter errors to HTTP responses with an ErrorOut body. The model's own
    errors (AnthropicError: 502, its timeout: 504) are mapped by the conversations handlers."""

    def error(status_code: int, message: str) -> JSONResponse:
        return JSONResponse(status_code=status_code, content=ErrorOut(message=message).model_dump())

    async def not_found(_: Request, __: Exception) -> JSONResponse:
        return error(404, "Dead letter not found.")

    async def ledger_worker_timed_out(_: Request, __: Exception) -> JSONResponse:
        logger.warning("ledger-worker timed out")
        return error(504, "The ledger worker did not answer in time.")

    async def ledger_worker_failed(_: Request, exc: Exception) -> JSONResponse:
        logger.error("ledger-worker request failed: %s", exc)
        return error(502, "The ledger worker is unavailable.")

    async def invalid_output(_: Request, exc: Exception) -> JSONResponse:
        # The cause (refused, cut off, which field failed) goes to the log only.
        logger.error("invalid classification: %s", exc, exc_info=exc.__cause__)
        return error(502, "The model's answer was not a valid classification.")

    app.add_exception_handler(DeadLetterNotFoundError, not_found)
    # The subclass first in meaning; Starlette picks the most specific class either way.
    app.add_exception_handler(LedgerWorkerTimeoutError, ledger_worker_timed_out)
    app.add_exception_handler(LedgerWorkerError, ledger_worker_failed)
    app.add_exception_handler(ModelOutputError, invalid_output)
