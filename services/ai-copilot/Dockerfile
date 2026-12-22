# syntax=docker/dockerfile:1
# Build from the repository root, like the other services (one .dockerignore for all):
#   docker build -f services/ai-copilot/Dockerfile -t payops/ai-copilot .

ARG PYTHON_VERSION=3.12.13
ARG UV_VERSION=0.14.0

# COPY --from can't read a build argument, so give the uv image a stage name.
FROM ghcr.io/astral-sh/uv:${UV_VERSION} AS uv

# ---- base: Python + uv + a non-root user -------------------------------------------------
FROM python:${PYTHON_VERSION}-slim AS base
COPY --from=uv /uv /usr/local/bin/uv
# uid 1000, as the Node images' `node` user: the Helm chart runs every service as 1000.
RUN useradd --uid 1000 --create-home app
# Use the image's Python, never download another; copy packages, because hard links from
# the cache mount (another filesystem) don't work.
ENV UV_PYTHON_DOWNLOADS=never \
    UV_LINK_MODE=copy
WORKDIR /app

# ---- dev: reload on edits (docker build --target dev) ---------------------------------------
FROM base AS dev
RUN chown app:app /app
USER app
COPY --chown=app:app services/ai-copilot/pyproject.toml services/ai-copilot/uv.lock ./
RUN uv sync --locked
COPY --chown=app:app services/ai-copilot/app ./app
EXPOSE 8000
# --host 0.0.0.0: `fastapi dev` listens on localhost only, which a port mapping can't reach.
CMD [".venv/bin/fastapi", "dev", "--host", "0.0.0.0", "--port", "8000"]

# ---- build: production dependencies only -----------------------------------------------------
FROM base AS build
# Only the manifests first, so a source change doesn't reinstall the dependencies.
COPY services/ai-copilot/pyproject.toml services/ai-copilot/uv.lock ./
# --locked: fail if uv.lock doesn't match pyproject.toml. --compile-bytecode: write the .pyc
# files now; at runtime the filesystem is read-only, so every start would compile again.
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --locked --no-dev --compile-bytecode
COPY services/ai-copilot/app ./app
COPY services/ai-copilot/alembic.ini ./
COPY services/ai-copilot/migrations ./migrations
RUN .venv/bin/python -m compileall -q app migrations

# ---- migrate: applies database migrations (docker build --target migrate) ---------------
# Runs the same command as on a laptop, `pnpm migration:run ai-copilot` (alembic upgrade
# head): alembic.ini, migrations/ and app/ (env.py imports the models and the settings). Used
# by the Kubernetes migration Job (infra/k8s/charts/payops/templates/migration-job.yaml),
# never serves traffic. Settings come from the environment (POSTGRES_*): the image contains
# no .env file. Build it from the same commit and with the same tag as the app image, so the
# Job applies exactly the migrations that belong to the code being rolled out.
# Before runtime on purpose: a build without --target builds the last stage, the app.
FROM build AS migrate
ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1
USER app
# The venv's alembic directly, not `uv run`: uv would check the environment and write a cache,
# and the Job's root filesystem is read-only.
CMD [".venv/bin/alembic", "upgrade", "head"]

# ---- runtime: no uv, non-root -------------------------------------------------------------------
FROM python:${PYTHON_VERSION}-slim AS runtime
RUN useradd --uid 1000 --no-create-home app
# PYTHONUNBUFFERED: write logs at once instead of holding them in a buffer.
ENV PATH=/app/.venv/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1
WORKDIR /app
# Files stay owned by root and are read-only for the app user. Same path as in the build
# stage: a virtual environment's scripts contain its absolute path.
COPY --from=build /app ./
USER app
EXPOSE 8000
# The shell fills in PORT (set by Helm and Cloud Run); `exec` then replaces the shell with
# uvicorn, so uvicorn is PID 1 and receives SIGTERM for graceful shutdown.
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
