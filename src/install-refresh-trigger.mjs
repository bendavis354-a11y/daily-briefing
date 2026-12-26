/**
 * Put the "refresh when the Mac uploads" workflow on the deploy branch.
 *
 * Its own commit and push, apart from the daily deploy: pushing a workflow file
 * needs a permission that publishing the page does not, and a refusal here must
 * never cost Ben his briefing. Does nothing when the installed copy is current.
 *
 * Usage: node src/install-refresh-trigger.mjs (deploy-briefing.mjs also calls it)
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { STATE_BRANCH } from './state-store.mjs';

const SOURCE = new URL('../deploy/refresh-on-upload.yml', import.meta.url);
const TARGET = '.github/workflows/refresh-on-upload.yml';
const WT = '/tmp/briefing-trigger-wt';
const git = args => execFileSync('git', args, { stdio: 'pipe' }).toString();

export function installRefreshTrigger() {
  const wanted = fs.readFileSync(SOURCE, 'utf8');
  git(['fetch', 'origin', STATE_BRANCH]);
  let installed = '';
  try { installed = git(['show', `FETCH_HEAD:${TARGET}`]); } catch {}
  if (installed === wanted) return 'current';

  try { git(['worktree', 'remove', '--force', WT]); } catch {}
  try {
    git(['worktree', 'add', '--detach', WT, 'FETCH_HEAD']);
    fs.mkdirSync(path.dirname(`${WT}/${TARGET}`), { recursive: true });
    fs.writeFileSync(`${WT}/${TARGET}`, wanted);
    git(['-C', WT, 'add', TARGET]);
    git(['-C', WT, 'commit', '-m', 'Refresh facts when the Mac uploads texts']);
    git(['-C', WT, 'push', 'origin', `HEAD:refs/heads/${STATE_BRANCH}`]);
    return 'installed';
  } finally {
    try { git(['worktree', 'remove', '--force', WT]); } catch {}
  }
}

/** For callers that must not fail: reports a problem and carries on. */
export function tryInstallRefreshTrigger() {
  try {
    if (installRefreshTrigger() === 'installed') console.log('Refresh trigger installed: uploads from the Mac now refresh the facts.');
  } catch (err) {
    const why = (err.stderr?.toString() || err.message).trim().split('\n').slice(-1)[0];
    console.warn(`Refresh trigger not installed (${why}). The briefing itself is unaffected.`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) console.log(`Refresh trigger: ${installRefreshTrigger()}`);
