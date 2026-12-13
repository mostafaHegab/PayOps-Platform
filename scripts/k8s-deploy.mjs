#!/usr/bin/env node
// Deploy one environment with Helm:
//
//   pnpm k8s:deploy --env local --context minikube --restart
//   pnpm k8s:deploy --env staging --context <gke-context> -- --set global.image.registry=... --set global.image.tag=<sha>
//
//   1. If infra/k8s/environments/<env>/payops-infra.yaml exists (local only, so far): install
//      or upgrade the payops-infra release (Postgres, RabbitMQ, Redis) and wait until it's ready.
//   2. Install or upgrade the payops release with infra/k8s/environments/<env>/payops.yaml.
//      Helm runs each service's migration Job first (a pre-upgrade hook) and waits for it;
//      then applies the rest and waits for the rollouts. On failure it rolls back to the
//      previous release (--rollback-on-failure) and this script prints the migration logs.
//
// --context is required (no default): this repo's kubeconfig may also point at real
// clusters, and a deploy must never land on one by accident.
// --restart restarts every service's pods. Needed where image tags never change (local: the
// fixed tag :local), so a rebuilt image would roll out nothing. A later deploy without
// --restart keeps the previous restart value, so it doesn't restart them again. On a real
// cluster CI sets a new image tag per build, which rolls out by itself.
// Arguments after `--` go to `helm upgrade` of the payops release (e.g. --set from CI).
//
// Build the images first (app and migrate targets, same tag; README "Kubernetes").
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const K8S_DIR = join(ROOT, 'infra', 'k8s');
const CHARTS_DIR = join(K8S_DIR, 'charts');
const ENVIRONMENTS_DIR = join(K8S_DIR, 'environments');
const INITDB_SCRIPT = join(ROOT, 'infra', 'postgres', 'initdb', '01-service-databases.sh');
const APP_RELEASE = 'payops';
const INFRA_RELEASE = 'payops-infra';
/**
 * Per Kubernetes operation, including each migration Job: longer than the Jobs'
 * activeDeadlineSeconds (600), so the Job, not Helm, gives up first.
 */
const HELM_TIMEOUT = '11m';

const { env, context, namespace, restart, extraArgs } = parseArgs(process.argv.slice(2));
const envDir = join(ENVIRONMENTS_DIR, env);
const appValues = join(envDir, 'payops.yaml');
const infraValues = join(envDir, 'payops-infra.yaml');
if (!existsSync(appValues)) {
  const known = readdirSync(ENVIRONMENTS_DIR, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name);
  fail(`no environment "${env}" (${relative(ROOT, appValues)}); known: ${known.join(', ')}`);
}

if (existsSync(infraValues)) {
  step(`${INFRA_RELEASE} (${env})`);
  helm([
    'upgrade',
    '--install',
    INFRA_RELEASE,
    join(CHARTS_DIR, 'payops-infra'),
    '--namespace',
    namespace,
    '--create-namespace',
    '-f',
    infraValues,
    // One copy of the init script for Compose and Kubernetes; a chart can't read files
    // outside its folder, so it's passed in as a value.
    // Forward slashes: --set values treat a backslash as an escape, so a Windows path
    // (D:\Projects\...) would lose its separators. Windows accepts either.
    '--set-file',
    `postgres.initdbScript=${INITDB_SCRIPT.replaceAll('\\', '/')}`,
    '--wait',
    '--timeout',
    '5m',
  ]);
}

