/**
 * Deploy the briefing and persist memory in one deterministic step.
 *
 * Commits index.html + .nojekyll + state.enc (and new.html, the new layout, when
 * it was built) to the claude/briefing branch via
 * a temporary worktree, without disturbing the main checkout. Replaces the
 * hand-driven git choreography in the routine prompt.
 *
 * The branch has a second writer: the Mac exporter pushes imessages.enc to it
 * every couple of hours. Each attempt therefore re-fetches and rebuilds the
 * worktree from the current remote tip, so their commits are carried forward
 * rather than clobbered, and a push that loses the race is simply retried.
 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { STATE_BRANCH, STATE_FILE, decryptState } from './state-store.mjs';
import { tryInstallRefreshTrigger } from './install-refresh-trigger.mjs';

const WT = '/tmp/briefing-deploy-wt';
const git = (args, opts = {}) => execFileSync('git', args, { stdio: 'pipe', ...opts }).toString();

// The built page lives in dist/ (gitignored); it is published as index.html.
const PAGE = process.env.ENCRYPTED_BRIEFING_HTML || 'dist/index.html';

for (const f of [PAGE, STATE_FILE]) {
  if (!fs.existsSync(f)) {
    console.error(`Missing ${f} — run the build and state-update steps first.`);
    process.exit(1);
  }
}

// Refuse to publish anything that is not a real page and a readable memory. On
// Dec 26 placeholder files from a rehearsal replaced both. The page can be
// rebuilt, but the memory is the only copy the next brief can start from.
try {
  const state = decryptState(fs.readFileSync(STATE_FILE), undefined, STATE_FILE);
  if (!Object.keys(state.conversations || {}).length) throw new Error('it holds no conversations');
} catch (err) {
  console.error(`Refusing to publish: ${STATE_FILE} is not usable memory (${err.message}).`);
  process.exit(1);
}
if (fs.statSync(PAGE).size < 20000 || !/<html/i.test(fs.readFileSync(PAGE, 'utf8'))) {
  console.error(`Refusing to publish: ${PAGE} does not look like the built briefing.`);
  process.exit(1);
}

// The new layout runs beside the current page at new.html. It is a second copy,
// so a problem with it is reported and never holds back the page above.
const NEW_PAGE = 'dist/new.html';
const hasNew = fs.existsSync(NEW_PAGE) && fs.statSync(NEW_PAGE).size > 20000;
if (!hasNew) console.warn('WARN no new-layout page was built, so new.html stays as it was.');

const ATTEMPTS = 3;

function attemptDeploy() {
  try { git(['worktree', 'remove', '--force', WT]); } catch {}
  try { git(['fetch', 'origin', STATE_BRANCH]); } catch (err) { console.warn(`fetch: ${err.message}`); }

  let hasRemote = true;
  try { git(['rev-parse', '--verify', `origin/${STATE_BRANCH}`]); } catch { hasRemote = false; }

  if (hasRemote) {
    git(['worktree', 'add', '--detach', WT, `origin/${STATE_BRANCH}`]);
  } else {
    git(['worktree', 'add', '--detach', WT]);
    git(['-C', WT, 'rm', '-rf', '--quiet', '.']);
  }

  // Only these paths are touched; everything else on the branch —
  // imessages.enc included — rides along from the tip we just checked out.
  fs.copyFileSync(PAGE, `${WT}/index.html`);
  fs.copyFileSync(STATE_FILE, `${WT}/${STATE_FILE}`);
  if (hasNew) fs.copyFileSync(NEW_PAGE, `${WT}/new.html`);
  fs.writeFileSync(`${WT}/.nojekyll`, '');

  git(['-C', WT, 'add', 'index.html', '.nojekyll', STATE_FILE, ...(hasNew ? ['new.html'] : [])]);
  try {
    git(['-C', WT, 'diff', '--cached', '--quiet']);
    console.log('Nothing changed — no deploy needed.');
    return true;
  } catch {}

  const date = new Date().toISOString().slice(0, 10);
  git(['-C', WT, 'commit', '-m', `Daily briefing ${date}`]);
  git(['-C', WT, 'push', 'origin', `HEAD:refs/heads/${STATE_BRANCH}`]);
  console.log(`Deployed briefing + state to ${STATE_BRANCH}.`);
  return true;
}

let deployed = false;
for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
  try {
    deployed = attemptDeploy();
    break;
  } catch (err) {
    const detail = (err.stderr?.toString() || err.message || '').trim();
    if (attempt === ATTEMPTS) {
      console.error(`Deploy failed after ${ATTEMPTS} attempts: ${detail}`);
      try { git(['worktree', 'remove', '--force', WT]); } catch {}
      process.exit(1);
    }
    console.warn(`Deploy attempt ${attempt} failed (${detail.split('\n')[0]}) — refetching and retrying.`);
  }
}

try { git(['worktree', 'remove', '--force', WT]); } catch {}
if (!deployed) process.exit(1);
tryInstallRefreshTrigger(); // last, so nothing it does can affect the publish
