/**
 * Save the memory for the next run: commits state.enc to the claude/briefing branch
 * of this private repository. The page itself is published separately, by the agent.
 *
 * A version of the briefing that arrived as an update is kept there too, once a run with it
 * has got this far. update.mjs starts the next run from it.
 *
 * Beside it goes health.json, which says how the run went (health.mjs), and nothing is saved
 * if the repository has become public: it also holds the key.
 *
 * Works in a temporary checkout, so the files in use are not disturbed.
 */
import './trouble.mjs';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { PROGRAM } from '../update.mjs';
import { HEALTH_FILE, healthNow, isPublic, repository } from './health.mjs';
import { reads } from './person.mjs';
import { STATE_BRANCH, STATE_FILE, decryptState } from './state-store.mjs';

const WT = '/tmp/briefing-memory-wt';
const git = args => execFileSync('git', args, { stdio: 'pipe' }).toString();
const quietly = args => { try { git(args); return true; } catch { return false; } };

// The memory is the only copy the next briefing can start from, so check it first.
try {
  const state = decryptState(fs.readFileSync(STATE_FILE), undefined, STATE_FILE);
  if (reads('mail') ? !Object.keys(state.conversations || {}).length : !state.recentRuns?.length) throw new Error(`it holds no ${reads('mail') ? 'conversations' : 'runs'}`);
} catch (err) {
  console.error(`Refusing to save ${STATE_FILE}: ${err.message}. Run src/run-state-update.mjs first.`);
  process.exit(1);
}
if (isPublic()) {
  console.error(`Refusing to save: ${repository} is public, so anyone could read the memory. Make it private first: see "The repository is public" in prompts/help.md.`);
  process.exit(1);
}
const health = healthNow();

function save() {
  quietly(['worktree', 'remove', '--force', WT]);
  quietly(['fetch', 'origin', `+refs/heads/${STATE_BRANCH}:refs/remotes/origin/${STATE_BRANCH}`]);
  if (quietly(['rev-parse', '--verify', `origin/${STATE_BRANCH}`])) {
    git(['worktree', 'add', '--detach', WT, `origin/${STATE_BRANCH}`]);
  } else {
    git(['worktree', 'add', '--detach', WT]);
    git(['-C', WT, 'rm', '-rf', '--quiet', '.']);
  }
  fs.copyFileSync(STATE_FILE, `${WT}/${STATE_FILE}`);
  const versionIn = read => { try { return JSON.parse(read()).version; } catch { return -1; } };
  const mine = versionIn(() => fs.readFileSync('kit.json', 'utf8'));
  if (mine > Math.max(versionIn(() => git(['show', 'HEAD:kit.json'])), versionIn(() => fs.readFileSync(`${WT}/program/kit.json`, 'utf8')))) {
    fs.rmSync(`${WT}/program`, { recursive: true, force: true });
    for (const f of PROGRAM) fs.cpSync(f, `${WT}/program/${f}`, { recursive: true });
  }
  if (fs.existsSync('refused.json')) fs.copyFileSync('refused.json', `${WT}/refused.json`);
  fs.writeFileSync(`${WT}/${HEALTH_FILE}`, `${JSON.stringify(health, null, 2)}\n`);
  git(['-C', WT, 'add', '--force', '--all']);
  git(['-C', WT, 'commit', '-m', `Briefing memory ${new Date().toISOString().slice(0, 16)}`]);
  git(['-C', WT, 'push', 'origin', `HEAD:refs/heads/${STATE_BRANCH}`]);
  return `Memory saved to ${STATE_BRANCH}.`;
}

for (let attempt = 1; ; attempt++) {
  try { console.log(save()); break; } catch (err) {
    const why = (err.stderr?.toString() || err.message || '').trim();
    if (attempt === 3) { console.error(`The memory was not saved: ${why}`); process.exitCode = 1; break; }
    console.warn(`Attempt ${attempt} failed (${why.split('\n')[0]}), trying again.`);
  }
}
quietly(['worktree', 'remove', '--force', WT]);
if (!health.lock) console.warn('WARN: the lock on sending mail was not on in this session. Say so at the end.');
