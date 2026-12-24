# PayOps Platform

A simulated payments-operations platform for a FinTech company. It receives signed webhooks
from payment providers, records money movement in a double-entry ledger, moves money between
wallets, gives operations staff a web console, and adds an AI Copilot that answers policy
questions, investigates failures, and takes actions only with human approval.

It is a learning project, built in phases over a 32-week roadmap. All data is synthetic.

## Status

**Phase 1: DevOps for Backend Engineers (weeks 1–5).** In progress.

| Component                    | Path                      | Status                                                                                            |
| ---------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------- |
| Webhook API (NestJS)         | `services/webhook-api/`   | Signed ingestion, deduplicated storage, RabbitMQ publishing; ops endpoints (list, create, replay) |
| Ledger worker (NestJS)       | `services/ledger-worker/` | Double-entry postings, retry queue, DLQ; ops endpoints (transactions, balances, dead letters)     |
| Ops console (React)          | `apps/ops-console/`       | Landing page (`/`), webhook events (with replay), ledger, chat and health pages; others planned   |
| AI Copilot (Python, FastAPI) | `services/ai-copilot/`    | Health probes and saved conversations answered by Claude; the rest planned (Phases 3 and 5)       |
| Wallet service (NestJS)      | `services/wallet/`        | Planned (Phase 4)                                                                                 |

## Tech stack

- **Backend:** Node.js 26, TypeScript (strict), NestJS, PostgreSQL, RabbitMQ, Redis
- **Frontend:** React, TypeScript, Vite, TanStack Query, shadcn/ui, Tailwind
- **AI service:** Python 3.12+, FastAPI, Pydantic v2, pgvector
- **Infra:** Docker, Kubernetes (minikube locally), Helm, GitHub Actions, GCP
- **Observability:** Pino JSON logs, OpenTelemetry, Prometheus, Grafana
- **Monorepo:** pnpm workspaces, Nx

## Getting started

Requirements: Node.js 26 (see `.nvmrc`) and pnpm 12.

```bash
pnpm install
cp services/webhook-api/.env.example services/webhook-api/.env     # synthetic values only
cp services/ledger-worker/.env.example services/ledger-worker/.env
cp services/ai-copilot/.env.example services/ai-copilot/.env       # then set ANTHROPIC_API_KEY
pnpm compose:infra         # infrastructure only (see Compose below)
pnpm migration:run webhook-api   # create/update webhook-api's tables
pnpm migration:run ledger-worker # and the ledger's
pnpm migration:run ai-copilot    # and the AI Copilot's conversations (Alembic, needs uv)
pnpm dev                         # or one service: pnpm dev webhook-api
```

Each service validates its settings at startup and refuses to start if one is missing or
invalid. Besides its own settings, each service reads connection settings for PostgreSQL
(`POSTGRES_HOST`, `_PORT`, `_USER`, `_PASSWORD`, `_DB`), Redis (`REDIS_HOST`, `_PORT`) and
RabbitMQ (`RABBITMQ_HOST`, `_PORT`, `_USER`, `_PASSWORD`, `_VHOST`). The passwords,
`POSTGRES_USER` and `POSTGRES_DB` have no default; everything else defaults to a local run.
Each service has its own database and role (`webhook_api`, `ledger_worker`).
`.env.example` points at the Compose containers (PostgreSQL on host port `54321`).
Both services connect to PostgreSQL and RabbitMQ. If your `.env` predates these settings,
copy the connection block from `.env.example`.

| Service       | URL                                               |
| ------------- | ------------------------------------------------- |
| Webhook API   | `http://localhost:3000`                           |
| Ledger worker | `http://localhost:3001` (probes and metrics only) |
| Ops console   | `http://localhost:5173` (`pnpm dev ops-console`)  |

The ops console is two pages: a static landing page at `/` (`index.html` and `landing/`, plain
HTML, CSS and JS) and the React app at `/dashboard` (`dashboard/index.html` and `src/`), which uses
React Router for its pages. Both have a light/dark switch; the choice is saved in the browser and
shared between them (`public/theme.js`).

Both pages are in **English and Arabic**. The button in the header switches; the choice is saved in
the browser and shared between the pages, and the first visit follows the browser's
language.

- The landing page has its English in `index.html` and its Arabic in `landing/ar.js`, matched by
  `data-i18n` names; a test checks that none is missing. Without JavaScript it stays in English.
- The dashboard's texts are in `src/i18n/en.ts` and `ar.ts`. Components read them with `useI18n()`, which also
  formats money, numbers and dates. A text missing in one language is a type error.
- Arabic mirrors the page (`dir="rtl"`), so the CSS uses logical properties
  (`margin-inline-start`, not `margin-left`). IDs, JSON and code stay left to right.
- Arabic keeps the digits 0-9 and shows currencies by code (`150.00 USD`).
- The services answer errors in English. The console translates the ones it knows
  (`errors` in `ar.ts`) and shows the others, such as validation details, as they are.
- Requests carry the console's language in `Accept-Language`; only the AI Copilot uses it.

Requests go
through one axios instance (`src/lib/api.ts`) with a 22 s timeout; there is no caching, no
automatic retries and no authentication yet.

The list pages have the same toolbar at the top right: a date range (ready-made ones such as
Today and Last 7 days, or two dates), a **Filters** menu and **Refresh**. The choices are kept in
the URL (`?range=7d&status=failed`). IDs match exactly, and days are in the browser's time zone.

`/dashboard` is the home page: the statistics of both services, each linked to its page.

- It opens on the last 7 days. Merchant balances and dead letters ignore the dates: they are about
  now.
- The success rate is succeeded events out of finished ones (succeeded or failed). The refund and
  chargeback rates count transactions per payment taken (a purchase or a capture), not money.
- Two charts count webhook events and ledger transactions per day, in the browser's time zone. They
  show at most the latest 90 days, and are left out for a range of one day.
- Each block loads separately, so one service being down doesn't hide the other's numbers.

`/dashboard/webhook-events` lists the stored webhook events, newest first:

- It opens on the last 7 days.
- Cards count the events matching the filters: total, succeeded, failed and pending.
- A row opens the event's page (`/dashboard/webhook-events/:id`) with its metadata and a
  **Replay event** button.
- **Publish Event** opens a form (`/dashboard/webhook-events/new`) for an event the provider shows
  but never sent, with a confirmation. It's stored with source `manual`.

The sidebar's **Ledger Accounts** group has three pages:

- **Merchants** (`/dashboard/ledger-accounts/merchants`) has one row per merchant
  with its current balances, filtered by merchant ID, type and currency. The date range is when the
  account was created; it doesn't change the balances. Cards count the matching accounts and
  merchants, and give the net balance per account type and currency.
  A row opens the merchant's page (`/merchants/:merchantId`): its current balances and its
  transactions, with a date range and filters on operation and currency.
  Balances are shown as a debit or credit amount and who owes whom, not as signed numbers.
- **Transactions** (`/transactions`) lists the ledger transactions of every merchant, newest first,
  with a date range and filters on merchant ID, provider, event ID, provider transaction ID,
  operation and currency. It opens on today. Cards count the matching transactions and give the
  amount of each operation per currency. A row opens the transaction's page (`/transactions/:id`) with what it did
  to each account (its postings) and a check that debits equal credits.
- **Dead Letter** (`/dead-letter`) lists the messages the ledger worker gave up on, newest first,
  with a date range and filters on message ID and status. It opens on all time, so an old message
  still waiting isn't missed. Cards count the matching messages: total, pending and requeued. A row
  opens the message's page (`/dead-letter/:id`) with its last error, body and headers, and a
  **Requeue** button that sends a pending message back to its queue, after a confirmation.
  **Delete** removes a message for good, also after a confirmation. Its **AI Copilot** card has a
  **Classify** button: the Copilot suggests the likely cause (invalid payload, data conflict,
  database unavailable, timeout, bug in the worker, unknown), the next step (requeue, fix then
  requeue, delete, investigate), its confidence and a one- or two-sentence reason, in the
  console's language. Only when
  clicked (a paid model call each time; nothing is saved), and only a suggestion: requeuing or
  deleting stays with the page's buttons.

`/dashboard/ledger-accounts` itself redirects to Merchants.

**AI Copilot** (`/dashboard/copilot`) is a chat with the AI Copilot service, which sends each message to
a Claude model and shows its answer. Conversations are saved.

- The list on the left shows the conversations, the most recently active first; scrolling to its
  end loads the next 20, with a loader while they come. Opening one (`/dashboard/copilot/:id`)
  shows its newest 30 messages; scrolling up loads older ones, keeping your place.
- **New chat** opens an empty chat. The conversation is created only when you send its first
  message, so there are no empty ones; the model then titles it from that message, and it
  appears at the top of the list. Sending in an old conversation continues it (the model sees its
  last 20 turns) and moves it to the top.
- Each conversation in the list has **Rename** and **Delete** buttons, shown on hover, on keyboard
  focus and on the open conversation. Rename turns the title into a text box: Enter or leaving
  the box saves (up to 80 characters), Escape cancels, and the conversation keeps its place in
  the list. Delete asks first, then deletes the conversation and all its messages for good;
  deleting the open one goes back to a new chat. Neither is possible on a conversation while a
  message is being sent in it.

