# PayOps Platform

A simulated payments-operations platform for a FinTech company. It receives signed webhooks
from payment providers, records money movement in a double-entry ledger, moves money between
wallets, gives operations staff a web console, and adds an AI Copilot that answers policy
questions, investigates failures, and takes actions only with human approval.

It is a learning project, built in phases over a 32-week roadmap. All data is synthetic.

## Status

**Phase 1: DevOps for Backend Engineers (weeks 1–5).** In progress.

| Component                    | Path                      | Status                                                       |
| ---------------------------- | ------------------------- | ------------------------------------------------------------ |
| Webhook API (NestJS)         | `services/webhook-api/`   | Signed ingestion, request timeouts, health, metrics, Swagger |
| Ledger worker (NestJS)       | `services/ledger-worker/` | Skeleton: health, metrics, Swagger (no queue consumer yet)   |
| Ops console (React)          | `apps/ops-console/`       | Planned (Phase 2)                                            |
| AI Copilot (Python, FastAPI) | `services/ai-copilot/`    | Planned (Phase 3)                                            |
| Wallet service (NestJS)      | `services/wallet/`        | Planned (Phase 4)                                            |

## Tech stack

- **Backend:** Node.js 26, TypeScript (strict), NestJS, PostgreSQL, RabbitMQ, Redis
- **Frontend:** React, TypeScript, Vite, TanStack Query, shadcn/ui, Tailwind
- **AI service:** Python 3.12+, FastAPI, Pydantic v2, pgvector
- **Infra:** Docker, Kubernetes (kind), Helm, GitHub Actions, GCP
- **Observability:** Pino JSON logs, OpenTelemetry, Prometheus, Grafana
- **Monorepo:** pnpm workspaces, Nx

## Getting started

Requirements: Node.js 26 (see `.nvmrc`) and pnpm 12.

```bash
pnpm install
cp services/webhook-api/.env.example services/webhook-api/.env     # synthetic values only
cp services/ledger-worker/.env.example services/ledger-worker/.env
pnpm start:dev                     # or one service: pnpm start:dev webhook-api
```

| Service       | URL                                               |
| ------------- | ------------------------------------------------- |
| Webhook API   | `http://localhost:3000`                           |
| Ledger worker | `http://localhost:3001` (probes and metrics only) |

Swagger UI is at `/docs` on each service when `APP_ENV` is `local`, `development` or `staging`.

## Commands

Run from the repository root. Project names are plain arguments (the `@payops/` scope is
optional); with no names, the command runs for every project.

```bash
pnpm start:dev [project...]   # watch mode
pnpm start [project...]       # build, then run from dist
pnpm build [project...]
pnpm lint [project...]
pnpm test [project...]        # unit tests (__tests__/*.spec.ts)
pnpm nx affected -t lint test # only projects changed vs dev
```

A Husky pre-push hook lints and tests the projects affected by the commits being pushed.

Services load shared packages (`packages/*`) from their compiled `dist/`. Nx builds them
before `build`, `lint` and `test`; `start:dev` builds them once at startup, so restart it after
changing a package.

## Docker

Each service has a multi-stage `Dockerfile` with two targets, both running as the non-root
`node` user:

| Target              | Equivalent of    | What it runs                                                        |
| ------------------- | ---------------- | ------------------------------------------------------------------- |
| `runtime` (default) | `pnpm start`     | Compiled `dist/` with production dependencies only                  |
| `dev`               | `pnpm start:dev` | `nest start --watch` with all dependencies; reloads on `src/` edits |

Run every command below from the repository root: services include the shared
`packages/common`, so the build context is the whole repo.

### `start`: production image

```bash
docker build -f services/webhook-api/Dockerfile -t payops/webhook-api .
docker build -f services/ledger-worker/Dockerfile -t payops/ledger-worker .

docker run --rm -p 3000:3000 -e WEBHOOK_SIGNING_SECRET=change-me-local-only payops/webhook-api
docker run --rm -p 3001:3001 payops/ledger-worker
```

The image sets `NODE_ENV=production`. `APP_ENV` defaults to `local`; set it for each deployment.

### `start:dev`: watch mode

