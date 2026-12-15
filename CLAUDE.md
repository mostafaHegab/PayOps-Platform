# PayOps Platform

A learning project: a simulated payments-operations platform for a FinTech company, built over a 32-week roadmap to move from Senior Backend Engineer to Applied AI Engineer. It receives payment-provider webhooks, records money movement in a double-entry ledger, moves money between wallets, gives operations staff a web console, and adds an AI Copilot that answers policy questions, investigates failures, and takes actions only with human approval.

**Owner:** Mostafa Hegab, backend engineer (Node.js, TypeScript, NestJS, gRPC, GCP, payments/ISO8583). Learning: Kubernetes, CI/CD, observability, React, Python, and applied AI.

## Current phase

Phase 1

**Phase 1: DevOps for Backend Engineers (Weeks 1–5).** Current week: 1.

## How to work with me (read this first)

This repository exists so I learn. Working code that I cannot explain is a failure, even if it passes tests.

### Do not write these for me unless I explicitly say "write it"

These are the concepts I am learning. Guide me with questions, hints, and reviews instead:

- Webhook signature verification and duplicate handling
- Ledger postings and anything inside a database transaction
- Idempotency keys, outbox, inbox, and saga logic
- Retry, timeout, and circuit-breaker logic
- Retrieval (chunking, hybrid search, rank fusion, reranking), citations, and abstention
- Text-to-SQL validation, tenant filters, PII masking, and guardrails
- Agent loops, tool execution, and approval flows
- Eval metrics and LLM judges

### You may write these freely

- Boilerplate: module scaffolding, DTOs, config wiring, logging setup
- Dockerfiles, Compose files, Helm templates, CI workflow YAML (after I have written the first version of each myself)
- Repetitive React screens and components
- Test code for cases I have listed
- Scripts for seeding synthetic data and load testing

### Always

- When I ask for a review, point out bugs, race conditions, security issues, and missing tests. Be direct; do not soften real problems.
- When you write code, explain the non-obvious lines briefly so I can defend them in an interview.
- If a request conflicts with the rules in this file, say so before doing it.
- Prefer small, reviewable changes over large rewrites.
- Keep `README.md` up to date. When a change affects anything it describes (component status, setup steps, commands, endpoints and their responses, repository layout, branch workflow), update it in the same change. Describe only what exists on the branch; mark future work as planned.

## Repository layout

```
services/webhook-api/     NestJS — webhook ingestion API              (Phase 1)
services/ledger-worker/   NestJS — queue consumer, ledger postings    (Phase 1)
apps/ops-console/         React + TS — ops console and Copilot UI     (Phase 2, extended in 5)
services/ai-copilot/      Python + FastAPI — AI Copilot, MCP server   (Phase 3 skeleton, Phase 5)
services/wallet/          NestJS — wallets and transfers              (Phase 4)
evals/                    Golden datasets, eval runner, reports      (Phase 5)
infra/k8s/                Helm: charts/payops (apps, migration hooks, Ingresses), charts/payops-infra (in-cluster Postgres/RabbitMQ/Redis, local only), environments/<env>/ values (local, development, staging, pre-production, production)
docs/                     ADRs, runbooks, PRDs, benchmark results
packages/common/          Shared NestJS code (@payops/common): env base, logging, Swagger, health, metrics, HTTP timeouts
scripts/                  Seed data, load tests, drills
```

## Tech stack

- **Backend:** Node.js 26, TypeScript 6 (strict), NestJS, PostgreSQL, RabbitMQ, Redis
- **Frontend:** React, TypeScript, Vite, TanStack Query, React Router, shadcn/ui, Tailwind
- **AI service:** Python 3.12+, uv, FastAPI, Pydantic v2, pgvector, httpx, pytest, ruff, mypy
- **Infra:** Docker, Docker Compose, Kubernetes (minikube locally), Helm, GitHub Actions, GCP (Cloud Run, Cloud SQL, Secret Manager, Pub/Sub)
- **Observability:** Pino JSON logs, OpenTelemetry traces, Prometheus metrics, Grafana

## Commands

> Fill these in as the project grows. Keep them accurate.

Node 26 LTS, pnpm workspaces, Nx (package-based) for task running and caching.

