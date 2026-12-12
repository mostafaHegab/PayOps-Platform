#!/usr/bin/env node
// Deploy infra/k8s/manifests/ to a cluster, with each service's database migrations run
// (and finished) before its new version rolls out:
//
//   pnpm k8s:deploy --context minikube --restart
//
//   1. Apply the layers before the apps (00-namespace, 10-infra, 20-config), and wait for
//      Postgres.
//   2. For each infra/k8s/jobs/<app>-migrate.yaml: delete the previous Job, create it again,
//      wait until it succeeds. If one fails: print its logs and stop; the Deployments are
//      not touched, so the running version keeps serving.
//   3. Apply every layer (30-apps, 40-autoscaling, 50-ingress; the earlier ones are
//      unchanged) and wait for the rollouts.
//
// --context is required (no default): this repo's kubeconfig may also point at real
// clusters, and a deploy must never land on one by accident.
// --restart restarts the Deployments. Needed on minikube, where images keep the tag :local,
// so applying an unchanged Deployment rolls out nothing. On a real cluster CI sets a new
// image tag per build, which rolls out by itself.
//
// Build the images first (app and migrate targets, same tag; README "Kubernetes").
// Later the Helm chart replaces this script with pre-upgrade hooks.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const NAMESPACE = 'payops';
const K8S_DIR = join(import.meta.dirname, '..', 'infra', 'k8s');
const MANIFESTS_DIR = join(K8S_DIR, 'manifests');
const JOBS_DIR = join(K8S_DIR, 'jobs');
/** The first layer that must wait for migrations; every layer sorted before it goes first. */
const APPS_LAYER = '30-apps';
/** Longer than the Jobs' activeDeadlineSeconds (600), so the Job, not this script, gives up. */
const JOB_TIMEOUT_MS = 11 * 60_000;
const POLL_INTERVAL_MS = 2_000;

const args = process.argv.slice(2);
const contextIndex = args.indexOf('--context');
const context = contextIndex >= 0 ? args[contextIndex + 1] : undefined;
const restart = args.includes('--restart');
if (!context || context.startsWith('-')) {
  console.error('usage: pnpm k8s:deploy --context <kube-context> [--restart]');
  process.exit(2);
}

const layers = readdirSync(MANIFESTS_DIR, { withFileTypes: true })
  .filter((e) => e.isDirectory())
  .map((e) => e.name)
  .sort();
if (!layers.includes(APPS_LAYER)) {
  console.error(`${MANIFESTS_DIR} has no ${APPS_LAYER} folder`);
  process.exit(1);
}
// Everything that must exist before migrations run: namespace, infrastructure, settings.
const beforeMigrations = layers.filter((layer) => layer < APPS_LAYER);
const apps = readdirSync(JOBS_DIR)
  .filter((f) => f.endsWith('-migrate.yaml'))
  .sort()
  .map((f) => f.replace(/-migrate\.yaml$/, ''));

step(`Before the apps: ${beforeMigrations.join(', ')}`);
kubectl([
  'apply',
  '-R',
  ...beforeMigrations.flatMap((layer) => ['-f', join(MANIFESTS_DIR, layer)]),
]);
kubectl(['-n', NAMESPACE, 'rollout', 'status', 'statefulset/postgres', '--timeout=180s']);

for (const app of apps) {
  step(`Migrations: ${app}`);
  await runMigrationJob(app);
}

step('All layers');
// -R walks the layer folders in name order, like the steps above.
kubectl(['apply', '-R', '-f', MANIFESTS_DIR]);
const deployments = apps.map((app) => `deployment/${app}`);
if (restart) {
  kubectl(['-n', NAMESPACE, 'rollout', 'restart', ...deployments]);
}
for (const deployment of deployments) {
  kubectl(['-n', NAMESPACE, 'rollout', 'status', deployment, '--timeout=300s']);
}
step('Deployed');

/**
 * Re-creates `<app>-migrate` and waits for it to finish. A Job's pod template is immutable,
 * so it is deleted and created rather than applied over the previous one.
 * Exits the process when the Job fails or doesn't finish in time.
 */
async function runMigrationJob(app) {
  const job = `${app}-migrate`;
  kubectl(['-n', NAMESPACE, 'delete', 'job', job, '--ignore-not-found', '--wait=true']);
  kubectl(['apply', '-f', join(JOBS_DIR, `${job}.yaml`)]);

  const deadline = Date.now() + JOB_TIMEOUT_MS;
  let state;
  while (Date.now() < deadline) {
    // Conditions that are currently true, e.g. "SuccessCriteriaMet Complete" or
    // "FailureTarget Failed"; empty while the Job is still running.
    const types = kubectl(
      [
        '-n',
        NAMESPACE,
        'get',
        'job',
        job,
        '-o',
        'jsonpath={.status.conditions[?(@.status=="True")].type}',
      ],
      { capture: true },
    ).split(/\s+/);
    if (types.includes('Complete')) {
      state = 'complete';
      break;
    }
    if (types.includes('Failed')) {
      state = 'failed';
      break;
    }
    await sleep(POLL_INTERVAL_MS);
  }

  // Every attempt's pod, so a failure shows each retry's error.
  kubectl(
    [
      '-n',
      NAMESPACE,
      'logs',
      '-l',
      `batch.kubernetes.io/job-name=${job}`,
      '--prefix',
      '--tail=200',
    ],
    { allowFailure: true },
  );
  if (state !== 'complete') {
    console.error(
      `\n${job} ${state ?? 'did not finish in time'}; stopping before any Deployment changes.` +
        `\nDetails: kubectl --context ${context} -n ${NAMESPACE} describe job ${job}`,
    );
    process.exit(1);
  }
}

/**
 * Runs kubectl against the chosen context. Prints the command first; exits the process if
 * it fails (unless allowFailure).
 * @returns stdout when `capture` is set, otherwise ''.
 */
function kubectl(kubectlArgs, { capture = false, allowFailure = false } = {}) {
  const fullArgs = ['--context', context, ...kubectlArgs];
  if (!capture) console.log(`$ kubectl ${fullArgs.join(' ')}`);
  const result = spawnSync('kubectl', fullArgs, {
    encoding: 'utf8',
    stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
  });
  if (result.error) {
    console.error(`kubectl could not be started: ${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0 && !allowFailure) {
    process.exit(result.status ?? 1);
  }
  return capture ? result.stdout.trim() : '';
}

/** Prints a section heading. */
function step(title) {
  console.log(`\n=== ${title}`);
}
