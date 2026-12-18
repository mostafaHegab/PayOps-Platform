# syntax=docker/dockerfile:1
# Build from the repository root (one lockfile for the whole workspace):
#   docker build -f apps/ops-console/Dockerfile -t payops/ops-console .

ARG NODE_VERSION=26.14.0
# nginx-unprivileged: the official nginx build set up to run as uid 101 on port 8080, so the
# container never runs as root.
ARG NGINX_VERSION=1.30.6

# ---- base: Node + pnpm ---------------------------------------------------------------
FROM node:${NODE_VERSION}-slim AS base
# Keep in sync with "packageManager" in the root package.json.
RUN npm install --global --no-fund --no-audit pnpm@12.26.0
# HUSKY=0: the root "prepare" script installs git hooks; there is no git repo here.
ENV HUSKY=0
WORKDIR /repo

# ---- dev: Vite dev server with hot reload (docker build --target dev) ---------------------
FROM base AS dev
RUN chown node:node /repo
USER node
ENV NODE_ENV=development
COPY --chown=node:node pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch --frozen-lockfile
COPY --chown=node:node . .
# Only the console and what it depends on (no workspace packages yet), not the services.
RUN pnpm install --offline --frozen-lockfile --filter "@payops/ops-console..."
EXPOSE 8080
# Vite directly, not `pnpm dev`: the console needs no workspace packages built first.
# --host 0.0.0.0: listen on the container's interface, not only its own localhost, so the
# port mapping reaches it. Port 8080 matches the runtime image, so Compose maps the same port
# in both modes. /api goes to WEBHOOK_API_URL, LEDGER_WORKER_URL and
# AI_COPILOT_URL (vite.config.ts).
WORKDIR /repo/apps/ops-console
CMD ["pnpm", "exec", "vite", "--host", "0.0.0.0", "--port", "8080", "--strictPort"]

# ---- build: type-check and bundle into dist/ ------------------------------------------
FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch --frozen-lockfile
COPY . .
RUN pnpm install --offline --frozen-lockfile --filter "@payops/ops-console..."
# `tsc -b && vite build`: a type error fails the image build.
RUN pnpm --filter @payops/ops-console run build

# ---- runtime: nginx serving dist/ and proxying /api ------------------------------------
FROM nginxinc/nginx-unprivileged:${NGINX_VERSION}-alpine AS runtime
# Where /api goes. The defaults are the Compose service names and the Kubernetes Service
# names (same namespace), so neither needs to set them.
ENV WEBHOOK_API_URL=http://webhook-api:3000 \
    LEDGER_WORKER_URL=http://ledger-worker:3001 \
    AI_COPILOT_URL=http://ai-copilot:8000 \
    # The entrypoint fills ${...} in /etc/nginx/templates/*.template from the environment.
    # Only these names: anything else stays as written.
    NGINX_ENVSUBST_FILTER='^(WEBHOOK_API_URL|LEDGER_WORKER_URL|AI_COPILOT_URL)$'
# Files stay owned by root and read-only for the nginx user.
COPY apps/ops-console/nginx/default.conf.template /etc/nginx/templates/
COPY apps/ops-console/nginx/security-headers.conf apps/ops-console/nginx/proxy.conf /etc/nginx/snippets/
COPY --from=build /repo/apps/ops-console/dist /usr/share/nginx/html
EXPOSE 8080
# The base image's entrypoint renders the template, then runs nginx in the foreground as
# PID 1. Its STOPSIGNAL is SIGQUIT (graceful: open requests finish), and Docker and
# Kubernetes send that instead of SIGTERM.
#
# nginx resolves the hostnames once, at startup, and fails to start if they don't
# resolve: Compose starts it after the services (depends_on), and Kubernetes Services exist
# for as long as the release does.
