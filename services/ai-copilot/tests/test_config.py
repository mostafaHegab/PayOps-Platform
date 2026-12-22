from pathlib import Path

import pytest

from app.config import Settings
from app.copilot import Copilot


@pytest.fixture
def env_file(tmp_path: Path) -> Path:
    path = tmp_path / ".env"
    path.write_text(
        "ANTHROPIC_API_KEY=sk-ant-from-file\nANTHROPIC_MODEL=model-from-file\nPORT=8000\n"
        "POSTGRES_PASSWORD=from-file\n",
        encoding="utf-8",
    )
    return path


def test_reads_the_env_file_and_ignores_other_variables(
    env_file: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.delenv("ANTHROPIC_MODEL", raising=False)

    settings = Settings(_env_file=env_file)

    assert settings.anthropic_model == "model-from-file"
    assert settings.anthropic_api_key is not None
    assert settings.anthropic_api_key.get_secret_value() == "sk-ant-from-file"
    # The key never shows in a repr (or a log line that prints the settings).
    assert "sk-ant-from-file" not in repr(settings)


def test_environment_variables_win_over_the_env_file(
    env_file: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("ANTHROPIC_MODEL", "model-from-env")

    settings = Settings(_env_file=env_file)

    assert settings.anthropic_model == "model-from-env"


def test_a_missing_env_file_is_skipped(tmp_path: Path) -> None:
    Settings(_env_file=tmp_path / "missing.env", postgres_password="x")


@pytest.mark.parametrize(
    ("key", "expected"), [("sk-ant-test", "sk-ant-test"), ("", None)], ids=["set", "empty"]
)
def test_the_client_gets_the_key_from_the_settings(
    key: str, expected: str | None, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Without this, the SDK would fall back to a real key in the environment.
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)

    copilot = Copilot.from_settings(
        Settings(_env_file=None, anthropic_api_key=key, postgres_password="x")
    )

    assert copilot._client.api_key == expected
