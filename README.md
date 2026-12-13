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
| Ops console (React)          | `apps/ops-console/`       | Planned (Phase 2)                                                                                 |
| AI Copilot (Python, FastAPI) | `services/ai-copilot/`    | Planned (Phase 3)                                                                                 |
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
pnpm compose:infra up -d   # infrastructure only (see Compose below)
pnpm migration:run webhook-api   # create/update webhook-api's tables
pnpm migration:run ledger-worker # and the ledger's
pnpm start:dev                     # or one service: pnpm start:dev webhook-api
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

Each service has a multi-stage `Dockerfile` with three targets, all running as the non-root
`node` user:

| Target              | Equivalent of              | What it runs                                                                     |
| ------------------- | -------------------------- | -------------------------------------------------------------------------------- |
| `runtime` (default) | `pnpm start`               | Compiled `dist/` with production dependencies only                               |
| `dev`               | `pnpm start:dev`           | `nest start --watch` with all dependencies; reloads on `src/` edits              |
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

### Compose: full local stack

`compose.yaml` runs both services (production `runtime` target) with PostgreSQL 18, Redis 8
and RabbitMQ 4. Every container has a healthcheck, and the services start only after their
dependencies report healthy.

```bash
cp services/webhook-api/.env.example services/webhook-api/.env     # if not done yet
cp services/ledger-worker/.env.example services/ledger-worker/.env
pnpm compose:app up -d --build
pnpm compose ps                              # wait until every STATUS shows (healthy)
pnpm compose logs -f webhook-api
pnpm compose down                            # keeps data; `down -v` also deletes the volumes

# Selective startup (profiles):
pnpm compose:infra up -d                     # postgres + redis + rabbitmq
pnpm compose --profile postgres up -d        # one service
pnpm compose --profile postgres --profile redis up -d
```

| Service       | Container              | Host address                                                                | Healthcheck                                    |
| ------------- | ---------------------- | --------------------------------------------------------------------------- | ---------------------------------------------- |
| Webhook API   | `payops-webhook-api`   | `http://localhost:3000`                                                     | `GET /readyz` (Node `fetch`)                   |
| Ledger worker | `payops-ledger-worker` | `http://localhost:3001`                                                     | `GET /readyz` (Node `fetch`)                   |
| PostgreSQL    | `payops-postgres`      | `localhost:54321` (admin user/password/db `payops`/`payops-local`/`payops`) | `pg_isready` over TCP                          |
| Redis         | `payops-redis`         | `localhost:6379`                                                            | `redis-cli ping` returns `PONG`                |
| RabbitMQ      | `payops-rabbitmq`      | `localhost:5672`; management UI `http://localhost:15672`                    | `rabbitmq-diagnostics check_port_connectivity` |

- Services read their `.env` (required) and Compose then pins `NODE_ENV=production` and
  `PORT`. Change ports in `compose.yaml`, not in `.env`.
- **Database per service.** On first start, `infra/postgres/initdb/01-service-databases.sh`
  creates a database and login role for each service:

  | Service       | Database / role | Password (default)    |
  | ------------- | --------------- | --------------------- |
  | Webhook API   | `webhook_api`   | `webhook-api-local`   |
  | Ledger worker | `ledger_worker` | `ledger-worker-local` |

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

`compose.dev.yaml` is layered on `compose.yaml`. It runs both services from the `dev` target
(`nest start --watch`, `NODE_ENV=development`); the infrastructure, healthchecks and
connection settings are the same as above.

```bash
pnpm compose:dev up --build --watch   # infra + apps, apps in watch mode
pnpm compose:dev down
```

`--watch` keeps the stack in sync with your files:

| You change                                                                                      | What happens                                                                |
| ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `services/<name>/src/**`                                                                        | The file is copied into the container; Nest recompiles and restarts the app |
| `packages/common/src/**`, a `package.json`, `pnpm-lock.yaml`, `tsconfig*.json`, `nest-cli.json` | The image is rebuilt and the container recreated                            |
| `services/<name>/.env`                                                                          | Nothing; run `pnpm compose:dev up -d <service>` to recreate it              |

- Files are copied in, not bind-mounted, so changes are detected reliably on Docker Desktop
  (Windows and macOS). Tests, `dist/` and `node_modules/` are never copied (`.dockerignore`).