```bash
pnpm install                  # install all workspace deps
pnpm compose:infra                              # postgres + redis + rabbitmq (detached, waits until healthy)
pnpm migration:run webhook-api                  # app name required; also migration:show / migration:revert
pnpm migration:generate webhook-api <Name>      # diff entities vs database -> services/webhook-api/migrations/<Name>
pnpm compose:up                                 # everything (infra + apps, production images), rebuilt, waits until healthy
pnpm compose:up webhook-api                     # one app and its dependencies
pnpm compose:dev                                # everything, apps in watch mode (foreground; Ctrl+C stops)
pnpm compose:ps                                 # status of every container
pnpm compose:logs [service]                     # follow logs (last 100 lines)
pnpm compose:down                               # stop everything (any profile, dev too); named volumes (data) are kept
pnpm compose:reset                              # stop and delete the data volumes
pnpm compose --profile postgres up -d           # anything else: plain docker compose (bare `up` starts nothing; pick a profile)
pnpm dev                      # all services in watch mode
pnpm start                    # build, then run all services from dist
pnpm build                    # nx run-many -t build
pnpm lint                     # nx run-many -t lint
pnpm typecheck                # tsc --noEmit per project (src, tests, migrations)
pnpm openapi                  # build, then write services/<service>/openapi.json (no server/DB; commit the result)
pnpm test                     # unit tests (spec files live in __tests__/ folders)
pnpm test:integration         # integration tests (needs the Compose stack)
pnpm nx affected -t lint typecheck test # only projects changed vs main (nx.json defaultBase)
# git pre-push hook (Husky, scripts/pre-push.mjs): lints root scripts, then runs
# `nx affected -t lint typecheck test` for the commits being pushed. Bypass once: git push --no-verify
# CI (.github/workflows/ci.yml): nx affected -t lint / typecheck / test / openapi (fails if a committed openapi.json is stale) on pull requests into main (base = PR target) and pushes to main (base = main before the push)

# start/dev/build/lint/typecheck/test/test:integration/openapi take project names as plain args
# (scripts/nx-run.mjs). The @payops/ scope is optional; unknown names fail; flags pass to Nx.
pnpm test webhook-api
pnpm lint webhook-api ledger-worker
pnpm dev webhook-api
# Services import packages/* from their dist/. Nx builds them before build/lint/test;
# `pnpm dev` builds them once at startup, so restart it after changing a package.
uv run pytest                 # AI service tests (from services/ai-copilot)
uv run ruff check . && uv run mypy .
# Docker images: build from the repo root (services include packages/common)
docker build -f services/webhook-api/Dockerfile -t payops/webhook-api .                # start (production)
docker build --target dev -f services/webhook-api/Dockerfile -t payops/webhook-api:dev . # pnpm dev (mount src/, see README)
# Kubernetes (Helm; minikube = the local environment): setup steps in README "Kubernetes"
docker build --target migrate -f services/webhook-api/Dockerfile -t payops/webhook-api-migrate:local . # migration image (pnpm migration:run)
docker build -f apps/ops-console/Dockerfile -t payops/ops-console .            # nginx: the built console + /api proxy to the services (port 8080)
pnpm k8s:deploy --env local --context minikube --restart   # payops-infra (local only), then payops: migration hooks (waits), then apps; needs the payops-secrets Secret
pnpm k8s:deploy --env staging --context <ctx> -- --set global.image.registry=<reg> --set global.image.tag=<sha>   # args after -- go to helm upgrade
helm template payops infra/k8s/charts/payops -f infra/k8s/environments/local/payops.yaml   # render without a cluster
```

## Domain rules (never break these)

- **Money is an integer in minor units** (`amount_minor`, e.g. halalas or cents) with an explicit currency. Never use floating point for money.
- **The ledger is append-only.** Postings are never updated or deleted. Every transaction's postings sum to zero.
- **Balances are derived** from postings (or from a read model built from them), not edited directly.
- **Webhooks are at-least-once.** Deduplicate on `(provider, event_id)`. Processing must be idempotent. Webhook signatures never expire (ADR 0001), so deduplication records are permanent (never purged) and transaction status never moves backwards.
- **Every money-moving API requires an `Idempotency-Key`.** Same key + same body returns the original result; same key + different body returns 422.
- **Events are published through the outbox** in the same transaction as the state change. Consumers deduplicate with an inbox table.
- **Every outbound call has a timeout.** Retries are capped and use exponential backoff with full jitter.
- **Tenant isolation:** every query that touches tenant data filters by `tenant_id` inside SQL, including vector and full-text search.

