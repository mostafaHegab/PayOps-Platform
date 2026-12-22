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

    category: Category = Field(description="The most likely cause of the failure.")
    action: Action = Field(description="What an operator should do next.")
    confidence: Confidence = Field(
        description="low when the facts don't tell the possible causes apart."
    )
    summary: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)
    ] = Field(description="One or two plain sentences for an operator: no Markdown.")
