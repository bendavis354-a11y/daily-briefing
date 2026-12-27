/**
 * Mark a version of the kit as the one people get.
 *
 *   node setup/release.mjs --first "What changed, in words anyone understands."
 *       only the owner's own briefing takes it, to try it for a day
 *   node setup/release.mjs --everyone
 *       what was tried goes to everybody, exactly as it was tried
 *   node setup/release.mjs "What changed, in words anyone understands."
 *       to everybody at once, untried
 *   node setup/release.mjs --undo "Why. The version before comes back."
 *       takes back what is being tried or, if nothing is, what everybody has
 *
 * It only writes setup/release.json. Nothing goes out until that file is on main. Every
 * copy looks there before its next run, takes the commit it names, practises with it and
 * then uses it (setup/files/update.mjs). `files` lets a copy fetch them one by one.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const FILE = 'setup/release.json';

/**
 * `last` is what release.json holds now, or null. Version numbers only go up, whether a
 * version is tried, sent or taken back: a copy never takes a number below its own.
 */
export function nextRelease(last, { commit, changes = '', how = 'send', sent = new Date().toISOString().slice(0, 10) }) {
  changes = changes.trim();
  if (how === 'everyone') {
    if (!last?.trial || last.trial.commit === last.commit) throw new Error('Nothing is being tried at the moment.');
    changes ||= last.trial.changes;
  }
  if (!changes) throw new Error('Say in plain words what changed: everybody can read it.');
  const number = Math.max(last?.version || 0, last?.trial?.version || 0) + 1;
  const plain = ({ files, trial, history, ...rest }) => rest;
  if (how === 'first') {
    if (!last) throw new Error('Nothing has been sent out yet, so the first version goes to everybody.');
    return { ...last, trial: { version: number, commit, sent, changes } };
  }
  if (how === 'undo' && last?.trial && last.trial.commit !== last.commit) return { ...last, trial: { version: number, commit: last.commit, sent, changes } };
  const history = last ? [...last.history, plain(last)] : [];
  if (how === 'everyone') return { version: last.trial.version, commit: last.trial.commit, sent, changes, history };
  if (how === 'undo') {
    commit = history.filter(h => h.commit !== last?.commit).at(-1)?.commit;
    if (!commit) throw new Error('There is no earlier version to return to.');
  }
  return { version: number, commit, sent, changes, history };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.chdir(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
  const args = process.argv.slice(2), how = args[0]?.startsWith('--') ? args.shift().slice(2) : 'send';
  const git = (...a) => execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const filesIn = commit => {
    const list = () => git('ls-tree', '-r', '--name-only', commit).split('\n').filter(f => /^(template|setup)\/|^package\.json$/.test(f));
    try { return list(); } catch { git('fetch', '-q', '--depth', '1', 'origin', commit); return list(); }
  };
  try {
    if (!['send', 'first', 'everyone', 'undo'].includes(how)) throw new Error(`--${how} is not one of --first, --everyone and --undo.`);
    if (git('status', '--porcelain')) throw new Error('Commit everything first: a version is a commit.');
    const last = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : null;
    const next = nextRelease(last, { commit: git('rev-parse', 'HEAD'), changes: args[0], how });
    next.files = filesIn(next.commit);
    if (next.trial) next.trial.files = filesIn(next.trial.commit);
    if (how === 'send' || how === 'first') execFileSync('npm', ['test'], { stdio: 'inherit' });
    fs.writeFileSync(FILE, `${JSON.stringify(next, null, 2)}\n`);
    const forOwner = how === 'first' || (how === 'undo' && next.trial);
    console.log(`\nVersion ${(forOwner ? next.trial : next).version} is ready in ${FILE}, for ${forOwner ? 'the owner only' : 'everyone'}. It goes out when that file is on main.`);
  } catch (err) { console.error(err.message); process.exit(1); }
}
