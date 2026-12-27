/**
 * Get the newest version of the briefing before a run.
 *
 *   node update.mjs          take the version sent out last, if it is newer than this one
 *   node update.mjs --stay   keep the version in use, and do not look for a newer one
 *   node update.mjs --back   the new version failed here: return to the one before it
 *   node update.mjs --kit <folder>   put the kit itself there, for prompts/help.md
 *
 * Versions come from the public repository named in person.json. Its setup/release.json
 * says which commit was sent out. That version first writes a briefing from invented mail,
 * with this person's name, address and time zone, and is used only if that works. A copy
 * with "first" in person.json also takes versions that are still being tried out.
 *
 * An update replaces what is listed in PROGRAM and nothing else. This file, person.json,
 * CLAUDE.md and the lock in .claude, which blocks sending mail, stay as they were set up.
 *
 * Whatever goes wrong here, the briefing carries on with the version it has.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const PROGRAM = ['src', 'prompts', 'schemas', 'assets', 'package.json', 'kit.json'];
const here = path.dirname(fileURLToPath(import.meta.url));
const SAVED = 'origin/claude/briefing'; // the memory's branch also keeps the version in use

const run = (cmd, args, cwd = here) => execFileSync(cmd, args, { cwd, stdio: 'pipe', timeout: 300000, maxBuffer: 64 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
const attempt = fn => { try { return fn(); } catch { return null; } };
const json = data => JSON.parse(data.toString());
const local = file => attempt(() => json(fs.readFileSync(path.join(here, file))));
const inGit = (ref, file) => attempt(() => json(run('git', ['show', `${ref}:${file}`])));
const reason = err => {
  const lines = (err.stderr?.toString() || err.message || '').split('\n').map(l => l.trim()).filter(Boolean);
  return (lines.find(l => /^(?:\w*Error|fatal|error)\b/.test(l)) || lines.at(-1) || 'no reason given').slice(0, 200);
};

/** Put the program files of `from` in place of the ones here. */
function install(from) {
  const missing = PROGRAM.filter(f => !fs.existsSync(path.join(from, f)));
  if (missing.length) throw new Error(`it lacks ${missing.join(', ')}`);
  const needs = dir => JSON.stringify(json(fs.readFileSync(path.join(dir, 'package.json'))).dependencies);
  if (attempt(() => needs(here)) !== needs(from)) fs.rmSync(path.join(here, 'node_modules'), { recursive: true, force: true });
  for (const f of PROGRAM) {
    fs.rmSync(path.join(here, f), { recursive: true, force: true });
    fs.cpSync(path.join(from, f), path.join(here, f), { recursive: true });
  }
}

/** The program files as they are in a branch or commit of this repository. */
function installFromGit(ref, folder, tmp) {
  const tar = path.join(tmp, 'saved.tar'), to = path.join(tmp, 'saved');
  fs.mkdirSync(to, { recursive: true });
  run('git', ['archive', '--format=tar', '-o', tar, ref, ...PROGRAM.map(f => folder + f)]);
  run('tar', ['-xf', tar, '-C', to]);
  install(path.join(to, folder));
}

/** With git, or file by file: a cloud session may read single files of any public repository. */
function download(from, ref, to, files) {
  fs.mkdirSync(to, { recursive: true });
  try {
    run('git', ['init', '-q'], to);
    run('git', ['fetch', '-q', '--depth', '1', from, ref], to);
    run('git', ['checkout', '-q', 'FETCH_HEAD'], to);
  } catch (err) {
    const name = from.match(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?$/)?.[1];
    if (!name || !files?.length || !files.every(f => /^[\w.-]+(\/[\w.-]+)*$/.test(f) && !f.split('/').includes('..'))) throw err;
    fs.rmSync(to, { recursive: true, force: true });
    fs.writeFileSync(`${to}.curl`, files.map(f => `url = "https://raw.githubusercontent.com/${name}/${ref}/${f}"\noutput = "${path.join(to, f)}"\n`).join(''));
    try { run('curl', ['-fsSL', '--fail-early', '--create-dirs', '--retry', '2', '--max-time', '60', '-K', `${to}.curl`]); } catch { throw err; }
  }
}

