"""PostgreSQL connection: one async engine (connection pool) per process."""

from sqlalchemy import text
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase

from app.config import Settings


class Base(DeclarativeBase):
    """Base class of the ORM models; Alembic compares migrations against its metadata."""


def create_engine(settings: Settings) -> AsyncEngine:
    """Create the engine. It doesn't connect yet: the pool opens connections on first use.

    :param settings: Connection settings, pool size and timeouts.
    :returns: An engine; dispose() it on shutdown to close the pool.
    """
    statement_timeout_ms = int(settings.postgres_statement_timeout_seconds * 1000)
    return create_async_engine(
        settings.postgres_url,
        pool_size=settings.postgres_pool_size,
        max_overflow=0,  # a hard cap, so pods x pool size is the real connection count
        # Wait at most this long for a free pooled connection, then fail (no unbounded wait).
        pool_timeout=settings.postgres_connect_timeout_seconds,
        # Test a pooled connection before use; drops ones a Postgres restart closed.
        pool_pre_ping=True,
        connect_args={
            "timeout": settings.postgres_connect_timeout_seconds,  # asyncpg: connecting
            "command_timeout": settings.postgres_statement_timeout_seconds,  # asyncpg: per query
            "server_settings": {
                # The server cancels a statement running longer, even if the client is gone.
                "statement_timeout": str(statement_timeout_ms),
                "application_name": "ai-copilot",  # shows in pg_stat_activity
            },
        },
    )


def create_sessionmaker(engine: AsyncEngine) -> async_sessionmaker[AsyncSession]:
    """Sessions for the repositories.

    expire_on_commit=False: objects stay readable after commit (the API returns them), instead
    of reloading every attribute with another query.
    """
    return async_sessionmaker(engine, expire_on_commit=False)


async def ping(engine: AsyncEngine) -> None:
    """Run SELECT 1 on a pooled connection. Raises if Postgres can't be reached."""
    async with engine.connect() as connection:
        await connection.execute(text("SELECT 1"))
