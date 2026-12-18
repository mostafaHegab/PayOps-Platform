import importlib
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from app import main


@pytest.fixture(autouse=True)
def restore_app() -> Iterator[None]:
    """Reload the app with the real environment after each test."""
    yield
    importlib.reload(main)


@pytest.mark.parametrize(
    ("app_env", "status"),
    [
        ("local", 200),
        ("development", 200),
        ("staging", 200),
        ("pre-production", 404),
        ("production", 404),
    ],
)
def test_docs_depend_on_app_env(app_env: str, status: int) -> None:
    with pytest.MonkeyPatch.context() as env:
        env.setenv("APP_ENV", app_env)
        # The app reads its settings on import.
        client = TestClient(importlib.reload(main).app)

    assert client.get("/docs").status_code == status
    assert client.get("/openapi.json").status_code == status