/** What was sent out last. Whoever tries versions first gets the one on trial, if there is one. */
function newest({ from, first }, tmp) {
  download(from, 'main', path.join(tmp, 'main'), ['setup/release.json']);
  const sent = json(fs.readFileSync(path.join(tmp, 'main/setup/release.json')));
  const next = first === true && sent.trial?.version > sent.version ? sent.trial : sent;
  if (!Number.isInteger(next.version) || !/^[0-9a-f]{40}$/.test(next.commit)) throw new Error('release.json cannot be read');
  return next;
}

function main(tmp) {
  const first = inGit('HEAD', 'kit.json')?.version ?? 0;
  attempt(() => run('git', ['fetch', '-q', 'origin', `+refs/heads/claude/briefing:refs/remotes/${SAVED}`]));
  const saved = inGit(SAVED, 'program/kit.json')?.version ?? -1;
  let version = local('kit.json')?.version ?? -1;

  if (process.argv.includes('--back')) {
    if (version <= Math.max(saved, first)) return `NOTHING TO GO BACK TO. Version ${version} is not new here, so the fault is elsewhere.`;
    fs.writeFileSync(path.join(here, 'refused.json'), JSON.stringify({ version }));
    if (saved > first) installFromGit(SAVED, 'program/', tmp); else installFromGit('HEAD', '', tmp);
    return `BACK on version ${local('kit.json').version}. Version ${version} will not be tried here again. Start the run again from the beginning.`;
  }

  const updates = local('person.json')?.updates;
  if (process.argv.includes('--kit')) {
    const to = path.resolve(process.argv[process.argv.indexOf('--kit') + 1] || '');
    if (fs.existsSync(to)) return `NOT FETCHED: ${to} is there already.`;
    try {
      const next = newest(updates, tmp);
      download(updates.from, next.commit, to, next.files);
      fs.writeFileSync(path.join(to, 'release.json'), JSON.stringify(next));
      return `KIT version ${next.version} is in ${to}.`;
    } catch (err) { return `NOT FETCHED: ${reason(err)}.`; }
  }

  // A fresh download of this repository holds the version it was set up with.
  if (saved > version) {
    try { installFromGit(SAVED, 'program/', tmp); version = saved; } catch (err) { console.log(`The saved version ${saved} could not be used: ${reason(err)}`); }
  }
  if (process.argv.includes('--stay')) return `VERSION ${version}. Updates are off.`;

  if (!updates?.from) return `VERSION ${version}. No address for updates.`;
  try {
    const next = newest(updates, tmp);
    if (next.version <= version) return `UP TO DATE. Version ${version}.`;
    const refused = local('refused.json')?.version ?? inGit(SAVED, 'refused.json')?.version;
    if (next.version === refused) return `VERSION ${version}. Version ${refused} failed here before, so it is skipped.`;

    const kit = path.join(tmp, 'kit'), out = path.join(tmp, 'out');
    download(updates.from, next.commit, kit, next.files);
    run('npm', ['install', '--no-audit', '--no-fund', '--ignore-scripts'], kit);
    run(process.execPath, ['setup/new-person.mjs', '--for', path.join(here, 'person.json'), out], kit); // practises first
    fs.writeFileSync(path.join(out, 'kit.json'), `${JSON.stringify({ version: next.version, commit: next.commit }, null, 2)}\n`);
    install(out);
    return `UPDATED from version ${version} to ${next.version}. What changed: ${String(next.changes || '').slice(0, 500)}`;
  } catch (err) {
    return `NOT UPDATED: ${reason(err)}. Carrying on with version ${version}.`;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'briefing-update-'));
  try {
    const said = main(tmp);
    console.log(said);
    // src/health.mjs keeps this with the memory, so that it can be looked up later.
    if (!process.argv.includes('--kit')) fs.writeFileSync(path.join(here, 'update-result.txt'), said);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
