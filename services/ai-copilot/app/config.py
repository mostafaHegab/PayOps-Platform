"""Service settings, read from environment variables."""

from enum import StrEnum

from pydantic_settings import BaseSettings


class AppEnv(StrEnum):
    """The deployment; same values as APP_ENV in the NestJS services."""

    LOCAL = "local"
    DEVELOPMENT = "development"
    STAGING = "staging"
    PRE_PRODUCTION = "pre-production"
    PRODUCTION = "production"


class Settings(BaseSettings):
    """Validated when created, so an invalid variable stops the service at startup."""

    app_env: AppEnv = AppEnv.LOCAL

    @property
    def docs_enabled(self) -> bool:
        """API docs are never served in pre-production or production."""
        return self.app_env in {AppEnv.LOCAL, AppEnv.DEVELOPMENT, AppEnv.STAGING}
