"""The classification of a dead letter: the model's output type and the API's response body."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

Category = Literal[
    "invalid_payload", "data_conflict", "database_unavailable", "timeout", "code_bug", "unknown"
]
Action = Literal["requeue", "fix_then_requeue", "discard", "investigate"]
Confidence = Literal["low", "medium", "high"]


class DeadLetterClassification(BaseModel):
    """Why a dead letter failed and what to do about it.

    The model must answer with exactly this (structured outputs, then Pydantic validation):
    the enums are closed, and anything else is an error, never shown. Single-word fields, so
    the JSON is the same in camelCase.
    """

    # extra="forbid": the schema says additionalProperties: false, and an answer with an extra
    # field fails validation instead of being passed on.
    model_config = ConfigDict(extra="forbid")

    # The descriptions are part of the schema the model is given: keep them in step with the
    # system prompt (classifier.py).
    category: Category = Field(description="The most likely cause of the failure.")
    action: Action = Field(description="What the operator should do next with the message.")
    confidence: Confidence = Field(
        description="high: one cause fits; medium: one is clearly the most likely; low: "
        "several fit."
    )
    summary: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)
    ] = Field(
        description="One or two plain sentences for the operator, no Markdown: the likely "
        "cause, the fact that points to it, and the next step."
    )
