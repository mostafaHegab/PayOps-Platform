"""Service settings, read from environment variables and, if it exists, the service's .env."""

from enum import StrEnum
from pathlib import Path

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import URL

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
    # A streamed answer (Accept: text/event-stream) keeps the connection busy while it is
    # written, so one total limit below the proxies' 18 s would cut long answers. Instead:
    # - idle: the longest wait for the next event from the model. The proxies' timeouts are
    #   between two reads, not for the whole response, so this one must stay below 18 s.
    # - total: the whole answer, from the request to its last event (the browser gives up a
    #   little after it). GKE's load balancer limits a whole response to 30 s by default: raise
    #   its timeoutSec above this before the console runs there.
    anthropic_stream_idle_timeout_seconds: float = Field(default=15.0, gt=0)
    anthropic_stream_total_timeout_seconds: float = Field(default=60.0, gt=0)

    # ledger-worker's HTTP API, for the dead letters the Copilot classifies (GET
    # /dead-letters/{id}). In Compose and Kubernetes: http://ledger-worker:3001.
    ledger_worker_url: str = "http://127.0.0.1:3001"
    # Every outbound call has a timeout. A classification makes two calls in a row, this read
    # and then the model, and the sum must stay under the console nginx's 18 s: 3 + 12 = 15 s.
    ledger_worker_timeout_seconds: float = Field(default=3.0, gt=0)
    anthropic_classify_timeout_seconds: float = Field(default=12.0, gt=0)

    # PostgreSQL: the service's own database and role (infra/postgres/initdb), same variable
    # names as the NestJS services. The password has no default: it must come from .env or
    # the environment (Kubernetes: the payops-secrets Secret).
    # 127.0.0.1, not localhost: on Windows, localhost tries IPv6 (::1) first and takes ~2 s to
    # fall back to IPv4, where Docker publishes Postgres: longer than the readiness check.
    postgres_host: str = "127.0.0.1"
    postgres_port: int = Field(default=5432, ge=1, le=65535)
    postgres_user: str = "ai_copilot"
    postgres_password: SecretStr
    postgres_db: str = "ai_copilot"
    # Connections per pod; summed over every service's pods, they must fit max_connections.
    postgres_pool_size: int = Field(default=5, ge=1)
    # Every outbound call has a timeout: connecting, and each statement.
    postgres_connect_timeout_seconds: float = Field(default=5.0, gt=0)
    postgres_statement_timeout_seconds: float = Field(default=5.0, gt=0)

    @property
    def postgres_url(self) -> URL:
        """SQLAlchemy URL for asyncpg. URL.create quotes the password, whatever it contains."""
        return URL.create(
            "postgresql+asyncpg",
            username=self.postgres_user,
            password=self.postgres_password.get_secret_value(),
            host=self.postgres_host,
            port=self.postgres_port,
            database=self.postgres_db,
        )

    @property
    def docs_enabled(self) -> bool:
        """API docs are never served in pre-production or production."""
        return self.app_env in {AppEnv.LOCAL, AppEnv.DEVELOPMENT, AppEnv.STAGING}