- The first start takes longer (Nx builds `packages/common`, then Nest compiles), so the
  services may take up to two minutes to report healthy.
- The dev stack uses the same container names and volumes as the production-image stack;
  run one at a time.
- To avoid repeating `-f`, set `COMPOSE_FILE=compose.yaml:compose.dev.yaml` (use `;` as the
  separator on Windows) in your shell or in the git-ignored root `.env`.

## Kubernetes (minikube)

`infra/k8s/` holds plain manifests for a local cluster, a step before the Helm chart. They are
shaped for a real cluster (`APP_ENV=production`); minikube only stands in for one. Everything
lives in the `payops` namespace, each component behind a ClusterIP Service.

```text
infra/k8s/
  manifests/        one folder per layer, numbered in the order they must exist
    00-namespace/   namespace.yaml
    10-infra/       postgres.yaml, redis.yaml, rabbitmq.yaml (StatefulSets)
    20-config/      <app>.yaml (ConfigMaps)
    30-apps/        <app>.yaml (Deployment + Service)
    40-autoscaling/ <app>.yaml (HorizontalPodAutoscaler)
    50-ingress/     webhook-api.yaml (providers), ops.yaml (operations staff)
  jobs/             <app>-migrate.yaml (migration Jobs, run by pnpm k8s:deploy)
```

`kubectl apply -R -f infra/k8s/manifests/` walks the folders and files in name order, so the
namespace exists before anything in it. Within a layer the order doesn't matter, so files
are named after what they hold. A new service adds one file to each app layer (20 to 40)
and, with a database, a Job.

- **webhook-api and ledger-worker:** a Deployment each, autoscaled between 2 and 5 pods
  (see Autoscaling below). A deleted or crashed pod is replaced at once, and a new version rolls out one pod at a time with no downtime
  (`maxSurge: 1`, `maxUnavailable: 0`). An old pod is removed only after a new one has
  passed its startup and readiness probes and stayed ready for 15 s (`minReadySeconds`); a
  new version that never gets there leaves the old pods serving and the rollout fails after
  180 s (roll it back with `kubectl rollout undo`). The Service spreads requests over the ready
  webhook-api pods; the ledger-workers share the queue as competing consumers.
- **PostgreSQL, RabbitMQ and Redis:** a StatefulSet each, with one pod (`postgres-0`,
  `rabbitmq-0`, `redis-0`). A deleted pod is re-created with the same name and, for
  Postgres and RabbitMQ, the same PersistentVolumeClaim (`data-postgres-0`,
  `data-rabbitmq-0`), so the data survives; Redis is a cache and starts empty. A
  StatefulSet, not a Deployment: RabbitMQ names its data after the hostname, and an update
  removes the old pod before starting the new one, so two Postgres servers never share a
  volume. Each has a headless Service (`<name>-headless`, required by the StatefulSet) and
  the usual Service the apps connect to. Keep `replicas: 1`: more replicas would be
  separate, unreplicated servers behind one Service. Deleting a StatefulSet keeps its PVCs.

```powershell
# 1. Build the runtime images and copy them into minikube (it can't see Docker Desktop's images)
#    Each service has two images from the same commit and tag: the app and its migrations.
docker build --target runtime -f services/webhook-api/Dockerfile -t payops/webhook-api:local .
docker build --target migrate -f services/webhook-api/Dockerfile -t payops/webhook-api-migrate:local .
docker build --target runtime -f services/ledger-worker/Dockerfile -t payops/ledger-worker:local .
docker build --target migrate -f services/ledger-worker/Dockerfile -t payops/ledger-worker-migrate:local .
minikube image load --overwrite=true payops/webhook-api:local payops/webhook-api-migrate:local `
  payops/ledger-worker:local payops/ledger-worker-migrate:local

# 2. Namespace, then the Secret and the init-script ConfigMap (kept out of git; synthetic values)
kubectl apply -f infra/k8s/manifests/00-namespace/
kubectl -n payops create secret generic payops-secrets `
  --from-literal=postgres-admin-password=payops-local `
  --from-literal=webhook-api-db-password=webhook-api-local `
  --from-literal=ledger-worker-db-password=ledger-worker-local `
  --from-literal=rabbitmq-user=payops `
  --from-literal=rabbitmq-password=payops-local `
  --from-literal=webhook-signing-secret=change-me-local-only
