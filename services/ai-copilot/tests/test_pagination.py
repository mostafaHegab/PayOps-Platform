import uuid
from datetime import UTC, datetime

import pytest

from app.pagination import (
    InvalidCursorError,
    decode_cursor,
    decode_position_cursor,
    encode_cursor,
    encode_position_cursor,
)


def test_an_id_cursor_round_trips() -> None:
    row_id = uuid.uuid4()

    assert decode_cursor(encode_cursor(row_id)) == row_id


def test_a_position_cursor_round_trips_to_the_microsecond() -> None:
    at = datetime(2026, 12, 22, 9, 30, 15, 123456, tzinfo=UTC)
    row_id = uuid.uuid4()

    cursor = encode_position_cursor(at, row_id)

    assert decode_position_cursor(cursor) == (at, row_id)
    # Safe in a query string as is.
    assert "=" not in cursor


@pytest.mark.parametrize(
    "cursor",
    [
        "not-base64!",
        encode_cursor(uuid.uuid4()),  # an id, no time
        encode_position_cursor(datetime(2026, 12, 22), uuid.uuid4()),  # naive time
    ],
    ids=["malformed", "an id cursor", "naive time"],
)
def test_a_bad_position_cursor_is_rejected(cursor: str) -> None:
    with pytest.raises(InvalidCursorError):
        decode_position_cursor(cursor)
