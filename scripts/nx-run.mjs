#!/usr/bin/env node
// Run an Nx target for all projects, or only the ones named as plain arguments:
//
//   pnpm test                          -> every project
//   pnpm test webhook-api              -> just @payops/webhook-api (scope is optional)
//   pnpm lint webhook-api ledger-worker --skip-nx-cache   (flags pass through to Nx)
//
// Unlike `nx run-many -p <typo>` (which runs nothing and exits 0), an unknown name fails.
//
// Long-running targets (start, start:dev) bypass Nx and run through `pnpm --filter`:
// Nx runs tasks in its own pseudo-terminal, so Ctrl+C never reaches them, and on Windows
// killing Nx's direct child leaves `nest start --watch` and the app orphaned on the port.
// Under pnpm every process shares this console and receives Ctrl+C itself.
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const SCOPE = '@payops/';
const require = createRequire(import.meta.url);
// Run Nx's JS entry with the current Node instead of a shell shim: no shell quoting, same
// behaviour on Windows and Linux.
const nxBin = require.resolve('nx/bin/nx.js');

const [target, ...rest] = process.argv.slice(2);
if (!target) {
  console.error('usage: nx-run.mjs <target> [project ...] [nx flags]');
  process.exit(2);
}

const LONG_RUNNING = new Set(['start', 'start:dev']);

const names = rest.filter((arg) => !arg.startsWith('-'));
const flags = rest.filter((arg) => arg.startsWith('-'));
const nxArgs = ['run-many', '-t', target, ...flags];
let projects = [];

if (names.length > 0) {
  const known = JSON.parse(
    execFileSync(process.execPath, [nxBin, 'show', 'projects', '--json'], { encoding: 'utf8' }),
  );
  const resolved = names.map((name) =>
    known.includes(name) ? name : known.includes(SCOPE + name) ? SCOPE + name : undefined,
  );
  const unknown = names.filter((_, i) => resolved[i] === undefined);
  if (unknown.length > 0) {
    console.error(`Unknown project(s): ${unknown.join(', ')}`);
    console.error(`Known projects: ${known.map((p) => p.replace(SCOPE, '')).join(', ')}`);
    process.exit(1);
  }
  projects = resolved;
  nxArgs.push('-p', resolved.join(','));
}

if (LONG_RUNNING.has(target)) {
  runLongRunning();
} else {
  const child = spawn(process.execPath, [nxBin, ...nxArgs], { stdio: 'inherit' });
  // Ctrl+C reaches Nx directly (same console); just mirror its exit status.
  child.on('exit', (code, signal) => process.exit(signal ? 1 : (code ?? 1)));
}

function runLongRunning() {
  if (target === 'start:dev') {
    // Services load shared packages (packages/*, tagged "lib") from their dist/, and nest's
    // watcher doesn't build them. Build them once up front (cached by Nx). Changes to a
    // package while start:dev runs need a restart.
    const build = ['run-many', '-t', 'build', '--projects', 'tag:lib'];
    const { status } = spawnSync(process.execPath, [nxBin, ...build], { stdio: 'inherit' });
    if (status !== 0) process.exit(status ?? 1);
  }
  if (target === 'start') {
    // `start` serves dist/, so build first. Nx still caches this step.
    const build = [
      'run-many',
      '-t',
      'build',
      ...(projects.length ? ['-p', projects.join(',')] : []),
    ];
    const { status } = spawnSync(process.execPath, [nxBin, ...build], { stdio: 'inherit' });
    if (status !== 0) process.exit(status ?? 1);
  }

  const filters = projects.length ? projects.flatMap((p) => ['--filter', p]) : ['--recursive'];
  // --recursive excludes the workspace root, so this can't call itself.
  // Prefix each line with the project name only when several services share the output.
  const prefix = projects.length === 1 ? ['--reporter-hide-prefix'] : [];
  const args = [...filters, '--parallel', '--stream', ...prefix, 'run', target, ...flags];
  const child = spawnPnpm(args);

  // Ctrl+C hits every process in the console. Stay alive until the services finish their
  // graceful shutdown (enableShutdownHooks) instead of exiting first and dropping their output.
  process.on('SIGINT', () => {});
  child.on('exit', (code, signal) => process.exit(signal ? 0 : (code ?? 0)));
}

/**
 * Start pnpm without a shell where possible. npm_execpath is the pnpm that launched this
 * script: a native binary (pnpm.exe) or a JS entry. Skipping the shell also skips the
 * Windows .cmd shim and its "Terminate batch job (Y/N)?" prompt on Ctrl+C.
 */
function spawnPnpm(args) {
  const pnpm = process.env.npm_execpath;
  if (!pnpm) return spawn('pnpm', args, { stdio: 'inherit', shell: process.platform === 'win32' });
  if (/\.[cm]?js$/.test(pnpm))
    return spawn(process.execPath, [pnpm, ...args], { stdio: 'inherit' });
  return spawn(pnpm, args, { stdio: 'inherit' });
}
