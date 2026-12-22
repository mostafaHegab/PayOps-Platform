"""Opaque cursors for keyset pagination, as in @payops/common (encodeCursor/decodeCursor)."""

import base64
import binascii
import uuid


class InvalidCursorError(ValueError):
    """The cursor isn't one this API issued."""


def encode_cursor(row_id: uuid.UUID) -> str:
    """Turn the last row's id into a page cursor.

    Opaque, so clients treat it as a token and its contents can change without an API change.

    :param row_id: id of the last row on the page.
    :returns: base64url without padding: safe in a query string as is.
    """
    return base64.urlsafe_b64encode(str(row_id).encode()).rstrip(b"=").decode()


def decode_cursor(cursor: str) -> uuid.UUID:
    """Reverse encode_cursor.

    :param cursor: The `cursor` query parameter.
    :returns: The row id it points at.
    :raises InvalidCursorError: It doesn't decode to a UUID.
    """
    padded = cursor + "=" * (-len(cursor) % 4)
    try:
        return uuid.UUID(base64.urlsafe_b64decode(padded.encode()).decode())
    except (binascii.Error, UnicodeDecodeError, ValueError) as error:
        raise InvalidCursorError(cursor) from error
