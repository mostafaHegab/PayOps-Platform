#!/usr/bin/env node
// Git pre-push hook (called from .husky/pre-push): lint, typecheck and test only the Nx projects
// affected by the commits being pushed.
//
// Git sends one line per ref on stdin: "<local ref> <local sha> <remote ref> <remote sha>".
// The range to check is remote sha..local sha, i.e. exactly what the remote doesn't have yet.
// For a new branch the remote sha is all zeros, so we fall back to where it forked from
// the default branch (dev). If even that is unknown, everything is checked.
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { ESLint } from 'eslint';

const ZERO_SHA = /^0+$/;
// The same checks as CI (.github/workflows/ci.yml), so a push rarely fails there.
const TARGETS = ['lint', 'typecheck', 'test'];
const nxBin = createRequire(import.meta.url).resolve('nx/bin/nx.js');

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const gitOk = (...args) => spawnSync('git', args, { stdio: 'ignore' }).status === 0;

/** Pick the base commit for one pushed ref, or null if everything must be checked. */
function baseFor(localSha, remoteSha) {
  // Existing remote branch whose tip we have locally: check only the new commits.
  if (!ZERO_SHA.test(remoteSha) && gitOk('cat-file', '-e', `${remoteSha}^{commit}`)) {
    return remoteSha;
  }
  // New branch (or remote tip we never fetched): diff against the fork point from the
  // integration branch. origin/HEAD tracks the repo's default branch (dev) when it's set.
  for (const ref of ['origin/HEAD', 'origin/dev']) {
    if (gitOk('rev-parse', '--verify', '--quiet', ref)) {
      return git('merge-base', localSha, ref);
    }
  }
  return null;
}

function run(args) {
  console.log(`\n> nx ${args.join(' ')}`);
  const { status } = spawnSync(process.execPath, [nxBin, ...args], { stdio: 'inherit' });
  if (status !== 0) {
    console.error('\npre-push: checks failed, push aborted. (Bypass once: git push --no-verify)');
    process.exit(status ?? 1);
  }
}

async function lintRootFiles() {
  // Workspace-root tooling is not an Nx project, so `affected` never covers it. It's tiny: always lint.
  console.log('\n> eslint scripts eslint.config.mjs');
  const eslint = new ESLint();
  const results = await eslint.lintFiles(['scripts', 'eslint.config.mjs']);
  const output = (await eslint.loadFormatter('stylish')).format(results);
  if (output) console.log(output);
  if (results.some((r) => r.errorCount > 0)) {
    console.error('\npre-push: root lint failed, push aborted.');
    process.exit(1);
  }
}

const refs = readFileSync(0, 'utf8')
  .split('\n')
  .map((line) => line.trim().split(/\s+/))
  .filter((parts) => parts.length === 4)
  .map(([localRef, localSha, , remoteSha]) => ({ localRef, localSha, remoteSha }))
  // Deleting a remote branch pushes nothing; tags carry no new code to check.
  .filter(
    ({ localSha, localRef }) => !ZERO_SHA.test(localSha) && !localRef.startsWith('refs/tags/'),
  );

if (refs.length === 0) process.exit(0);

await lintRootFiles();

for (const { localRef, localSha, remoteSha } of refs) {
  const base = baseFor(localSha, remoteSha);
  console.log(
    `\npre-push: ${localRef} ${base ? `${base.slice(0, 8)}..${localSha.slice(0, 8)}` : '(no base: checking all projects)'}`,
  );
  if (base === localSha) continue; // nothing new on this ref
  run(
    base
      ? [
          'affected',
          '-t',
          ...TARGETS,
          `--base=${base}`,
          `--head=${localSha}`,
          '--output-style=static',
        ]
      : ['run-many', '-t', ...TARGETS, '--output-style=static'],
  );
}