kubectl -n payops create configmap postgres-initdb --from-file=infra/postgres/initdb

# 3. metrics-server, for autoscaling (once per cluster; built into GKE)
minikube addons enable metrics-server

# 4. Deploy: infrastructure and settings, then each service's migration Job (waits for it
#    to succeed), then the apps. Run it again after every image rebuild (step 1).
pnpm k8s:deploy --context minikube --restart

# 5. Reach the API directly (all routes, bypasses the ingress)
kubectl -n payops port-forward svc/webhook-api 3000:3000  # then POST /webhooks/:provider

# 6. Or through the ingress: providers on webhooks.payops.local (only /webhooks/*), operations
#    staff on ops.payops.local (/webhook-events, /ledger, /dead-letters; no authentication yet).
#    Any order works: the controller picks up the Ingresses and certificates when they appear.
minikube addons enable ingress
& "C:\Program Files\Git\usr\bin\openssl.exe" req -x509 -newkey rsa:2048 -nodes -days 365 `
  -keyout $env:TEMP\tls.key -out $env:TEMP\tls.crt `
  -subj "/CN=webhooks.payops.local" -addext "subjectAltName=DNS:webhooks.payops.local"
kubectl -n payops create secret tls webhook-api-tls --cert=$env:TEMP\tls.crt --key=$env:TEMP\tls.key
& "C:\Program Files\Git\usr\bin\openssl.exe" req -x509 -newkey rsa:2048 -nodes -days 365 `
  -keyout $env:TEMP\ops.key -out $env:TEMP\ops.crt `
  -subj "/CN=ops.payops.local" -addext "subjectAltName=DNS:ops.payops.local"
kubectl -n payops create secret tls ops-tls --cert=$env:TEMP\ops.crt --key=$env:TEMP\ops.key
minikube tunnel                                           # in a second terminal, as administrator
curl.exe -k --resolve webhooks.payops.local:443:127.0.0.1 https://webhooks.payops.local/webhooks/acme ...
curl.exe -k --resolve ops.payops.local:443:127.0.0.1 "https://ops.payops.local/dead-letters?status=pending"
```

- **Check the context first.** `kubectl config current-context` must be `minikube`; add
  `--context minikube` to be sure the manifests never land on another cluster.
- **Service discovery** is DNS: every Service gets the name
  `<service>.<namespace>.svc.cluster.local`, resolving to its stable virtual IP, and
  kube-proxy forwards connections to a ready pod behind it (the Service's EndpointSlice lists
  them). The apps' ConfigMaps use these names fully qualified with a trailing dot, e.g.
  `postgres.payops.svc.cluster.local.`: the dot makes the name absolute, so the resolver
  skips the search domains it would otherwise try first (pods use `ndots:5`).
- **Ingress** is the only way in from outside, over HTTPS, on two hosts.
  `50-ingress/webhook-api.yaml`: `webhooks.payops.local`, path prefix `/webhooks` to
  webhook-api, for providers. `50-ingress/ops.yaml`: `ops.payops.local`, `/webhook-events` to
  webhook-api and `/ledger` and `/dead-letters` to ledger-worker, for operations staff. **The
  ops host has no authentication yet** (a deliberate, temporary choice): anyone who can reach
  it can read merchant data, create and replay events and requeue dead letters, so don't
  expose it beyond a local cluster until it has. A separate host so it can get its own
  protection without touching provider traffic. `/healthz`, `/readyz` and `/metrics` aren't
  routed on either host. An
  Ingress needs a controller: on minikube the `ingress` addon (ingress-nginx, retired upstream,
  local use only) plus `minikube tunnel`; on GKE set `ingressClassName: gce`, which creates a
  Google Application Load Balancer and health-checks pods on their readiness path. With curl,
  `--resolve` sends the host name without editing the hosts file and `-k` accepts the
  self-signed certificate.
- **Migrations** run in a Job per service (`infra/k8s/jobs/<app>-migrate.yaml`) from the
  service's `migrate` image, with the same command as on your machine,
  `pnpm migration:run <app>`, and the app's ConfigMap and database password.
  `pnpm k8s:deploy` (`scripts/k8s-deploy.mjs`) orders a deploy: apply the layers before the apps
  (`00-namespace` to `20-config`), delete and re-create each Job (a Job can't be updated) and
  wait for it, then apply the Deployments and wait for the rollouts. A failed Job (3
  attempts, 10 minutes at most) prints its logs and stops the deploy before any Deployment
  changes, so the running version keeps serving. Migrations must be backward compatible
  (expand, then contract): old pods run on the new schema until they're replaced. The Jobs
  are outside `manifests/`, so `kubectl apply -R -f infra/k8s/manifests/` never starts one
  without the wait; their pods are labelled `<app>-migrate`, not `<app>`, so the app's
  Service never routes to them. Logs: `kubectl -n payops logs job/webhook-api-migrate`
  (kept a day). The TypeORM CLI takes no lock, so don't run two deploys at once; a Job runs
  one pod at a time. The Helm chart will replace the script with pre-upgrade hooks.
- **Startup order.** Kubernetes has no `depends_on`. The apps exit if Postgres or RabbitMQ
  isn't reachable yet and the kubelet restarts them with back-off, so a few restarts on the
  first start are expected (`kubectl -n payops logs <pod> --previous` shows why).
- **Probes.** Liveness uses `/healthz` (process only, so a database outage doesn't restart every
  pod), readiness uses `/readyz` (Postgres and RabbitMQ checks; failing takes the pod out of
  its Service without restarting it), and a startup probe covers slow boots.
- **Security.** Every container runs as its image's non-root user with all capabilities
  dropped, no privilege escalation and no service-account token; the apps and Redis also
  have a read-only root filesystem. `enableServiceLinks: false` stops Kubernetes from injecting
  variables such as `REDIS_PORT=tcp://…`, which would clash with the app settings.
