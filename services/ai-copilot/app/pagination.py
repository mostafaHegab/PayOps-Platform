"""Opaque cursors for keyset pagination, as in @payops/common (encodeCursor/decodeCursor)."""

import base64
import binascii
import uuid
from datetime import datetime


class InvalidCursorError(ValueError):
    """The cursor isn't one this API issued."""


def encode_cursor(row_id: uuid.UUID) -> str:
    """Turn the last row's id into a page cursor.

    Opaque, so clients treat it as a token and its contents can change without an API change.

    :param row_id: id of the last row on the page.
    :returns: base64url without padding: safe in a query string as is.
    """
    return _encode(str(row_id))


def decode_cursor(cursor: str) -> uuid.UUID:
    """Reverse encode_cursor.

    :param cursor: The `cursor` query parameter.
    :returns: The row id it points at.
    :raises InvalidCursorError: It doesn't decode to a UUID.
    """
    try:
        return uuid.UUID(_decode(cursor))
    except ValueError as error:
        raise InvalidCursorError(cursor) from error


def encode_position_cursor(at: datetime, row_id: uuid.UUID) -> str:
    """Turn the last row's sort values (a time, then the id) into a page cursor.

    For a list whose rows can move or disappear (conversations: continued, deleted). The
    cursor is a position, not a row, so the next page is right even if the last row of this
    one is gone or has moved by then.

    :param at: The last row's time column, timezone-aware (microseconds, as Postgres stores).
    :param row_id: The last row's id (breaks ties between equal times).
    :returns: base64url without padding.
    """
    return _encode(f"{at.isoformat()}|{row_id}")


def decode_position_cursor(cursor: str) -> tuple[datetime, uuid.UUID]:
    """Reverse encode_position_cursor.

    A client can send any position this way; that only picks which page it gets.

    :param cursor: The `cursor` query parameter.
    :returns: The time and the id.
    :raises InvalidCursorError: It isn't a timezone-aware time and a UUID.
    """
    try:
        at_text, id_text = _decode(cursor).split("|")
        at = datetime.fromisoformat(at_text)
        row_id = uuid.UUID(id_text)
    except ValueError as error:
        raise InvalidCursorError(cursor) from error
    if at.tzinfo is None:
        # Compared with a timestamptz column: a naive time would be read in the session's zone.
        raise InvalidCursorError(cursor)
    return at, row_id


def _encode(text: str) -> str:
    return base64.urlsafe_b64encode(text.encode()).rstrip(b"=").decode()


def _decode(cursor: str) -> str:
    """base64url (padding optional) to text. :raises ValueError: Not base64url or UTF-8."""
    padded = cursor + "=" * (-len(cursor) % 4)
    try:
        return base64.urlsafe_b64decode(padded.encode()).decode()
    except (binascii.Error, UnicodeDecodeError) as error:
        raise ValueError(cursor) from error