Mount two things from your machine, both read-only:

- the service's `src/`, so edits trigger a rebuild and restart inside the container;
- the service's `.env`, so the container uses the same settings as `pnpm start:dev`. Create it
  first from `.env.example` (see [Getting started](#getting-started)).

```bash
docker build --target dev -f services/webhook-api/Dockerfile -t payops/webhook-api:dev .
docker build --target dev -f services/ledger-worker/Dockerfile -t payops/ledger-worker:dev .

docker run --rm -it -p 3000:3000 \
  -v "$(pwd)/services/webhook-api/src:/repo/services/webhook-api/src:ro" \
  -v "$(pwd)/services/webhook-api/.env:/repo/services/webhook-api/.env:ro" \
  payops/webhook-api:dev

docker run --rm -it -p 3001:3001 \
  -v "$(pwd)/services/ledger-worker/src:/repo/services/ledger-worker/src:ro" \
  -v "$(pwd)/services/ledger-worker/.env:/repo/services/ledger-worker/.env:ro" \
  payops/ledger-worker:dev
```

- **`.env` must exist before you run.** If it doesn't, Docker creates an empty folder named
  `.env` on your machine and the app starts without your settings. Delete that folder, copy
  `.env.example`, and run again.
- `.env` is read when the app starts. After editing it, restart the container.
- Variables passed with `-e` override `.env`. `NODE_ENV` is always `development` in this image.
- If `.env` sets a different `PORT`, change the `-p` mapping to match (`-p <PORT>:<PORT>`).

- **PowerShell:** end continued lines with a backtick instead of `\`, or put each command on
  one line.
- **Git Bash on Windows:** prefix the `docker run` commands with `MSYS_NO_PATHCONV=1`, or Git
  Bash rewrites the container path.
- Only `src/` is mounted. After changing `packages/common`, dependencies or config files
  (`package.json`, `tsconfig*.json`), rebuild the image.
- For a one-off change, add `-e` without editing `.env` (for example `-e LOG_LEVEL=debug`).

## Webhook API

`POST /webhooks/:provider` accepts a payment event signed with HMAC-SHA256 in the
`X-Payment-Signature` header. The signature covers selected body fields joined with `:`; see
[ADR 0001](docs/adr/0001-webhook-signature-scheme.md) for the scheme and a test vector.

| Response | When                                                                     |
| -------- | ------------------------------------------------------------------------ |
| `202`    | Signature valid and body valid                                           |
| `401`    | Signature missing, malformed or wrong (same body in every case)          |
| `400`    | Signature valid, body invalid (for example, a currency other than `USD`) |
| `503`    | Processing exceeded `HANDLER_TIMEOUT_MS`                                 |

Every service also exposes `/healthz`, `/readyz` and `/metrics` (Prometheus), provided by
`@payops/common`.

## Domain rules

- Money is an integer in minor units with an explicit currency; never floating point.
- The ledger is append-only, and every transaction's postings sum to zero.
- Webhooks are delivered at least once; processing is idempotent and deduplicated on
  `(provider, event_id)`.
- Every money-moving API requires an `Idempotency-Key`.
- Every query on tenant data filters by `tenant_id`.

## Repository layout

```
services/webhook-api/   Webhook ingestion API
services/ledger-worker/ Queue consumer, ledger postings      (skeleton)
apps/ops-console/       Ops console and Copilot UI           (planned)
services/ai-copilot/    AI Copilot and MCP server            (planned)
services/wallet/        Wallets and transfers                (planned)
evals/                  Golden datasets and eval runner      (planned)
infra/helm/             Helm chart                           (planned)
docs/adr/               Architecture decision records
packages/common/        Shared NestJS code: env, logging, Swagger, health, metrics
scripts/                Monorepo tooling, seed data, load tests
```

## Contributing workflow

- Feature branches open pull requests into `dev` and are squash-merged.
- Promotions go `dev` → `staging` → `pre-prod` → `main` with merge commits.
- All of these branches are protected and need one approval.

Architecture decisions live in [`docs/adr/`](docs/adr/). Project conventions for contributors
and AI assistants are in [`CLAUDE.md`](CLAUDE.md).