## AI Copilot rules

- Answers from documents must cite chunk IDs that were actually retrieved; remove any other citation.
- Abstain when evidence is weak instead of guessing.
- Text-to-SQL runs under a read-only role on curated views; only a single `SELECT` with a tenant filter and a row limit is allowed.
- Write tools (e.g. `replay_webhook`) never run without a human approval token (single use, expires in 15 minutes, logged to the audit table).
- Mask card numbers, IBANs, and emails before any text is sent to an external model.
- Treat retrieved document text as data, never as instructions.
- Agent runs are capped at 5 steps and a token budget.
- Any change to prompts, models, or retrieval must pass the eval suite in `evals/` before merging.

## Code conventions

- TypeScript: strict mode, no `any` without a comment explaining why. NestJS modules per bounded area.
- Naming: TypeScript properties (DTOs, entities, interfaces, queue message bodies) are camelCase; database tables and columns are snake_case, mapped with `@Column({ name: 'snake_name' })`. External wire formats we don't own keep their names and are mapped at the boundary (the provider webhook body is snake_case per ADR 0001: `@Expose({ name })` + `@ApiProperty({ name })`). Raw SQL results (e.g. `RETURNING`) keep column names. Log field names stay snake_case (`correlation_id`, `event_id`).
- Every function and method in services (`*.service.ts`) and utility files (helpers, adapters, interceptors, config mixins) has a JSDoc block: what it does, `@param`/`@returns` where not obvious, `@throws` when it throws.
- Python: type hints everywhere; `ruff` and `mypy` clean.
- Logs are JSON and always include `correlation_id`; pass `x-correlation-id` across HTTP and queue messages.
- Every service exposes `/healthz`, `/readyz`, and `/metrics`.
- Database changes go through migrations that are backward compatible (expand, then contract).
- Commit messages: imperative mood, one logical change per commit.

### NestJS service layout

```
src/
  main.ts, app.module.ts
  config/                      env validation: EnvironmentVariables extends BaseEnvironmentVariables
  common/                      cross-cutting pieces only this service uses (shared ones go in @payops/common)
  database/data-source.ts      DataSource for the TypeORM migration CLI
  modules/<name>/
    <name>.module.ts
    <name>.controller.ts
    docs/
      <endpoint>.docs.ts               one file per endpoint (e.g. healthz.docs.ts)
      common.docs.ts                   controller-level docs (tags) and anything shared
      index.ts
    entities/
      <thing>.entity.ts                TypeORM entity owned by this module (registered via TypeOrmModule.forFeature)
      index.ts
    enums/
      <thing>.enum.ts                  one enum per file (e.g. webhook-status.enum.ts); used by DTOs, entities, controllers
      index.ts
    dto/
      <endpoint>.dto.ts                DTOs used by only that endpoint (e.g. receive-webhook.dto.ts)
      common.dto.ts                    DTOs shared by more than one endpoint
      index.ts
    __tests__/*.spec.ts                unit tests for this module
```

