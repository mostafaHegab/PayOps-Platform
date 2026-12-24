import pytest

from app.language import parse_accept_language


@pytest.mark.parametrize(
    ("header", "language"),
    [
        (None, "en"),
        ("", "en"),
        ("*", "en"),
        ("ar", "ar"),
        ("AR-eg,ar;q=0.9,en;q=0.8", "ar"),
        ("en-US,en;q=0.9,ar;q=0.8", "en"),
        ("fr-FR, ar;q=0.5", "ar"),
        ("fr", "en"),
    ],
)
def test_picks_the_first_supported_language(header: str | None, language: str) -> None:
    assert parse_accept_language(header) == language