- Answers are rendered as Markdown (with GitHub's tables, strikethrough and task lists); your own
  messages are shown as typed. Raw HTML in an answer is dropped, images show only their alt text,
  `javascript:` links are removed, and other links open in a new tab. The Markdown renderer is a
  separate chunk, downloaded with the first answer.

- The Copilot answers in the language of your message, whatever the console's language. When the
  message has no clear language (only an ID, for example), it uses the console's. Each message is
  shown in its own direction, so one chat can mix English and Arabic.
- Enter sends and Shift+Enter starts a new line, one message at a time, up to 4000 characters.
- Answers **stream**: the loader shows until the first words arrive, then the answer is written
  as the model produces it (as Markdown, re-rendered as it grows). The chat follows it down
  unless you scroll up to read. It shows only in the conversation it was sent in.
- If sending fails, the message goes back into the box. A half-written answer that fails (a
  timeout, an error, a dropped connection) disappears: nothing of that turn is saved.
- An answer that arrives after you opened another conversation isn't lost: it is saved, and
  its conversation moves to the top of the list.
- There is no login yet, so everyone sees every conversation.
- Planned: citations, approval cards and feedback.

**Services Health** (`/dashboard/services-health`) has a card for the webhook API, the ledger worker
and the AI Copilot, from each service's `/readyz`:

- **Healthy:** the service and everything it depends on are up.
- **Not ready:** the service answers, but a dependency (PostgreSQL, RabbitMQ) is down. The card says
  which one.
- **Unreachable:** no answer within 5 s.
- It checks when it opens and on **Refresh**, not by itself. One pod answers for the whole service.
- On Kubernetes, a service whose pods are all not ready shows as Unreachable, not as Not ready: its
  Service stops sending requests to them.

`pnpm dev ops-console` forwards `/api/webhook-events`, `/api/ledger`, `/api/dead-letters`,
`/api/v1/conversations`, `/api/v1/dead-letters` and `/api/health/<service>` to the services on ports 3000, 3001 and 8000 (`vite.config.ts`; override with
`WEBHOOK_API_URL`, `LEDGER_WORKER_URL` and `AI_COPILOT_URL`), so the console calls its own origin, as it does behind nginx.

Swagger UI is at `/docs` on each service when `APP_ENV` is `local`, `development` or `staging`.
The same specs are committed as `services/<service>/openapi.json` (see `pnpm openapi` below).

## Commands

Run from the repository root. Project names are plain arguments (the `@payops/` scope is
optional); with no names, the command runs for every project.

```bash
pnpm dev [project...]         # watch mode
pnpm start [project...]       # build, then run from dist
pnpm build [project...]
pnpm lint [project...]
pnpm typecheck [project...]   # tsc --noEmit: sources, tests and migrations
pnpm test [project...]        # unit tests (__tests__/*.spec.ts; Jest, Vitest in the console)
pnpm openapi [project...]     # build, then write services/<service>/openapi.json
pnpm nx affected -t lint typecheck test # only projects changed vs main
```

A Husky pre-push hook lints, type-checks and tests the projects affected by the commits being
pushed. CI (`.github/workflows/ci.yml`) runs the same three checks on each pull request into
`main` and each push to `main` (other branches run nothing), as
separate jobs: `check (lint)`, `check (typecheck)` and `check (test)`. A fourth job,
`check (openapi)`, re-exports the specs and fails if a committed `openapi.json` differs
(run `pnpm openapi` and commit the result). Both run only the
affected projects: a change inside one service checks that service; a change in
`packages/common` checks it and every service that uses it; a change to `pnpm-lock.yaml`,
`nx.json` or `tsconfig.base.json` checks everything; docs, Helm and workflow changes check
nothing (the checks still pass). `pnpm nx show projects --affected` shows what a branch
affects. Integration tests and image builds in CI are planned.

`pnpm openapi` exports each service's OpenAPI spec without a server, database, RabbitMQ or
Redis (`scripts/export-openapi.mjs`). It boots the compiled app module in Nest's preview mode,
which resolves the modules and controllers but never runs providers, so nothing connects.
Missing env vars are filled from `.env.example` so config validation passes. The JSON files
are committed: API changes show up in pull-request diffs, and the ops
console could generate its client types from them (its types are hand-written today). Run it after changing a controller, DTO or docs
decorator, and commit the result.

Services load shared packages (`packages/*`) from their compiled `dist/`. Nx builds them
before `build`, `lint` and `test`; `pnpm dev` builds them once at startup, so restart it after
changing a package.

## Docker

Each NestJS service has a multi-stage `Dockerfile` with three targets, all running as the non-root
`node` user:

| Target              | Equivalent of              | What it runs                                                                     |
| ------------------- | -------------------------- | -------------------------------------------------------------------------------- |
| `runtime` (default) | `pnpm start`               | Compiled `dist/` with production dependencies only                               |
| `dev`               | `pnpm dev`                 | `nest start --watch` with all dependencies; reloads on `src/` edits              |
| `migrate`           | `pnpm migration:run <app>` | The TypeORM CLI on the service's `migrations/`; exits when done (Kubernetes Job) |

Run every command below from the repository root: services include the shared
`packages/common`, so the build context is the whole repo.

### `start`: production image

```bash
docker build -f services/webhook-api/Dockerfile -t payops/webhook-api .
docker build -f services/ledger-worker/Dockerfile -t payops/ledger-worker .

docker run --rm -p 3000:3000 -e WEBHOOK_SIGNING_SECRET=change-me-local-only \
  -e POSTGRES_USER=webhook_api -e POSTGRES_PASSWORD=webhook-api-local -e POSTGRES_DB=webhook_api \
  -e RABBITMQ_PASSWORD=payops-local payops/webhook-api
docker run --rm -p 3001:3001 \
  -e POSTGRES_USER=ledger_worker -e POSTGRES_PASSWORD=ledger-worker-local -e POSTGRES_DB=ledger_worker \
  -e RABBITMQ_PASSWORD=payops-local payops/ledger-worker
```

The image sets `NODE_ENV=production`. `APP_ENV` defaults to `local`; set it for each deployment.

### `dev`: watch mode

Mount two things from your machine, both read-only:

- the service's `src/`, so edits trigger a rebuild and restart inside the container;
- the service's `.env`, so the container uses the same settings as `pnpm dev`. Create it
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
- Inside a container, `localhost` is the container itself. To reach the Compose
  infrastructure from a container started with `docker run`, override the hosts, for example
  `-e POSTGRES_HOST=host.docker.internal`. Or use Compose for everything.

- **PowerShell:** end continued lines with a backtick instead of `\`, or put each command on
  one line.
- **Git Bash on Windows:** prefix the `docker run` commands with `MSYS_NO_PATHCONV=1`, or Git
  Bash rewrites the container path.
- Only `src/` is mounted. After changing `packages/common`, dependencies or config files
  (`package.json`, `tsconfig*.json`), rebuild the image.
- For a one-off change, add `-e` without editing `.env` (for example `-e LOG_LEVEL=debug`).

### Ops console image

`apps/ops-console/Dockerfile` has two targets:

| Target              | What it runs                                                                                |
| ------------------- | ------------------------------------------------------------------------------------------- |
| `runtime` (default) | nginx (`nginx-unprivileged`, uid 101, port 8080) serving the Vite build and proxying `/api` |
| `dev`               | The Vite dev server on port 8080, with hot reload                                           |

```bash
docker build -f apps/ops-console/Dockerfile -t payops/ops-console .
```

nginx (`apps/ops-console/nginx/`) gives the browser a single origin:

| Path                                                  | Goes to                                                                   |
| ----------------------------------------------------- | ------------------------------------------------------------------------- |
| `/api/webhook-events/**`                              | `WEBHOOK_API_URL` (default `http://webhook-api:3000`), without `/api`     |
| `/api/ledger/**`, `/api/dead-letters/**`              | `LEDGER_WORKER_URL` (default `http://ledger-worker:3001`), without `/api` |
| `/api/v1/conversations...`, `/api/v1/dead-letters...` | `AI_COPILOT_URL` (default `http://ai-copilot:8000`), path unchanged       |
| `/api/health/<service>`                               | `/readyz` of `webhook-api`, `ledger-worker` or `ai-copilot`               |
| any other `/api/**`                                   | 404: `/metrics`, `/healthz` and `/webhooks` are never exposed             |
| `/healthz`, `/readyz`                                 | nginx's own probes                                                        |
| `/dashboard`, `/dashboard/**`                         | the React app, `dashboard/index.html` (client-side routes)                |
| everything else                                       | the landing page at `/`, or a built file; otherwise 404                   |

- The defaults are the Compose service names and the Kubernetes Service names, so neither
  sets them. nginx resolves them once at startup and exits if they don't resolve.
- Proxy timeouts: 3 s to connect, 18 s to read, between the services' own 15 s and the
  ingress's 20 s.
- Access logs are JSON with `correlation_id` (from `x-correlation-id`, which is passed on).
- Headers: a Content Security Policy that allows only the console's own origin, plus
  `nosniff`, `X-Frame-Options: DENY` and `Referrer-Policy: same-origin`. Hashed files under
  `/assets` are cached for a year; the HTML files are never cached.
- No `/metrics` yet (nginx has no Prometheus endpoint built in).

### AI Copilot image

`services/ai-copilot/Dockerfile` has the same `runtime` (default) and `dev` targets, and no
`migrate` (no database yet). Both run as a non-root user with uid 1000, need no `.env`, and listen
on port 8000 (`runtime`: on `PORT` if set). `dev` runs `fastapi dev`, which reloads on edits.

```bash
docker build -f services/ai-copilot/Dockerfile -t payops/ai-copilot .
docker run --rm -p 8000:8000 payops/ai-copilot
```

### Compose: full local stack

`compose.yaml` runs the three services and the ops console (production `runtime` targets) with
PostgreSQL 18, Redis 8 and RabbitMQ 4. Every container has a healthcheck, and the services start only after their
dependencies report healthy.

```bash
cp services/webhook-api/.env.example services/webhook-api/.env     # if not done yet
cp services/ledger-worker/.env.example services/ledger-worker/.env
pnpm compose:up                              # build, start detached, wait until all are healthy
pnpm compose:ps                              # status of every container
pnpm compose:logs webhook-api                # follow logs (all services without a name)
pnpm compose:down                            # stop and remove the containers; keeps data
pnpm compose:reset                           # the same, and deletes the data volumes

# Selective startup:
pnpm compose:infra                           # postgres + redis + rabbitmq
pnpm compose:up webhook-api                  # one app and what it depends on (infra)
pnpm compose --profile postgres up -d        # one infrastructure service (plain docker compose)
```

| Service       | Container              | Host address                                                                | Healthcheck                                    |
| ------------- | ---------------------- | --------------------------------------------------------------------------- | ---------------------------------------------- |
| Webhook API   | `payops-webhook-api`   | `http://localhost:3000`                                                     | `GET /readyz` (Node `fetch`)                   |
| Ledger worker | `payops-ledger-worker` | `http://localhost:3001`                                                     | `GET /readyz` (Node `fetch`)                   |
| AI Copilot    | `payops-ai-copilot`    | `http://localhost:8000`                                                     | `GET /healthz` (Python `urllib`)               |
| Ops console   | `payops-ops-console`   | `http://localhost:8080` (API under `/api`)                                  | `GET /readyz` (`wget`)                         |
| PostgreSQL    | `payops-postgres`      | `localhost:54321` (admin user/password/db `payops`/`payops-local`/`payops`) | `pg_isready` over TCP                          |
| Redis         | `payops-redis`         | `localhost:6379`                                                            | `redis-cli ping` returns `PONG`                |
| RabbitMQ      | `payops-rabbitmq`      | `localhost:5672`; management UI `http://localhost:15672`                    | `rabbitmq-diagnostics check_port_connectivity` |

- The ops console starts after webhook-api and ledger-worker are healthy, and needs no `.env`.
  It also needs the AI Copilot container started (nginx looks its name up), but not healthy. The
  AI Copilot starts once PostgreSQL is healthy; its `.env` is optional (for the API key).
- Services read their `.env` (required) and Compose then pins `NODE_ENV=production` and
  `PORT`. Change ports in `compose.yaml`, not in `.env`.
- **Database per service.** On first start, `infra/postgres/initdb/01-service-databases.sh`
  creates a database and login role for each service:

  | Service       | Database / role | Password (default)    |
  | ------------- | --------------- | --------------------- |
  | Webhook API   | `webhook_api`   | `webhook-api-local`   |
  | Ledger worker | `ledger_worker` | `ledger-worker-local` |
  | AI Copilot    | `ai_copilot`    | `ai-copilot-local`    |

  The script runs only on an empty data volume. If yours predates a service's database, create
  just that one with the same SQL (keeps your data; `pnpm compose:reset` would delete it), e.g.
  for the AI Copilot:

  ```bash
  docker exec -i payops-postgres psql -v ON_ERROR_STOP=1 -U payops -d payops \
    -v name=ai_copilot -v password=ai-copilot-local <<'SQL'
  CREATE ROLE :"name" LOGIN PASSWORD :'password';
  CREATE DATABASE :"name" OWNER :"name";
  REVOKE ALL ON DATABASE :"name" FROM PUBLIC;
  SQL
  ```

  A role can connect only to its own database. The admin user (`payops`) is for you and
  tooling, not for the services.

- Init scripts run only when the data volume is empty. After changing the script (or if you
  started PostgreSQL before it existed), recreate the volume: `pnpm compose down -v`, then
  `pnpm compose:infra up -d`. This deletes all local data.
- Credentials are synthetic defaults. Override them with `POSTGRES_USER`, `POSTGRES_PASSWORD`,
  `POSTGRES_DB` (admin), `WEBHOOK_API_DB_PASSWORD`, `LEDGER_WORKER_DB_PASSWORD`,
  `RABBITMQ_USER` and `RABBITMQ_PASSWORD` in a git-ignored `.env` in the repo root. If you
  change a service's database password, update its `services/<name>/.env` to match.
- Compose overrides the services' `POSTGRES_*`, `REDIS_*` and `RABBITMQ_*` settings with
  container hostnames and ports (`postgres:5432`, `redis:6379`, `rabbitmq:5672`) and the same
  credentials as the infrastructure containers. `localhost:54321` from `.env` is only for
  processes on your machine.
- Containers have fixed names (`docker logs payops-postgres`), so `pnpm compose up --scale`
  doesn't work for these services.
- Infrastructure ports listen on `127.0.0.1` only. PostgreSQL and RabbitMQ data live in named
  volumes; Redis has no volume because it holds only rebuildable data.

### Compose: local development in watch mode

`compose.dev.yaml` is layered on `compose.yaml`. It runs the services from the `dev` target
(`nest start --watch` with `NODE_ENV=development`; `fastapi dev` for the AI Copilot) and the
ops console as the Vite dev server (still `http://localhost:8080`, with the same `/api` routes); the infrastructure, healthchecks and
connection settings are the same as above.

```bash
pnpm compose:dev    # infra + apps, apps in watch mode; runs in the foreground, Ctrl+C stops
pnpm compose:down   # remove the containers (from another terminal, or after Ctrl+C)
```

`--watch` keeps the stack in sync with your files:

| You change                                                                                      | What happens                                                                |
| ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `services/<name>/src/**`                                                                        | The file is copied into the container; Nest recompiles and restarts the app |
| `packages/common/src/**`, a `package.json`, `pnpm-lock.yaml`, `tsconfig*.json`, `nest-cli.json` | The image is rebuilt and the container recreated                            |
| `services/ai-copilot/app/**`                                                                    | The file is copied in; `fastapi dev` restarts the app                       |
| `services/ai-copilot/pyproject.toml`, `uv.lock`                                                 | The image is rebuilt and the container recreated                            |
| `services/<name>/.env`                                                                          | Nothing; Ctrl+C and run `pnpm compose:dev` again to recreate it             |
| `apps/ops-console/src/**`, `landing/**`, `dashboard/**`, `public/**`, `index.html`              | The file is copied in; Vite hot-reloads the page                            |
| `apps/ops-console/package.json`, `vite.config.ts`, `tsconfig.app.json`                          | The image is rebuilt and the container recreated                            |

- Files are copied in, not bind-mounted, so changes are detected reliably on Docker Desktop
  (Windows and macOS). Tests, `dist/` and `node_modules/` are never copied (`.dockerignore`).
- The first start takes longer (Nx builds `packages/common`, then Nest compiles), so the
  services may take up to two minutes to report healthy.
- The dev stack uses the same container names and volumes as the production-image stack;
  run one at a time.
- `compose:ps`, `compose:logs` and `compose:down` work for the dev stack too. For other
  commands on it, pass both files: `pnpm compose -f compose.yaml -f compose.dev.yaml <command>`.

## Kubernetes (Helm)

`infra/k8s/` deploys the platform with Helm, one set of charts for every environment. Each
environment is a folder of values files that hold only what differs from production:

```text
infra/k8s/
  charts/
    payops/          webhook-api, ledger-worker and ai-copilot: Deployment, Service,
                     autoscaler and (not ai-copilot) migration Job each, rendered from one
                     `services` map; the ops console
                     (Deployment, Service, autoscaler); and the Ingresses
    payops-infra/    PostgreSQL, RabbitMQ and Redis as StatefulSets, for environments
                     without managed services
  environments/
    local/           payops.yaml, payops-infra.yaml   minikube on your machine
    development/     payops.yaml                      shared cluster (GKE, planned)
    staging/         payops.yaml                      production-shaped release testing
    pre-production/  payops.yaml                      production's size, last check
    production/      payops.yaml
```

- **Values.** `charts/payops/values.yaml` is production. An environment file overrides only
  what differs (APP_ENV, hosts, autoscaling bounds, the ingress controller), so a setting
  nobody overrides runs everywhere as in production. Helm merges `values.yaml`, then
  `-f environments/<env>/payops.yaml`, then any `--set`, later ones winning key by key.
- **Required values.** Empty defaults mark what each environment must provide; rendering
  fails without them instead of deploying something half-configured. Outside `local` they
  are the image registry and tag (from CI per build), and the Postgres, Redis and RabbitMQ
  hosts (once the managed services exist; planned). A wrong `global.appEnv` fails the same way.
- **Two releases.** `payops-infra` (StatefulSets holding the data) and `payops` (the apps)
  are separate, so an app deploy or rollback never touches the databases. `pnpm k8s:deploy`
  installs `payops-infra` only for environments with a `payops-infra.yaml` (only `local`
  now); the others use managed services.
- **What differs per environment:**

  |                | APP_ENV          | Pods per service    | Ingress                                         | Ops host |
  | -------------- | ---------------- | ------------------- | ----------------------------------------------- | -------- |
  | local          | `local`          | 2–5                 | nginx, `*.payops.local`, self-signed TLS        | on       |
  | development    | `development`    | 1–2                 | gce, `webhooks.dev.payops.example`, managed TLS | off      |
  | staging        | `staging`        | 2–3                 | gce, `webhooks.staging.payops.example`          | off      |
  | pre-production | `pre-production` | 2–5 (as production) | gce, `webhooks.preprod.payops.example`          | off      |
  | production     | `production`     | 2–5                 | gce, `webhooks.payops.example`                  | off      |

  Only `local` has been deployed; the GKE environments render (`helm template`) but their
  clusters, managed services and DNS are planned. The `.example` domains are placeholders.

- **The ops console and its host are off outside `local`** (`opsConsole.enabled`): no authentication yet (see the webhook-api
  and ledger-worker operations endpoints). Turn it on elsewhere only after adding it.

### Deploy to minikube (local)

Needs Docker, minikube, kubectl and Helm 4 (`winget install Helm.Helm`).

```powershell
# 1. Build the runtime images and copy them into minikube (it can't see Docker Desktop's images)
#    Each NestJS service has two images from the same commit and tag: the app and its migrations.
docker build --target runtime -f services/webhook-api/Dockerfile -t payops/webhook-api:local .
docker build --target migrate -f services/webhook-api/Dockerfile -t payops/webhook-api-migrate:local .
docker build --target migrate -f services/ai-copilot/Dockerfile -t payops/ai-copilot-migrate:local .
docker build --target runtime -f services/ledger-worker/Dockerfile -t payops/ledger-worker:local .
docker build --target migrate -f services/ledger-worker/Dockerfile -t payops/ledger-worker-migrate:local .
docker build --target runtime -f services/ai-copilot/Dockerfile -t payops/ai-copilot:local .
docker build --target runtime -f apps/ops-console/Dockerfile -t payops/ops-console:local .
minikube image load --overwrite=true payops/webhook-api:local payops/webhook-api-migrate:local `
  payops/ledger-worker:local payops/ledger-worker-migrate:local `
  payops/ai-copilot:local payops/ai-copilot-migrate:local payops/ops-console:local

# 2. Namespace and the Secret (kept out of git and out of the charts; synthetic values)
kubectl --context minikube create namespace payops
kubectl --context minikube -n payops create secret generic payops-secrets `
  --from-literal=postgres-admin-password=payops-local `
  --from-literal=webhook-api-db-password=webhook-api-local `
  --from-literal=ledger-worker-db-password=ledger-worker-local `
  --from-literal=ai-copilot-db-password=ai-copilot-local `
  --from-literal=rabbitmq-user=payops `
  --from-literal=rabbitmq-password=payops-local `
  --from-literal=webhook-signing-secret=change-me-local-only `
  --from-literal=anthropic-api-key=$env:ANTHROPIC_API_KEY  # your own key; the chat answers 502 without a valid one

# 3. Add-ons, once per cluster: metrics-server for autoscaling, ingress-nginx for the Ingresses
minikube addons enable metrics-server
minikube addons enable ingress

# 4. TLS certificates for the two hosts (self-signed; the Ingresses refer to these Secrets)
& "C:\Program Files\Git\usr\bin\openssl.exe" req -x509 -newkey rsa:2048 -nodes -days 365 `
  -keyout $env:TEMP\tls.key -out $env:TEMP\tls.crt `
  -subj "/CN=webhooks.payops.local" -addext "subjectAltName=DNS:webhooks.payops.local"
kubectl --context minikube -n payops create secret tls webhook-api-tls --cert=$env:TEMP\tls.crt --key=$env:TEMP\tls.key
& "C:\Program Files\Git\usr\bin\openssl.exe" req -x509 -newkey rsa:2048 -nodes -days 365 `
  -keyout $env:TEMP\ops.key -out $env:TEMP\ops.crt `
  -subj "/CN=ops.payops.local" -addext "subjectAltName=DNS:ops.payops.local"
kubectl --context minikube -n payops create secret tls ops-tls --cert=$env:TEMP\ops.crt --key=$env:TEMP\ops.key
Remove-Item $env:TEMP\tls.key, $env:TEMP\ops.key

# 5. Deploy: payops-infra (waits until ready), then payops: each service's migration Job
#    (waits for it), then the apps (waits for the rollouts). Run it again after every image
#    rebuild (step 1); --restart rolls out the rebuilt :local images.
pnpm k8s:deploy --env local --context minikube --restart

# 6. Reach the apps through the ingress: providers on webhooks.payops.local (only /webhooks/*),
#    operations staff on ops.payops.local: the console at /, the API under /api
#    (/api/webhook-events, /api/ledger, /api/dead-letters).
minikube tunnel                                           # in a second terminal, as administrator
curl.exe -k --resolve webhooks.payops.local:443:127.0.0.1 https://webhooks.payops.local/webhooks/acme ...
curl.exe -k --resolve ops.payops.local:443:127.0.0.1 "https://ops.payops.local/api/dead-letters?status=pending"
# In a browser: add "127.0.0.1 ops.payops.local" to C:\Windows\System32\drivers\etc\hosts,
# open https://ops.payops.local and accept the self-signed certificate.
# Or directly, all routes, bypassing the ingress:
kubectl --context minikube -n payops port-forward svc/webhook-api 3000:3000
```

- **Always pass the context.** `pnpm k8s:deploy` requires `--context`, so a deploy never lands
  on whatever cluster kubectl points at. `--namespace` defaults to `payops`; the local values
  assume it (the Service DNS names below).
- **Moving from the plain manifests** (a cluster deployed with `kubectl apply` before the
  charts existed): delete the old objects and let the deploy create them, rather than letting
  Helm take them over (`--take-ownership`). A takeover keeps fields Helm doesn't set, such
  as the old `envFrom` pointing at the ConfigMaps the charts no longer create:
  `kubectl -n payops delete deploy,sts,svc,hpa,ing,cm,job -l app.kubernetes.io/part-of=payops`
  and `kubectl -n payops delete configmap postgres-initdb`. That stops everything until the
  deploy; the PVCs and Secrets aren't touched, so the data and passwords are kept.
- **Without a cluster:** `helm template payops infra/k8s/charts/payops -f
infra/k8s/environments/<env>/payops.yaml` prints what would be applied (add the required
  `--set` values outside `local`); `helm lint` checks the chart.
- **Other environments:** `pnpm k8s:deploy --env staging --context <gke-context> --
--set global.image.registry=<registry> --set global.image.tag=<git sha> --set
config.POSTGRES_HOST=...`; everything after `--` goes to `helm upgrade`. Planned: CI runs
  this per environment.
- **Releases:** `helm -n payops list` and `helm -n payops history payops` show the deployed
  revisions; `helm -n payops rollback payops <revision>` returns to one. A rollback restores
  the manifests, not the database: migrations must stay backward compatible.

### How it works

- **webhook-api and ledger-worker:** a Deployment each, autoscaled between the bounds above
  (see Autoscaling below). A deleted or crashed pod is replaced at once, and a new version
  rolls out one pod at a time with no downtime (`maxSurge: 1`, `maxUnavailable: 0`). An old
  pod is removed only after a new one has passed its startup and readiness probes and stayed
  ready for 15 s (`minReadySeconds`). A new version that never gets there leaves the old pods
  serving; the rollout fails after 180 s, `helm upgrade --wait` fails, and the deploy script's
  `--rollback-on-failure` returns to the previous release. The Service spreads requests over
  the ready webhook-api pods; the ledger-workers share the queue as competing consumers.
- **ai-copilot** is deployed and autoscaled like them, but has no
  Ingress: from outside, only its conversations and dead-letter classification APIs and `/readyz` are reachable, through the ops console, which is
  on only locally. It has no authentication yet. For direct access, use
  `kubectl --context minikube -n payops port-forward svc/ai-copilot 8000:8000`. It sets
  `sharedConfig: false`, so it doesn't get the NestJS services' shared settings. Its readiness
  checks the Anthropic API, so pods without a valid key, or during an Anthropic outage, are not
  ready: the console's chat and AI Copilot health then fail, and a deploy (`helm --wait`) fails
  and rolls back.
- **Settings** are environment variables rendered into the pod template from the values
  (`config` shared, plus each service's own), not a ConfigMap. A changed value changes the
  template, so the Deployment rolls out by itself. Passwords and the signing secret come
  from the `payops-secrets` Secret by key (`secretEnv`), which the charts never create.
- **Migrations** run as a Helm hook (`pre-install,pre-upgrade`): a Job per service from its
  `migrate` image, running `pnpm migration:run <service>` as on your machine. Helm runs it
  before changing any other object and waits; if it fails (3 attempts, 10 minutes at most),
  the upgrade fails before any Deployment changes, so the running version keeps serving, and
  the script prints the migration pods' logs. Migrations must be backward compatible
  (expand, then contract): old pods run on the new schema until they're replaced. The Job
  gets only the database password from the Secret. It stays for its logs
  (`kubectl -n payops logs job/webhook-api-migrate`) until the next deploy replaces it, a
  day at most. Its pods are labelled `<service>-migrate`, so the service's Service never
  routes to them. The TypeORM CLI takes no lock: never run two deploys of one environment
  at once.
- **Ops console** (`templates/ops-console.yaml`, `opsConsole.enabled`): a Deployment of the
  nginx image, rolled out and spread like the services. Its nginx forwards `/api/...` to the
  `webhook-api` and `ledger-worker` Services by name. It runs as uid 101 with a read-only
  root filesystem; the rendered config (`/etc/nginx/conf.d`) and `/tmp` are `emptyDir`
  volumes. nginx resolves the Service names at startup: if a Service is ever recreated, restart
  the console.
- **PostgreSQL, RabbitMQ and Redis** (`payops-infra`, local only): a StatefulSet each, with
  one pod (`postgres-0`, `rabbitmq-0`, `redis-0`). A deleted pod is re-created with the same
  name and, for Postgres and RabbitMQ, the same PersistentVolumeClaim (`data-postgres-0`,
  `data-rabbitmq-0`), so the data survives; Redis is a cache and starts empty. A
  StatefulSet, not a Deployment: RabbitMQ names its data after the hostname, and an update
  removes the old pod before starting the new one, so two Postgres servers never share a
  volume. Keep one replica: more would be separate, unreplicated servers behind one Service.
  The PVCs outlive the StatefulSets and `helm uninstall`. The init script
  (`infra/postgres/initdb`) is passed in with `--set-file`, so Compose and Kubernetes share
  one copy; it runs only on an empty volume.
- **Labels.** Selectors use only `app.kubernetes.io/name`: a selector (and a StatefulSet's
  `volumeClaimTemplates`) can't change after creation, so it must not include the chart
  version or release labels that every object also carries.
- **Service discovery** is DNS: every Service gets the name
  `<service>.<namespace>.svc.cluster.local`, resolving to its stable virtual IP, and
  kube-proxy forwards connections to a ready pod behind it. The local values use these names
  fully qualified with a trailing dot, e.g. `postgres.payops.svc.cluster.local.`: the dot
  makes the name absolute, so the resolver skips the search domains it would otherwise try
  first (pods use `ndots:5`).
- **Ingress** is the only way in from outside, over HTTPS, on two hosts: the providers' host,
  path prefix `/webhooks` to webhook-api; and the ops host, everything to the ops console,
  which serves the app and forwards `/api/webhook-events`, `/api/ledger`,
  `/api/dead-letters`, `/api/v1/conversations` and `/api/v1/dead-letters`. `/api` isn't routed in the Ingress itself: GKE's load balancer can't
  strip the prefix, and paths like `/ledger` would clash with the console's own routes.
  The services' `/healthz` and `/metrics` aren't reachable on either host; `/readyz` only on the ops
  host, as `/api/health/<service>` for the Services Health page. A separate ops host so it can get its own protection without
  touching provider traffic. `ingress.className` picks the controller: `nginx` on minikube
  (the `ingress` addon, ingress-nginx, retired upstream, local use only, plus
  `minikube tunnel`); `gce` on GKE, which creates a Google Application Load Balancer,
  health-checks pods on their readiness path, and gets a Google-managed certificate per
  host (`ManagedCertificate`) with plain HTTP turned off. With curl, `--resolve` sends the
  host name without editing the hosts file and `-k` accepts the self-signed certificate.
- **Startup order.** Kubernetes has no `depends_on`. The apps exit if Postgres or RabbitMQ
  isn't reachable yet and the kubelet restarts them with back-off, so a few restarts on the
  first start are expected (`kubectl -n payops logs <pod> --previous` shows why).
- **Probes.** Liveness uses `/healthz` (process only, so a database outage doesn't restart
  every pod), readiness uses `/readyz` (Postgres and RabbitMQ checks; failing takes the pod
  out of its Service without restarting it), and a startup probe covers slow boots.
- **Security.** Every container runs as its image's non-root user with all capabilities
  dropped, no privilege escalation and no service-account token; the apps and Redis also
  have a read-only root filesystem. `enableServiceLinks: false` stops Kubernetes from
  injecting variables such as `REDIS_PORT=tcp://…`, which would clash with the app settings.
- **Updates.** A Deployment rolls out when its pod template changes. Outside `local`, CI sets a
  new image tag per build, which does. Locally the tag is always `:local` (with
  `imagePullPolicy: Never`), so `--restart` sets `global.restartedAt`, the pod annotation
  `kubectl rollout restart` uses; a later deploy without `--restart` keeps the previous value,
  so it doesn't restart the pods again.
- **Changing queue arguments** needs the old consumers gone first (see the ledger worker's
  "Changing queue arguments"): `kubectl -n payops scale deployment/ledger-worker --replicas=0`
  (the autoscaler leaves a Deployment at 0 alone), delete the queue, then deploy; Helm's
  rollout brings the pods back at the autoscaler's minimum.
- **Reset:** `helm -n payops uninstall payops payops-infra` removes the releases but keeps the
  PVCs; `kubectl delete namespace payops` deletes everything, including the volumes and the
  Secrets. To start only the database over (re-running the init script), delete the
  StatefulSet and then its PVC (`kubectl -n payops delete statefulset postgres`,
  `kubectl -n payops delete pvc data-postgres-0`), then deploy again.

### Autoscaling

`templates/hpa.yaml` scales each service (and `templates/ops-console.yaml` the console) between `autoscaling.minReplicas` and
`maxReplicas` (per environment, table above):

| App           | Scales up when either is exceeded                                            |
| ------------- | ---------------------------------------------------------------------------- |
| webhook-api   | average CPU 70% of the 100m request; average memory 80% of the 128Mi request |
| ledger-worker | the same                                                                     |
| ai-copilot    | the same                                                                     |
| ops-console   | average CPU 70% of the 20m request; average memory 80% of the 32Mi request   |

All use a HorizontalPodAutoscaler, which needs metrics-server (local step 3; built into GKE).

- **Two metrics.** The HPA computes a pod count for each metric and uses the higher, so either
  one can scale up, and it scales down only when both allow it.
- **A backlog doesn't scale ledger-worker.** A queue consumer can fall far behind while its
  CPU and memory stay low (each message mostly waits on I/O). Watch the queue length
  (`rabbitmqctl list_queues`) until a queue-based metric is added.
- **Memory is a weak signal for Node.js.** V8 keeps its heap after a peak, so memory often
  doesn't fall when traffic does and can hold extra pods up after a burst; and memory that
  keeps growing is usually a leak, which more pods don't fix. Keep the memory target above
  the idle usage (`kubectl top pods`); if idle pods are near it, raise the memory request.
- **Up fast, down slowly.** Both add up to 2 pods every 30 s, and remove at most 1 pod per
  minute after 5 minutes of lower load, so a short dip doesn't remove pods needed again soon.
- **The Deployments set no `replicas`;** the autoscalers own the count.
- **Ceiling.** Each pod opens its own Postgres pool (10 connections), so keep `maxReplicas`
  x pool size, over all services, within Postgres's `max_connections`.
- **Check:** `kubectl -n payops get hpa` shows targets, current values and
  replica counts; `kubectl -n payops describe hpa webhook-api` shows scaling events.

## Webhook API

`POST /webhooks/:provider` accepts a payment event signed with HMAC-SHA256 in the
`X-Payment-Signature` header. The signature covers selected body fields joined with `:`; see
[ADR 0001](docs/adr/0001-webhook-signature-scheme.md) for the scheme and a test vector.

| Response | When                                                                                                            |
| -------- | --------------------------------------------------------------------------------------------------------------- |
| `202`    | Signature and body valid; new event stored (and published if it moves money, see below)                         |
| `200`    | Signature and body valid; `(provider, event_id)` already stored (`{"status":"duplicate"}`), not published again |
| `401`    | Signature missing, malformed or wrong (same body in every case)                                                 |
| `400`    | Signature valid, body invalid (for example, a currency other than `USD`)                                        |
| `500`    | Storing or publishing failed; nothing was stored, so the provider's retry is processed normally                 |
| `503`    | Processing exceeded `HANDLER_TIMEOUT_MS`                                                                        |

- **Storage:** each event is a row in `webhook_events` (one column per body field, plus
  `provider` and `received_at`), unique on `(provider, event_id)`. Duplicates are detected
  by a single `INSERT ... ON CONFLICT DO NOTHING`, which is safe under concurrent deliveries.
- **Publishing:** only new events that move money are published: operation `purchase`,
  `capture`, `refund` or `chargeback`, status `succeeded`, and `amount_minor` above zero
  (`isMoneyMovingEvent` in `@payops/common`). Others (`authorize`, `void`, pending or failed
  events) are stored and answered `202` but not published. Published events go to the durable topic exchange `webhook.events` with routing
  key `webhook.<provider>.<operation>` (for example `webhook.mockpay.purchase`), as
  persistent JSON with message id `<provider>:<event_id>` and the request's
  `x-correlation-id` header. The body has camelCase keys (`eventId`, `amountMinor`, ...;
  `WebhookEventMessage`). `metadata` is stored but not published. Bind `webhook.#` for
  every event. The exchange name, routing key and message id helpers, and the message type
  are shared from `@payops/common`.
- **Delivery guarantee:** the insert and the publish share a database transaction that
  commits only after RabbitMQ confirms the message. An event is therefore never stored
  without being published; in rare failures (commit fails after the confirm) it is published
  twice, so consumers must deduplicate on the message id. The transactional outbox, which
  removes the broker call from the transaction, is planned.
- **Skipping the signature check (local testing only):** set
  `WEBHOOK_SIGNATURE_CHECK_DISABLED=true` in `services/webhook-api/.env` to accept unsigned
  webhooks; bodies are still validated (400). The service refuses to start with it unless
  `APP_ENV=local`, and logs a warning at startup and on every skipped check. A running
  Compose container reads `.env` only when it's created: recreate it after changing the value.

### Operations endpoints

For operations staff, served on the ops host under `/api` (`https://ops.payops.local/api/...`,
through the ops console's nginx; see Kubernetes above), never on the providers' host. **No authentication yet**: add it before exposing the ops host beyond a
local cluster.

| Endpoint                          | Does                                                                                     |
| --------------------------------- | ---------------------------------------------------------------------------------------- |
| `GET /webhook-events`             | `200 {"items":[...],"nextCursor":"..."}`, newest first, without `metadata`               |
| `GET /webhook-events/stats`       | `200 {"total","succeeded","failed","pending"}`: events matching the list's filters       |
| `GET /webhook-events/stats/daily` | `[{"day","count"}]`, for the same filters plus `timeZone` (an IANA name, required)       |
| `GET /webhook-events/:id`         | `200` one event with `metadata`; `404` unknown id; `400` id not a UUID                   |
| `POST /webhook-events`            | Creates an event the provider never delivered: `201 {"id","published"}`; `409` if stored |
| `POST /webhook-events/:id/replay` | Publishes a stored event again: `202 {"messageId"}`; `404`; `422` if it moves no money   |

- **Filters** (optional, combined with AND): `provider`, `merchantId`, `transactionId`,
  `operation`, `status`, `source` (`provider` or `manual`), `receivedFrom` (inclusive) and
  `receivedTo` (exclusive), as ISO 8601 times. `limit` is 1 to 100 (default 20). Invalid
  values answer `400`.
- **Statistics** take the same filters and are counted per request, so the cost grows with the
  range: without `receivedFrom` the whole table is read.
- **Cursor pagination:** pass `nextCursor` back as `cursor` (with the same filters) until it
  is `null`. Pages are ordered by `(received_at, id)` descending and continue after the
  last row of the previous page (keyset pagination, served by the index on those two
  columns), so events arriving meanwhile don't shift pages, and deep pages cost the same as
  the first. There's no total count or page number. A cursor that points at no event
  answers `400`. (The cursor helpers are shared from `@payops/common`.)
- **Creating a missing event** (`POST /webhook-events`): for an event the provider shows in
  its dashboard but never sent. The body has the webhook's fields in camelCase plus
  `provider` (letters, digits, `_` and `-`: it becomes a routing-key segment), and no
  signature. It's stored with `source: "manual"` through the same code as a webhook, so it's
  deduplicated on `(provider, eventId)`: `409` with the existing `id` if it's already stored,
  and if the provider delivers it later, that webhook is a duplicate. Published only if it
  moves money.
- **Replay** (`POST /webhook-events/:id/replay`): publishes the stored event again with its
  original message id `<provider>:<event_id>` and an `x-replayed: true` header. A consumer
  that already processed it finds the id in its inbox and does nothing, so replaying is safe
  to repeat; it's for events whose processing was lost. Writes nothing, so it needs no lock.
  Events that move no money were never published: `422`.

Integration tests run against the Compose infrastructure (migrations applied):

```bash
pnpm compose:infra
pnpm migration:run webhook-api
pnpm test:integration webhook-api
```

## Ledger worker

- **Queues:** on startup it asserts the `webhook.events` exchange and four durable queues:

  | Queue                                   | Role                                                                    |
  | --------------------------------------- | ----------------------------------------------------------------------- |
  | `ledger-worker.webhook-events`          | Bound to `webhook.#`; consumed. Dead-letters (nack) to the DLQ          |
  | `ledger-worker.webhook-events.retry`    | Not consumed. Each message waits its own TTL, then dead-letters back    |
  | `ledger-worker.webhook-events.dlq`      | Consumed: each message is moved to `failed_messages` (see Dead letters) |
  | `ledger-worker.webhook-events.dlq.hold` | Not consumed. A dead letter that couldn't be stored waits 30 s here     |

  Each consuming service binds its own queue, so each gets every event; events published
  while the worker is down wait in the queue.

- **Postings:** each event is one ledger transaction with two postings that sum to zero
  (signed `amount_minor`: positive is a debit). Every merchant has a `provider_clearing`
  account (money the provider owes us) and a `merchant_payable` account (money we owe the
  merchant) per currency, created on first use:

  | Operation              | Debit (+)           | Credit (-)          |
  | ---------------------- | ------------------- | ------------------- |
  | `purchase`, `capture`  | `provider_clearing` | `merchant_payable`  |
  | `refund`, `chargeback` | `merchant_payable`  | `provider_clearing` |

  A balance is `SUM(amount_minor)` of an account's postings; nothing stores it. Events are
  recorded as facts: a refund with no matching purchase is still recorded.

- **Idempotency:** in the same database transaction as the postings, the worker inserts
  `(consumer, message_id)` into `inbox_messages`. A redelivered message hits the primary key,
  records nothing, and is acked (`ledger event already recorded`). `ledger_transactions` is
  also unique on `(provider, event_id)`. Inbox rows are never deleted.
- **Database guards** (migration `CreateLedger`): `ledger_transactions`, `ledger_postings`
  and `inbox_messages` reject `UPDATE`, `DELETE` and `TRUNCATE` (append-only), and a deferred
  constraint trigger rejects, at `COMMIT`, any transaction whose postings are fewer than two,
  mix currencies, or don't sum to zero.
- **Validation:** the body is checked against `WebhookEventMessage`; a message that isn't a
  money-moving event (which webhook-api doesn't publish) is logged and acked.
- **Failures:** a message is acked once recorded, so a crash means redelivery, not loss. Up
  to 10 messages are in flight per process (prefetch). A transient failure (database down,
  timeout) is republished to the retry queue with a delay of exponential backoff with full
  jitter (1 s base, 60 s cap) and an `x-retry-attempt` header; after 5 attempts it goes to the
  DLQ. Invalid messages and data errors (SQLSTATE classes 22, 23, 42) go straight to the DLQ.
  DLQ messages carry `x-dead-letter-reason` (`not-retryable` or `retries-exhausted`),
  `x-last-error` and a unique `x-dead-letter-id`. A message that isn't JSON is nacked and the
  queue dead-letters it to the DLQ.
  Retry delays are per message, and RabbitMQ expires only the message at the head of a
  queue, so a short delay can wait behind a longer one (at most 60 s).
- **Changing queue arguments:** a queue's arguments are fixed when it's created; declaring
  it with different ones fails (`PRECONDITION_FAILED`) and the worker doesn't start. Delete
  an outdated queue once (its messages are lost): queues created before the retry/DLQ setup
  (`ledger-worker.webhook-events`), and a DLQ created before the hold queue
  (`ledger-worker.webhook-events.dlq`). For example
  `docker exec payops-rabbitmq rabbitmqctl delete_queue ledger-worker.webhook-events.dlq`, or
  `kubectl -n payops exec rabbitmq-0 -- rabbitmqctl delete_queue ledger-worker.webhook-events.dlq`.
  Stop the old workers first: a running one re-declares the queue with the old arguments as
  soon as its consumer is cancelled, and the new version then fails to start. In Kubernetes,
  scale ledger-worker to 0 before deleting (Kubernetes above).

### Dead letters

RabbitMQ can't list a queue without taking messages off it, and a queue has no status or
search, so the worker moves every DLQ message into the `failed_messages` table (body as
text, JSON or not; headers; reason; last error; attempts) and acks it. The row's id is the
message's `x-dead-letter-id`, so a DLQ message delivered twice is stored once. If storing
fails (database down), the message is nacked, waits 30 s in the hold queue and comes back:
never lost, no tight loop.

### Operations endpoints

Served on the ops host under `/api` (`https://ops.payops.local/api/...`) with **no authentication
yet**, like webhook-api's.

| Endpoint                                     | Returns                                                                            |
| -------------------------------------------- | ---------------------------------------------------------------------------------- |
| `GET /ledger/transactions`                   | Newest first, cursor-paginated (as `/webhook-events`)                              |
| `GET /ledger/transactions/stats`             | Count, and count and amount per operation and currency, for the same filters       |
| `GET /ledger/transactions/stats/daily`       | `[{"day","count"}]`, for the same filters plus `timeZone` (an IANA name, required) |
| `GET /ledger/transactions/:id`               | One transaction with its postings (debits first) and their account types           |
| `GET /ledger/merchants`                      | Merchants with their account balances, by merchant id, cursor-paginated            |
| `GET /ledger/accounts/stats`                 | Accounts, merchants and net balance per type and currency, for the same filters    |
| `GET /ledger/merchants/:merchantId/balances` | Each account's balance: `SUM` of its postings, computed per request                |
| `GET /dead-letters`                          | Dead letters, newest first, cursor-paginated, without body and headers             |
| `GET /dead-letters/stats`                    | `{"total","pending","requeued"}`, for the same filters                             |
| `GET /dead-letters/:id`                      | One dead letter with its body and headers                                          |
| `DELETE /dead-letters/:id`                   | Deletes it for good, pending or requeued: `204`                                    |
| `POST /dead-letters/:id/requeue`             | Sends it back to its queue: `202`; `409` already requeued; `422` body not JSON     |

- **Transaction filters:** `merchantId`, `provider`, `eventId`, `providerTransactionId`,
  `operation`, `currency`, `createdFrom` (inclusive), `createdTo` (exclusive); `limit` 1 to 100.
- **Account filters:** `merchantId`, `type` (`provider_clearing` or `merchant_payable`),
  `currency` (`USD`, `GBP`, `EUR` or `EGP`), `createdFrom` (inclusive) and `createdTo` (exclusive), on when the
  account was created; `limit` is 1 to 100 merchants. They apply to the accounts: a merchant is
  listed with its matching accounts only. Balances always include every posting.
- **Balances** are signed minor units: `provider_clearing` is normally positive (the provider
  owes us), `merchant_payable` normally negative (we owe the merchant). An unknown merchant
  has no accounts (`200`, empty list). A balance that a JS number can't hold exactly answers
  `500` rather than a wrong amount.
- **Dead-letter filters:** `status` (`pending` or `requeued`), `messageId`, `deadLetteredFrom`
  (inclusive) and `deadLetteredTo` (exclusive).
- **Delete:** can't be undone; only a log line with the message id remains. Deleting a pending
  message means the ledger never records it, unless the event is replayed from webhook-api.
- **Requeue:** fix the cause first. The copy keeps its message id (the inbox still
  deduplicates it) and gets a full set of attempts. It happens once per dead letter, even
  under concurrent requests: `UPDATE ... WHERE status = 'pending'` locks the row, so the
  second request gets `409`; the status commits only after the broker confirms the publish.
  If it fails again, it comes back as a new dead letter with `x-requeued-from` set to the old
  one's id.

Integration tests (Compose infrastructure, migrations applied) cover the postings, duplicate
and concurrent deliveries, the database guards, the retry and DLQ paths, and the operations
endpoints (including concurrent requeues):

```bash
pnpm migration:run ledger-worker
pnpm test:integration ledger-worker
```

### Database migrations (TypeORM)

Each service owns its schema. Migrations live in `services/<name>/migrations/` and run from
the CLI, never at app startup. They read the service's `.env`, so PostgreSQL must be running
(`pnpm compose:infra`). In
Kubernetes the same command runs in a Job from the service's `migrate` image, where the
settings come from the environment instead of `.env` (see Kubernetes above).

From the repo root, naming the app (the `@payops/` scope is optional). The app name is
required, so a migration never runs against every database by accident; an unknown app, or
one without migrations, fails with the list of apps that have them.

```bash
pnpm migration:run webhook-api               # apply pending migrations
pnpm migration:show webhook-api              # [X] applied, [ ] pending
pnpm migration:revert webhook-api            # undo the last one (add -t none for one that opts out of transactions)
pnpm migration:generate webhook-api <Name>   # diff entities vs database -> migrations/<Name>
```

`scripts/migrate.mjs` runs the app's own `migration:*` script, so
`pnpm -F @payops/webhook-api migration:run` still works too. For a Python app (a folder with an
`alembic.ini`: `ai-copilot`) it runs Alembic with uv in that folder instead: run = `upgrade head`,
revert = `downgrade -1`, show = `history`, generate = `revision --autogenerate -m <Name>`.

Each entity lives in the module that owns it (`src/modules/<name>/entities/*.entity.ts`, with
an `index.ts`). The module registers it with `TypeOrmModule.forFeature`, and the app's
connection loads every registered entity automatically; the CLI finds the same files by
path. `synchronize` is always off: the schema changes only through
migrations. In the Compose stack, run migrations from your machine before starting the apps.

Every NestJS service also exposes `/healthz`, `/readyz` and `/metrics` (Prometheus), provided by
`@payops/common`:

- `GET /healthz` (liveness) answers `200 {"status":"ok"}` while the process is up. It doesn't
  check whether dependencies are up; it answers `503` only when a restart is the fix (a
  RabbitMQ or Redis client gave up reconnecting, see below).
- `GET /readyz` (readiness) checks, in parallel and with a 1.5 s timeout each, only the
  dependencies the service registers: both services check Postgres (`SELECT 1`) and RabbitMQ
  (Redis is checked with `PING` once a service uses it). All up:
  `200 {"status":"ok","checks":{"postgres":"up","rabbitmq":"up"}}`. Any down: `503` with
  `"status":"unavailable"` and the same `checks`. Failures are logged when a check goes down
  or recovers, not on every probe.
- **Reconnects.** If the RabbitMQ connection, a channel or a consumer is lost, the service
  rebuilds everything (exchanges, queues, bindings, consumers); ioredis reconnects Redis by
  itself. Both wait with exponential backoff and full jitter (0.5 s doubling to 30 s) and give
  up after 20 failed attempts in a row. While reconnecting, `/readyz` answers 503 and
  publishing fails at once; after giving up, `/healthz` answers 503 so Kubernetes restarts
  the pod. Messages delivered but not acked before the drop are redelivered.

## AI Copilot

A Python service (FastAPI): conversations with a Claude model (Anthropic API), saved in its own
PostgreSQL database (SQLAlchemy, Alembic migrations), and the classification of dead letters,
which it reads from ledger-worker's API. It needs Python 3.12+ and
[uv](https://docs.astral.sh/uv/), the database (`pnpm compose:infra`, then
`pnpm migration:run ai-copilot`), and Anthropic credentials: `ANTHROPIC_API_KEY` in its `.env`, or
an `ant auth login` profile. Run it from its own folder; the pre-push hook, CI and the `pnpm`
commands for a project (`dev`, `test`, `lint`, ...) don't cover it yet. Compose and the Helm chart
do (see Docker and Kubernetes above).

```bash
cd services/ai-copilot
uv sync                                  # create .venv and install the locked dependencies
cp .env.example .env                     # set ANTHROPIC_API_KEY (or run `ant auth login`)
uv run fastapi dev                       # http://localhost:8000, reloads on changes
uv run pytest                            # unit tests (no database, no API calls)
uv run pytest -m integration             # the repository against the real database (from .env)
uv run ruff check . && uv run mypy .
```

| Endpoint                                        | Response                                                                                                                                                                                  |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /healthz`                                  | `200 {"status":"ok"}` while the process is up                                                                                                                                             |
| `GET /readyz`                                   | `200 {"status":"ok","checks":{"postgres":"up","anthropic":"up","ledger-worker":"up"}}`; `503` `"unavailable"` if `postgres` or `anthropic` is `"down"` (`ledger-worker` is only reported) |
| `GET /api/v1/conversations`                     | `200 {"items":[conversation],"nextCursor":...}`, the most recently active first                                                                                                           |
| `POST /api/v1/conversations`                    | `201 {"conversation":...,"messages":[user, answer]}`: starts a conversation with its first message                                                                                        |
| `GET /api/v1/conversations/{id}`                | `200` the conversation (`id`, `title`, `createdAt`, `lastMessageAt`); `404` if unknown                                                                                                    |
| `GET /api/v1/conversations/{id}/messages`       | `200 {"items":[message],"nextCursor":...}`, newest first; `404` if unknown                                                                                                                |
| `POST /api/v1/conversations/{id}/messages`      | `201` as for starting one: continues it; `404` if unknown                                                                                                                                 |
| `PATCH /api/v1/conversations/{id}`              | `200` the conversation: renames it with `{"title":"..."}` (1 to 80 characters after trimming, else `422`); `404` if unknown                                                               |
| `DELETE /api/v1/conversations/{id}`             | `204`: deletes the conversation and its messages (`ON DELETE CASCADE`), for good; `404` if unknown                                                                                        |
| `POST /api/v1/dead-letters/{id}/classification` | `200 {"category","action","confidence","summary"}`: why a dead letter failed (below); `404` if ledger-worker has no such dead letter                                                      |

- **Lists** take `limit` (1 to 100; 20 conversations, 30 messages by default) and `cursor` (a
  previous page's `nextCursor`, null on the last page; a malformed one is a `400`). Keyset
  pagination: conversations by `(last_message_at, id)`, messages by their insert order (`seq`), so
  a deep page costs the same as the first. A conversation cursor holds the last row's
  `(last_message_at, id)`, a position, so it still works after that conversation is deleted or
  continued; a message cursor holds the last message's id (one from another conversation is a
  `400`). Continuing a conversation moves it to the top, so one can appear on two pages while
  you page; the console merges them by id. Renaming doesn't move it.
- **Sending** takes `{"message":"..."}`, 1 to 4000 characters after trimming (else `422`). The model
  gets the conversation's last 40 messages (20 turns) as history, then the message. A new
  conversation gets its title from a second model call made at the same time as the answer (the
  first message's start if that call fails). The model is called first; the turn (and, for a new
  conversation, the conversation itself) is then saved in one transaction, so a failed call saves
  nothing and no conversation is ever empty. Messages are sent **unmasked** (no masking of card
  numbers, IBANs or emails): synthetic data only.
- **Streaming.** With `Accept: text/event-stream`, both POSTs answer `200` with server-sent events
  instead of the JSON `201` (`curl -N -H 'Accept: text/event-stream' ...`):
  - `event: delta`, `data: {"text":"..."}`: the next piece of the answer, as the model writes it;
  - then `event: done` with the saved turn (the 201's body), or `event: error` with
    `{"message":"...","status":...}` (the status the same failure gets without streaming: 404,
    502, 504, 500) and nothing saved.

  A bad body (`422`) or an unknown conversation (`404`) is still a plain JSON error, before the
  stream. The turn is saved only after the last piece, as without streaming. If the client
  disconnects, the model call is cancelled (no more tokens generated) and nothing is saved.
  Limits: no event from the model for 15 s, or 60 s for the whole answer, ends it with a `504`
  error event. 15 s stays under the proxies' read timeouts (18 s nginx, 20 s ingress), which
  apply between two reads, not to the whole response; the console gives up after 65 s. The
  service sends `X-Accel-Buffering: no` so nginx passes each event on at once. GKE's load
  balancer limits a whole response to 30 s by default: raise its backend `timeoutSec` above 60 s
  before the console runs there.

- **Languages.** `Accept-Language` picks English (the default) or Arabic: the first of the two in the
  header (`app/language.py`). Chat answers follow the language of the user's message, and the
  header only decides when the message has no clear one; the chat's system prompt says only that, and how to write Arabic
  (`ANSWER_SYSTEM_PROMPT` in `app/copilot.py`). Titles follow the message too. A dead letter's
  `summary` is in the header's language; its other fields are codes. Error messages are always in
  English. Not covered by evals yet.
- **Errors** are `{"message":"..."}`: `504` when the model doesn't answer within the timeout, `502`
  for any other model error (API error, rate limit, missing or invalid credentials). Details are
  logged, not returned.
- **Classifying a dead letter.** The service reads it from ledger-worker (`GET
/dead-letters/{id}`, `LEDGER_WORKER_URL`) and asks the model with structured outputs: the answer
  is constrained to the response's JSON schema, then validated with Pydantic, which also checks
  what the schema can't carry (the summary's 300 characters). The lists are closed:
  - `category`: `invalid_payload`, `data_conflict`, `database_unavailable`, `timeout`,
    `code_bug`, `unknown`;
  - `action`: `requeue`, `fix_then_requeue`, `discard`, `investigate`;
  - `confidence`: `low`, `medium`, `high`; `summary`: plain text, at most 300 characters.

  An answer outside them (or a refusal, or one cut off at `max_tokens`) is a `502`, never
  returned. **What the model sees** is an allowlist, so nothing needs masking: the reason, the
  attempts, the queue, and from the body only `provider`, `operation`, `status`, `amountMinor` and
  `currency`, each only if it matches a strict pattern (lowercase letters, a currency code, an
  integer; no digits in the tokens, so no card number, IBAN or email can pass), plus the names of
  missing or invalid fields. The error message (`lastError`), the headers and the raw body are
  never sent, so causes the reason alone can't tell apart come back with low confidence. The
  system prompt (`app/dead_letters/classifier.py`) describes ledger-worker's real behaviour:
  what it retries and dead-letters, what `attempts` counts, and what a requeue does (same body,
  deduplicated). It also says what each fact means, which causes fit each reason, and how to set
  the confidence. The user turn is the facts in `<dead_letter>` tags, then the task. Errors:
  `502`/`504` when ledger-worker fails or doesn't answer within 3 s, or as for sending when the
  model does; the model gets 12 s (3 + 12 stays under nginx's 18 s). Nothing is saved: each call
  asks the model again. Not covered by evals yet (`evals/` is planned).

- **Probes.** `/healthz` never checks dependencies: an outage must take pods out of the Service,
  not restart them. `/readyz` runs `SELECT 1`, looks up the configured model (`GET
/v1/models/{id}`: no tokens, so free) and calls ledger-worker's `/healthz`, in parallel, each
  within 1.5 s. Each probe makes one such request. ledger-worker is reported but doesn't decide
  the status: only classifying dead letters needs it, and a `503` would take every pod out of the
  Service, the chat included. Its `/healthz`, not its `/readyz`: the question is whether it can be
  reached; its own probe already checks its Postgres and RabbitMQ. The log shows only changes
  (down, back up). Compose's healthcheck uses `/healthz`, so
  the stack starts without a key.

Settings are environment variables; locally they can also come from `services/ai-copilot/.env`
(git-ignored, never in the image), read whatever the working directory. Environment variables win
over the file, and a missing file is skipped. Compose reads the same file (optional there) and
points the database settings at its container. The key: `ANTHROPIC_API_KEY`, or, when it is empty,
an `ant auth login` profile on your machine; in Kubernetes the key and the database password come
from `payops-secrets` (`anthropic-api-key`, `ai-copilot-db-password`). An existing cluster's Secret
needs both added before the next deploy, or the migration Job and the ai-copilot pods won't start:
`kubectl -n payops patch secret payops-secrets -p "{\"stringData\":{\"anthropic-api-key\":\"$env:ANTHROPIC_API_KEY\",\"ai-copilot-db-password\":\"ai-copilot-local\"}}"`.
Its in-cluster Postgres also needs the `ai_copilot` database: the init script runs only on an empty
volume, so run the SQL above in the postgres pod
(`kubectl -n payops exec -i postgres-0 -- psql -U payops -d payops -v name=ai_copilot -v password=ai-copilot-local`, then the three statements).

| Variable                                 | Default                 | Meaning                                                                                       |
| ---------------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------- |
| `ANTHROPIC_API_KEY`                      | (empty)                 | Your Anthropic API key; never logged                                                          |
| `ANTHROPIC_MODEL`                        | `claude-opus-5-5`       | Model ID                                                                                      |
| `ANTHROPIC_MAX_TOKENS`                   | `1000`                  | Output cap per answer (and per title)                                                         |
| `ANTHROPIC_TIMEOUT_SECONDS`              | `15`                    | No retries; under the console nginx (18 s) and ingress (20 s) timeouts                        |
| `ANTHROPIC_STREAM_IDLE_TIMEOUT_SECONDS`  | `15`                    | Streaming: longest wait for the model's next event; under the proxies' read timeouts          |
| `ANTHROPIC_STREAM_TOTAL_TIMEOUT_SECONDS` | `60`                    | Streaming: the whole answer; the console waits 65 s (`STREAM_TIMEOUT_MS`)                     |
| `ANTHROPIC_CLASSIFY_TIMEOUT_SECONDS`     | `12`                    | Classifying a dead letter: the model call, after ledger-worker's 3 s                          |
| `LEDGER_WORKER_URL`                      | `http://127.0.0.1:3001` | ledger-worker's API, for dead letters (`http://ledger-worker:3001` in Compose and Kubernetes) |
| `LEDGER_WORKER_TIMEOUT_SECONDS`          | `3`                     | Reading a dead letter from ledger-worker                                                      |
| `POSTGRES_HOST`                          | `127.0.0.1`             | Not `localhost`: on Windows that tries IPv6 first (~2 s to fall back)                         |
| `POSTGRES_PORT`                          | `5432`                  | `54321` for `pnpm compose:infra` (in `.env.example`)                                          |
| `POSTGRES_USER` / `POSTGRES_DB`          | `ai_copilot`            | The service's role and database                                                               |
| `POSTGRES_PASSWORD`                      | (required)              | The role's password                                                                           |
| `POSTGRES_POOL_SIZE`                     | `5`                     | Connections per pod (a hard cap)                                                              |
| `POSTGRES_CONNECT_TIMEOUT_SECONDS`       | `5`                     | Connecting, and waiting for a free pooled connection                                          |
| `POSTGRES_STATEMENT_TIMEOUT_SECONDS`     | `5`                     | Per statement, enforced by the client and the server                                          |

`APP_ENV` takes the same values as in the other services (default `local`). Swagger UI (`/docs`) and
`/openapi.json` are off in `pre-production` and `production`.

Planned: `/metrics`, JSON logs with `correlation_id` (passed on to ledger-worker), authentication
(then conversations per user and tenant), PII masking, a fuller system prompt (today it only sets
the language), evals for the dead-letter
classification, and the Copilot's retrieval and tools.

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
services/ledger-worker/ Queue consumer, ledger postings
apps/ops-console/       Ops console and Copilot UI (static landing page; React app at /dashboard)
services/ai-copilot/    AI Copilot (conversations with Claude, PostgreSQL); MCP server planned
services/wallet/        Wallets and transfers                (planned)
evals/                  Golden datasets and eval runner      (planned)
infra/postgres/initdb/  PostgreSQL init scripts (database per service)
infra/k8s/              Helm charts (payops, payops-infra) and per-environment values
docs/adr/               Architecture decision records
packages/common/        Shared NestJS code: env, logging, Swagger, health, metrics,
                        HTTP timeouts, Postgres (TypeORM), RabbitMQ, Redis
scripts/                Monorepo tooling, seed data, load tests
```

## Contributing workflow

- `main` is the only long-lived branch. Feature branches start from it, open pull requests
  into it, are squash-merged, and are deleted after the merge.
- `main` is protected by a repository ruleset (Settings → Rules → Rulesets):
  no deletion or force-push, changes only through a pull request with one approval, and the
  four CI checks (`check (lint)`, `check (typecheck)`, `check (test)`, `check (openapi)`)
  must pass, reported
  by GitHub Actions, on a branch that is up to date with `main`. A pull request can't
  merge while a check fails or is missing.
- Repository admins can bypass the ruleset (merge without the approval or the checks, or
  push directly). With a single maintainer that is the only way to merge, since you can't
  approve your own pull request; tick the bypass box only after the checks have passed.

Architecture decisions live in [`docs/adr/`](docs/adr/). Project conventions for contributors
and AI assistants are in [`CLAUDE.md`](CLAUDE.md).