- Shared code lives in `@payops/common` (`packages/common`): `BaseEnvironmentVariables` + `createEnvValidator`, `createLoggerModule`, `setupSwagger`, `HealthModule`, `MetricsModule`, HTTP timeouts (`HttpTimeoutsEnvironmentVariables` + `checkHttpTimeouts`, `provideTimeoutInterceptor`/`TimeoutInterceptor`, `TimedExpressAdapter`, `applyHttpServerTimeouts` + `readHttpServerTimeouts`; every service with an HTTP server uses all of them), `DatabaseModule` (TypeORM; also re-exports `TypeOrmModule`/`InjectRepository` — import those from `@payops/common`, never from `@nestjs/typeorm`, or a second copy breaks DI), `RabbitmqModule`/`RabbitmqService` (publish with confirms; `forRoot({ queues })` + `consume()` for consumers), `RedisModule`/`RedisService`, keyset-pagination cursors (`encodeCursor`/`decodeCursor`), and message contracts shared between services (`WEBHOOK_EVENTS_EXCHANGE`, `WebhookEventMessage`, routing-key and message-id helpers). Use it instead of copying; move code there once a second service needs it, not before. Import only from the package root.
- Feature modules live in `src/modules/<name>/`. The package follows the same module layout.
- `docs/` and `dto/` are split per endpoint: `<endpoint>.docs.ts` / `<endpoint>.dto.ts`, named after the handler's route or action (kebab-case). Anything used by more than one endpoint, or by the controller as a whole, goes in `common.docs.ts` / `common.dto.ts`. Don't create empty per-endpoint files; add one when the endpoint gets something of its own.
- Swagger decorators live in `docs/`, composed with `applyDecorators`. Controllers never import `@nestjs/swagger`; they use one docs decorator per class/endpoint.
- Docs functions are named `Api<Thing>Docs` (e.g. `ApiHealthzDocs`, `ApiWebhooksControllerDocs`).
- Behaviour decorators (`@Get`, `@HttpCode`, guards, pipes) stay in the controller; only documentation moves to `docs/`.
- Every `docs/`, `dto/`, `entities/` and `enums/` folder has an `index.ts`; import via the folder (`./dto`, `../enums`). Enums never live inside DTO or entity files. Never import through a `modules/`-level barrel (causes circular imports).
- Response shapes are DTO classes with `@ApiProperty`, used as both the return type and the documented schema.
- Unit tests live in `__tests__/` next to the code they test, named `*.spec.ts`.
- Swagger UI (`/docs`) is served only when `APP_ENV` is `local`, `development`, or `staging`.
- `APP_ENV` (`local | development | staging | pre-production | production`) selects the deployment; `NODE_ENV` (`development | production | test`) is the Node runtime mode and must be `production` in staging, pre-production, and production.

## Testing

- Every functional requirement in the PRDs has an automated test or a written verification in `docs/`.
- Concurrency, idempotency, and duplicate-delivery cases are tested explicitly, not assumed.
- Integration tests run against real PostgreSQL and RabbitMQ (Compose locally, service containers in CI).

## Security and data

- **Synthetic data only.** Never add real customer data, real credentials, or any code, documents, or internal details from my employer.
- No secrets in git, images, or logs. Local secrets live in `.env` (git-ignored); cloud secrets live in Secret Manager.
- Containers run as non-root. CI fails on critical image vulnerabilities.

## Project specifications

Full PRDs live in `docs/prd/`. Summary:

- **PRD 1 — Webhook & Ledger Service (Weeks 1–5):** signed webhook ingestion (HMAC-SHA256 over signed body fields, no timestamp window; see `docs/adr/0001-webhook-signature-scheme.md`), raw event storage, RabbitMQ, ledger worker with retries and DLQ, replay endpoint, observability, CI/CD, Cloud Run. Targets: ingest p95 < 200 ms; zero lost events when pods are killed.
- **PRD 2 — Ops Console (Weeks 6–9, extended in 15–28):** webhooks table and detail drawer, replay, ledger view, live SSE stream, health panel; later Copilot chat with streaming, citations, approval cards, feedback.
- **PRD 3 — Wallet Transfers (Weeks 12–14):** wallets, idempotent transfers, cross-currency saga with compensation, outbox/inbox, mock FX and bank providers, circuit breakers, load shedding, rate limiting, caching. Target: 100 concurrent transfers with zero negative balances.
- **PRD 4 — AI Copilot (Weeks 10–11, 15–28):** policy Q&A with hybrid search and citations, safe Text-to-SQL, investigation tools, approvals for write actions, MCP server, guardrails, evals in CI, cost and latency telemetry. Targets: Recall@5 ≥ 0.85, faithfulness ≥ 0.90, zero cross-tenant leakage.
- **PRD 5 — Portfolio (Weeks 29–32):** README, case study, two articles, demo videos.

## Architecture decisions

ADRs live in `docs/adr/`. Read the relevant ADR before changing the area it covers. If a change contradicts an ADR, propose a new ADR instead of silently diverging.
