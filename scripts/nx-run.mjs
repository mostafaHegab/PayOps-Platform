#!/usr/bin/env node
// Run an Nx target for all projects, or only the ones named as plain arguments:
//
//   pnpm test                          -> every project
//   pnpm test webhook-api              -> just @payops/webhook-api (scope is optional)
//   pnpm lint webhook-api ledger-worker --skip-nx-cache   (flags pass through to Nx)
//
// Unlike `nx run-many -p <typo>` (which runs nothing and exits 0), an unknown name fails.
import { spawn, execFileSync } from 'node:child_process';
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

const names = rest.filter((arg) => !arg.startsWith('-'));
const flags = rest.filter((arg) => arg.startsWith('-'));
const nxArgs = ['run-many', '-t', target, ...flags];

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
  nxArgs.push('-p', resolved.join(','));
}

const child = spawn(process.execPath, [nxBin, ...nxArgs], { stdio: 'inherit' });
// Ctrl+C reaches Nx directly (same console); just mirror its exit status.
child.on('exit', (code, signal) => process.exit(signal ? 1 : (code ?? 1)));
