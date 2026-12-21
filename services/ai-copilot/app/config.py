"""Service settings, read from environment variables and, if it exists, the service's .env."""

from enum import StrEnum
from pathlib import Path

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

# services/ai-copilot/.env, whatever the working directory. Git-ignored, and never in the image
# (.dockerignore), so deployments read environment variables only.
ENV_FILE = Path(__file__).resolve().parent.parent / ".env"


class AppEnv(StrEnum):
    """The deployment; same values as APP_ENV in the NestJS services."""

    LOCAL = "local"
    DEVELOPMENT = "development"
    STAGING = "staging"
    PRE_PRODUCTION = "pre-production"
    PRODUCTION = "production"


class Settings(BaseSettings):
    """Validated when created, so an invalid variable stops the service at startup.

    Environment variables win over the .env file; a missing file is skipped.
    """

    # extra="ignore": other variables in .env (e.g. PORT, read by uvicorn) are not errors.
    model_config = SettingsConfigDict(env_file=ENV_FILE, extra="ignore")

    app_env: AppEnv = AppEnv.LOCAL

    # The Anthropic API. A setting, not left to the SDK, because the SDK reads only the process
    # environment, not .env. SecretStr: printed as ********** in reprs and logs. None: the SDK
    # resolves credentials itself (an `ant auth login` profile).
    anthropic_api_key: SecretStr | None = None
    anthropic_model: str = "claude-opus-5-5"
    anthropic_max_tokens: int = Field(default=1000, ge=1)
    # The proxies in front wait 18 s (console nginx) and 20 s (ingress), so the call has to
    # end before them. Raise them together.
    anthropic_timeout_seconds: float = Field(default=15.0, gt=0)

    @property
    def docs_enabled(self) -> bool:
        """API docs are never served in pre-production or production."""
        return self.app_env in {AppEnv.LOCAL, AppEnv.DEVELOPMENT, AppEnv.STAGING}
