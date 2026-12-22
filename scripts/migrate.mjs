#!/usr/bin/env node
// Run a TypeORM migration command for one app, from the repo root:
//
//   pnpm migration:run webhook-api               apply pending migrations
//   pnpm migration:show webhook-api              list them ([X] applied, [ ] pending)
//   pnpm migration:revert webhook-api            undo the last applied one
//   pnpm migration:generate webhook-api AddFoo   diff entities vs database -> migrations/AddFoo
//
// The app name is required (the @payops/ scope is optional): migrations change a database,
// so they never run for "everything" by accident. It runs the app's own `migration:<command>`
// script with pnpm, which reads that app's .env, so the database must be reachable
// (`pnpm compose:infra`). Unknown apps, or apps without migrations, fail with a list.
//
// Python apps (a folder with an alembic.ini, e.g. services/ai-copilot) run Alembic with uv
// instead, from their folder (so it reads their .env): run = upgrade head, revert = downgrade
// -1, show = history, generate <Name> = revision --autogenerate -m <Name>.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const SCOPE = '@payops/';
const COMMANDS = ['run', 'revert', 'show', 'generate'];
// Same folders as pnpm-workspace.yaml that can hold apps with a database.
const APP_DIRS = ['services', 'apps'];
const root = join(import.meta.dirname, '..');

const [command, appArg, ...rest] = process.argv.slice(2);
if (!COMMANDS.includes(command) || !appArg) {
  console.error('usage: pnpm migration:<run|revert|show|generate> <app> [args]');
  console.error('       pnpm migration:generate <app> <Name>');
  process.exit(2);
}

const appName = appArg.replace(SCOPE, '');
const pythonApp = APP_DIRS.map((dir) => join(root, dir, appName)).find((path) =>
  existsSync(join(path, 'alembic.ini')),
);
if (pythonApp) {
  const ALEMBIC = {
    run: ['upgrade', 'head'],
    revert: ['downgrade', '-1'],
    show: ['history', '--indicate-current'],
    generate: ['revision', '--autogenerate', '-m'],
  };
  if (command === 'generate' && (!rest[0] || rest[0].startsWith('-'))) {
    console.error('usage: pnpm migration:generate <app> <Name>   (e.g. AddMessageTokens)');
    process.exit(2);
  }
  const child = spawn('uv', ['run', 'alembic', ...ALEMBIC[command], ...rest], {
    cwd: pythonApp,
    stdio: 'inherit',
    shell: process.platform === 'win32', // uv.exe is found through PATH by the shell there
  });
  child.on('exit', (code, signal) => process.exit(signal ? 1 : (code ?? 1)));
} else {
  runNodeApp();
}

/** A NestJS app: its own `migration:<command>` script (TypeORM), through pnpm. */
function runNodeApp() {
  /** Apps (package name -> scripts) that define migration:<command>. */
  const apps = new Map();
  for (const dir of APP_DIRS) {
    const base = join(root, dir);
    if (!existsSync(base)) continue;
    for (const entry of readdirSync(base, { withFileTypes: true })) {
      const manifest = join(base, entry.name, 'package.json');
      if (!entry.isDirectory() || !existsSync(manifest)) continue;
      const pkg = JSON.parse(readFileSync(manifest, 'utf8'));
      if (pkg.scripts?.[`migration:${command}`]) apps.set(pkg.name, pkg.scripts);
    }
  }

  const pkgName = appArg.startsWith(SCOPE) ? appArg : SCOPE + appArg;
  if (!apps.has(pkgName)) {
    console.error(`No app named "${appArg}" has a migration:${command} script.`);
    console.error(
      `Apps with migrations: ${[...apps.keys()].map((n) => n.replace(SCOPE, '')).join(', ') || '(none)'}`,
    );
    process.exit(1);
  }

  let args = rest;
  if (command === 'generate') {
    const [name, ...flags] = rest;
    if (!name || name.startsWith('-')) {
      console.error('usage: pnpm migration:generate <app> <Name>   (e.g. AddLedgerPostings)');
      process.exit(2);
    }
    // TypeORM wants a path; a bare name goes in the app's migrations/ folder.
    args = [name.includes('/') ? name : `migrations/${name}`, ...flags];
  }

  const child = spawnPnpm(['--filter', pkgName, 'run', `migration:${command}`, ...args]);
  child.on('exit', (code, signal) => process.exit(signal ? 1 : (code ?? 1)));
}

/**
 * Start pnpm without a shell where possible (same approach as nx-run.mjs): npm_execpath is
 * the pnpm that launched this script, a native binary or a JS entry.
 */
function spawnPnpm(pnpmArgs) {
  const pnpm = process.env.npm_execpath;
  if (!pnpm) {
    return spawn('pnpm', pnpmArgs, { stdio: 'inherit', shell: process.platform === 'win32' });
  }
  if (/\.[cm]?js$/.test(pnpm)) {
    return spawn(process.execPath, [pnpm, ...pnpmArgs], { stdio: 'inherit' });
  }
  return spawn(pnpm, pnpmArgs, { stdio: 'inherit' });
}
