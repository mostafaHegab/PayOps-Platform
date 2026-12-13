# syntax=docker/dockerfile:1
# Build from the repository root (the service imports packages/common):
#   docker build -f services/ledger-worker/Dockerfile -t payops/ledger-worker .

ARG NODE_VERSION=26.14.0

# ---- base: Node + pnpm ---------------------------------------------------------------
FROM node:${NODE_VERSION}-slim AS base
# Node 25+ images ship without Corepack, so install pnpm directly. Keep in sync with
# "packageManager" in the root package.json.
RUN npm install --global --no-fund --no-audit pnpm@12.26.0
# HUSKY=0: the root "prepare" script installs git hooks; there is no git repo here.
ENV HUSKY=0
WORKDIR /repo

# ---- dev: watch mode (docker build --target dev); mount src/ to reload on edits ---------
FROM base AS dev
# procps provides `ps`, which `nest start --watch` uses to stop the old app before a
# restart. Without it the old process keeps the port and the reload fails (EADDRINUSE).
RUN apt-get update \
    && apt-get install --yes --no-install-recommends procps \
    && rm -rf /var/lib/apt/lists/*
# Nx's daemon and the pnpm store need a writable home/workspace; run as the image's
# non-root user like production.
RUN chown node:node /repo
USER node
ENV NODE_ENV=development \
    NX_DAEMON=false \
    # File-change events from a host bind mount (Docker Desktop on Windows/macOS) are not
    # reliable inside the container; make TypeScript's watcher poll instead.
    TSC_WATCHFILE=DynamicPriorityPolling \
    TSC_WATCHDIRECTORY=DynamicPriorityPolling
COPY --chown=node:node pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch --frozen-lockfile
COPY --chown=node:node . .
RUN pnpm install --offline --frozen-lockfile
EXPOSE 3001
# Settings: mount your local services/ledger-worker/.env at /repo/services/ledger-worker/.env
# (see README). The app runs from that directory and reads .env exactly as it does outside
# Docker. The file is never copied into the image (.dockerignore excludes it). Real
# environment variables (ENV above, docker run -e) take precedence over the file.
# The repo's own start:dev: builds packages/common, then runs `nest start --watch`.
CMD ["pnpm", "start:dev", "ledger-worker"]

# ---- build: install, compile, then extract only what the service needs ----------------
FROM base AS build
# Download every package in the lockfile first. This layer depends only on the lockfile,
# so source changes don't re-download dependencies.
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch --frozen-lockfile

COPY . .
RUN pnpm install --offline --frozen-lockfile
# "<name>..." selects the service and the workspace packages it depends on; pnpm builds
# them in dependency order (packages/common first).
RUN pnpm --filter "@payops/ledger-worker..." run build
# Copy the service, its production dependencies and its built workspace packages into a
# standalone /out (no devDependencies, no other services).
RUN pnpm --filter @payops/ledger-worker deploy --prod /out

# ---- migrate: applies database migrations (docker build --target migrate) ---------------
# Runs the same command as on a laptop, `pnpm migration:run ledger-worker`: the TypeORM CLI
# with ts-node, the service's data-source.ts and migrations/. The build stage already has
# them (dev dependencies included), so the app image stays free of dev tooling. Used by the
# Kubernetes migration Job (infra/k8s/charts/payops/templates/migration-job.yaml), never
# serves traffic. Settings come from the environment (POSTGRES_*): the image contains no .env
# file, so dotenv loads nothing.
# Build it from the same commit and with the same tag as the app image, so the Job applies
# exactly the migrations that belong to the code being rolled out.
FROM build AS migrate
ENV NODE_ENV=production
USER node
CMD ["pnpm", "migration:run", "ledger-worker"]

# ---- runtime: minimal image, non-root ----------------------------------------------------
FROM node:${NODE_VERSION}-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
# Files stay owned by root and are read-only for the app user: a compromised process
# can't rewrite its own code.
COPY --from=build /out ./
USER node
EXPOSE 3001
# Run node directly (not via pnpm/npm) so it is PID 1 and receives SIGTERM for graceful
# shutdown (enableShutdownHooks).
CMD ["node", "dist/main.js"]