- **Updates.** A Deployment rolls out when its pod template changes. Images use
  `imagePullPolicy: Never` and the fixed tag `:local`, so a rebuilt image (loaded again with
  `minikube image load`) or an edited ConfigMap doesn't change the template. Trigger the
  rollout yourself with `rollout restart`, follow it with `rollout status`, and go back to
  the previous version with `rollout undo` (each followed by `deployment/webhook-api`). On
  a real cluster, CI sets a new image tag or digest per build, which changes the template
  by itself.
- **Switching from ReplicaSets or bare Pods:** delete them first. A Deployment adopts a
  ReplicaSet that matches its selector, and a ReplicaSet adopts matching bare pods; deleting
  them avoids mixing old and new pods:
  `kubectl -n payops delete rs webhook-api ledger-worker`. For the infrastructure (bare
  Pods before), `kubectl -n payops delete pod postgres redis rabbitmq` before applying: the
  Services select by label, so an old and a new Postgres would otherwise both receive
  connections. The StatefulSets get new, empty volumes (`data-*-0`); `pnpm k8s:deploy` runs
  the migrations again. The old `postgres-data` and `rabbitmq-data` PVCs stay until you delete them.
- **Reset:** `kubectl delete namespace payops` deletes everything, including the volumes.
  To start only the database over (re-running the init script), delete the StatefulSet and
  then its PVC: `kubectl -n payops delete statefulset postgres`,
  `kubectl -n payops delete pvc data-postgres-0`, then apply again.

### Autoscaling

`infra/k8s/manifests/40-autoscaling/` scales each app between 2 and 5 pods:

| App           | Scales up when either is exceeded                                            |
| ------------- | ---------------------------------------------------------------------------- |
| webhook-api   | average CPU 70% of the 100m request; average memory 80% of the 128Mi request |
| ledger-worker | the same                                                                     |

Both use a HorizontalPodAutoscaler, which needs metrics-server (step 3 above).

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
- **The Deployments set no `replicas`;** the autoscalers own the count. Applying a
  Deployment whose earlier version set `replicas` scales it to 1 for a moment, until its
  autoscaler restores the minimum of 2.
- **Ceiling.** Each pod opens its own Postgres pool (10 connections), so keep `maxReplicas`
  x pool size within Postgres's `max_connections`.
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

For operations staff, served on the ops host (`ops.payops.local`, see Kubernetes above), never
on the providers' host. **No authentication yet**: add it before exposing the ops host beyond a
local cluster.