step(`${APP_RELEASE} (${env}): migrations, then the apps`);
const restartedAt = restart ? new Date().toISOString() : previousRestartedAt();
const appResult = helm(
  [
    'upgrade',
    '--install',
    APP_RELEASE,
    join(CHARTS_DIR, 'payops'),
    '--namespace',
    namespace,
    '--create-namespace',
    '-f',
    appValues,
    ...(restartedAt ? ['--set-string', `global.restartedAt=${restartedAt}`] : []),
    // Waits for the Deployments' rollouts (and the hook Jobs, which Helm always waits for).
    '--wait',
    '--timeout',
    HELM_TIMEOUT,
    // A failed upgrade (migration or rollout) returns to the previous release's manifests.
    // It doesn't undo migrations that succeeded: they must stay backward compatible.
    '--rollback-on-failure',
    ...extraArgs,
  ],
  { allowFailure: true },
);
if (appResult !== 0) {
  // Every migration pod's logs, so a failed hook shows each attempt's error.
  kubectl(
    [
      'logs',
      '-l',
      'app.kubernetes.io/component=migrations',
      '--prefix',
      '--tail=200',
      '--ignore-errors',
    ],
    { allowFailure: true },
  );
  console.error(
    `\nThe ${APP_RELEASE} upgrade failed (logs of the migration pods above, if any).` +
      `\nDetails: helm --kube-context ${context} -n ${namespace} history ${APP_RELEASE}` +
      `\n         kubectl --context ${context} -n ${namespace} get events --sort-by=.lastTimestamp`,
  );
  process.exit(appResult);
}
step('Deployed');

/**
 * Parses the command line.
 * @returns The environment, kube context, namespace, flags and arguments after `--`.
 * Exits with usage on a missing or malformed option.
 */
function parseArgs(argv) {
  const separator = argv.indexOf('--');
  const own = separator >= 0 ? argv.slice(0, separator) : argv;
  const valueOf = (flag) => {
    const index = own.indexOf(flag);
    const value = index >= 0 ? own[index + 1] : undefined;
    return value && !value.startsWith('-') ? value : undefined;
  };
  const parsed = {
    env: valueOf('--env'),
    context: valueOf('--context'),
    namespace: valueOf('--namespace') ?? 'payops',
    restart: own.includes('--restart'),
    extraArgs: separator >= 0 ? argv.slice(separator + 1) : [],
  };
  if (!parsed.env || !parsed.context) {
    console.error(
      'usage: pnpm k8s:deploy --env <environment> --context <kube-context> ' +
        '[--namespace payops] [--restart] [-- <helm upgrade args>]',
    );
    process.exit(2);
  }
  return parsed;
}

/**
 * The restart timestamp of the deployed payops release, so a deploy without --restart keeps
 * it: dropping the annotation would change the pod template and restart the pods anyway.
 * @returns The previous global.restartedAt, or undefined (no release yet, or never restarted).
 */
function previousRestartedAt() {
  const out = run(
    'helm',
    ['--kube-context', context, '-n', namespace, 'get', 'values', APP_RELEASE, '-o', 'json'],
    { capture: true, allowFailure: true },
  );
  try {
    return JSON.parse(out.stdout)?.global?.restartedAt || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Runs helm against the chosen context. Exits the process if it fails (unless allowFailure).
 * @returns helm's exit status.
 */
function helm(helmArgs, options) {
  return run('helm', ['--kube-context', context, ...helmArgs], options).status;
}

/**
 * Runs kubectl against the chosen context and namespace. Exits the process if it fails
 * (unless allowFailure).
 * @returns kubectl's exit status.
 */
function kubectl(kubectlArgs, options) {
  return run('kubectl', ['--context', context, '-n', namespace, ...kubectlArgs], options).status;
}

/**
 * Runs a command, printing it first unless its output is captured.
 * @returns { status, stdout } (stdout only when `capture` is set).
 * Exits the process if the command can't start, or fails without allowFailure.
 */
function run(command, args, { capture = false, allowFailure = false } = {}) {
  if (!capture) console.log(`$ ${command} ${args.join(' ')}`);
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
  });
  if (result.error) {
    fail(`${command} could not be started: ${result.error.message}`);
  }
  if (result.status !== 0 && !allowFailure) {
    process.exit(result.status ?? 1);
  }
  return { status: result.status ?? 1, stdout: capture ? result.stdout : '' };
}

/** Prints an error and exits. */
function fail(message) {
  console.error(message);
  process.exit(1);
}

/** Prints a section heading. */
function step(title) {
  console.log(`\n=== ${title}`);
}
