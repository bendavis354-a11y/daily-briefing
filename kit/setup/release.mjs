/**
 * Mark the present version of the kit as the one everybody gets.
 *
 *   node setup/release.mjs "What changed, in words anyone understands."
 *   node setup/release.mjs --undo "Why. Everybody returns to the version before."
 *
 * It only writes setup/release.json. Nothing goes out until that file is on main. Every
 * copy looks there before its next run, takes the commit it names, practises with it and
 * then uses it (setup/files/update.mjs).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const FILE = 'setup/release.json';

/** `last` is what release.json holds now, or null. Versions only go up, also when undoing. */
export function nextRelease(last, { commit, changes, undo = false, sent = new Date().toISOString().slice(0, 10) }) {
  if (!changes?.trim()) throw new Error('Say in plain words what changed: everybody can read it.');
  const history = last ? [...last.history, { version: last.version, commit: last.commit, sent: last.sent, changes: last.changes }] : [];
  if (undo) {
    commit = history.filter(h => h.commit !== last?.commit).at(-1)?.commit;
    if (!commit) throw new Error('There is no earlier version to return to.');
  }
  return { version: (last?.version || 0) + 1, commit, sent, changes: changes.trim(), history };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.chdir(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
  const args = process.argv.slice(2), undo = args[0] === '--undo';
  const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim();
  try {
    if (git('status', '--porcelain')) throw new Error('Commit everything first: a version is a commit.');
    const last = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : null;
    const next = nextRelease(last, { commit: git('rev-parse', 'HEAD'), changes: args[undo ? 1 : 0], undo });
    if (!undo) execFileSync('npm', ['test'], { stdio: 'inherit' });
    fs.writeFileSync(FILE, `${JSON.stringify(next, null, 2)}\n`);
    console.log(`\nVersion ${next.version} is ready in ${FILE}. It goes out when that file is on main.`);
  } catch (err) { console.error(err.message); process.exit(1); }
}