| Endpoint                          | Does                                                                                     |
| --------------------------------- | ---------------------------------------------------------------------------------------- |
| `GET /webhook-events`             | `200 {"items":[...],"nextCursor":"..."}`, newest first, without `metadata`               |
| `GET /webhook-events/:id`         | `200` one event with `metadata`; `404` unknown id; `400` id not a UUID                   |
| `POST /webhook-events`            | Creates an event the provider never delivered: `201 {"id","published"}`; `409` if stored |
| `POST /webhook-events/:id/replay` | Publishes a stored event again: `202 {"messageId"}`; `404`; `422` if it moves no money   |

- **Filters** (optional, combined with AND): `provider`, `merchantId`, `transactionId`,
  `operation`, `status`, `source` (`provider` or `manual`), `receivedFrom` (inclusive) and
  `receivedTo` (exclusive), as ISO 8601 times. `limit` is 1 to 100 (default 20). Invalid
  values answer `400`.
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
pnpm compose:infra up -d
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

### Dead letters

RabbitMQ can't list a queue without taking messages off it, and a queue has no status or
search, so the worker moves every DLQ message into the `failed_messages` table (body as
text, JSON or not; headers; reason; last error; attempts) and acks it. The row's id is the
message's `x-dead-letter-id`, so a DLQ message delivered twice is stored once. If storing
fails (database down), the message is nacked, waits 30 s in the hold queue and comes back:
never lost, no tight loop.

### Operations endpoints

Served on the ops host (`ops.payops.local`) with **no authentication yet**, like webhook-api's.

| Endpoint                                     | Returns                                                                        |
| -------------------------------------------- | ------------------------------------------------------------------------------ |
| `GET /ledger/transactions`                   | Newest first, cursor-paginated (as `/webhook-events`)                          |
| `GET /ledger/transactions/:id`               | One transaction with its postings (debits first) and their account types       |
| `GET /ledger/merchants/:merchantId/balances` | Each account's balance: `SUM` of its postings, computed per request            |
| `GET /dead-letters`                          | Dead letters, newest first, cursor-paginated, without body and headers         |
| `GET /dead-letters/:id`                      | One dead letter with its body and headers                                      |
| `POST /dead-letters/:id/requeue`             | Sends it back to its queue: `202`; `409` already requeued; `422` body not JSON |

- **Transaction filters:** `merchantId`, `provider`, `eventId`, `providerTransactionId`,
  `operation`, `createdFrom` (inclusive), `createdTo` (exclusive); `limit` 1 to 100.
- **Balances** are signed minor units: `provider_clearing` is normally positive (the provider
  owes us), `merchant_payable` normally negative (we owe the merchant). An unknown merchant
  has no accounts (`200`, empty list). A balance that a JS number can't hold exactly answers
  `500` rather than a wrong amount.
- **Dead-letter filters:** `status` (`pending` or `requeued`) and `messageId`.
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
(`pnpm compose:infra up -d`). In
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
`pnpm -F @payops/webhook-api migration:run` still works too.

Each entity lives in the module that owns it (`src/modules/<name>/entities/*.entity.ts`, with
an `index.ts`). The module registers it with `TypeOrmModule.forFeature`, and the app's
connection loads every registered entity automatically; the CLI finds the same files by
path. `synchronize` is always off: the schema changes only through
migrations. In the Compose stack, run migrations from your machine before starting the apps.

Every service also exposes `/healthz`, `/readyz` and `/metrics` (Prometheus), provided by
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
apps/ops-console/       Ops console and Copilot UI           (planned)
services/ai-copilot/    AI Copilot and MCP server            (planned)
services/wallet/        Wallets and transfers                (planned)
evals/                  Golden datasets and eval runner      (planned)
infra/postgres/initdb/  PostgreSQL init scripts (database per service)
infra/k8s/              Kubernetes manifests for minikube: manifests/<NN-layer>/, jobs/ (migrations)
infra/helm/             Helm chart                           (planned)
docs/adr/               Architecture decision records
packages/common/        Shared NestJS code: env, logging, Swagger, health, metrics,
                        HTTP timeouts, Postgres (TypeORM), RabbitMQ, Redis
scripts/                Monorepo tooling, seed data, load tests
```

## Contributing workflow

- Feature branches open pull requests into `dev` and are squash-merged.
- Promotions go `dev` → `staging` → `pre-prod` → `main` with merge commits.
- All of these branches are protected and need one approval.

Architecture decisions live in [`docs/adr/`](docs/adr/). Project conventions for contributors
and AI assistants are in [`CLAUDE.md`](CLAUDE.md).
