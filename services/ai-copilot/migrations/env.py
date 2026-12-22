"""Alembic environment: runs migrations on the service's database, with its settings."""

import asyncio
from logging.config import fileConfig

from alembic import context
from sqlalchemy.engine import Connection

# Imported for their side effect: the models register their tables on Base.metadata, which
# `alembic revision --autogenerate` compares with the database.
import app.conversations.models  # noqa: F401
from app.config import Settings
from app.db import Base, create_engine

config = context.config
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def run_migrations_offline() -> None:
    """`alembic upgrade --sql`: print the SQL instead of connecting."""
    context.configure(
        url=Settings().postgres_url.render_as_string(hide_password=False),
        target_metadata=target_metadata,
        literal_binds=True,
    )
    with context.begin_transaction():
        context.run_migrations()


def _run(connection: Connection) -> None:
    context.configure(connection=connection, target_metadata=target_metadata)
    # One transaction for all pending migrations (Postgres has transactional DDL): if one
    # fails, the database stays at the version it was.
    with context.begin_transaction():
        context.run_migrations()


async def run_migrations_online() -> None:
    """Connect with the service's own engine (same timeouts), then migrate."""
    engine = create_engine(Settings())
    async with engine.connect() as connection:
        await connection.run_sync(_run)
    await engine.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    asyncio.run(run_migrations_online())
