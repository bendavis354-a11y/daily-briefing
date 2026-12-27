/**
 * Get the newest version of the briefing before a run.
 *
 *   node update.mjs          take the version sent out last, if it is newer than this one
 *   node update.mjs --stay   keep the version in use, and do not look for a newer one
 *   node update.mjs --back   the new version failed here: return to the one before it
 *
 * Versions come from the public repository named in person.json. Its setup/release.json
 * says which commit was sent out. That version first writes a briefing from invented mail,
 * with this person's name, address and time zone, and is used only if that works.
 *
 * An update replaces what is listed in PROGRAM and nothing else. This file, person.json
 * and .claude/settings.json, which blocks sending mail, stay as they were set up.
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

function download(from, ref, to) {
  fs.mkdirSync(to, { recursive: true });
  try {
    run('git', ['init', '-q'], to);
    run('git', ['fetch', '-q', '--depth', '1', from, ref], to);
    run('git', ['checkout', '-q', 'FETCH_HEAD'], to);
  } catch (err) {
    const name = from.match(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?$/)?.[1];
    if (!name) throw err;
    fs.rmSync(to, { recursive: true, force: true });
    fs.mkdirSync(to);
    run('curl', ['-fsSL', '--max-time', '120', '-o', `${to}.tar.gz`, `https://codeload.github.com/${name}/tar.gz/${ref}`]);
    run('tar', ['-xzf', `${to}.tar.gz`, '--strip-components=1', '-C', to]);
  }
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

  // A fresh download of this repository holds the version it was set up with.
  if (saved > version) {
    try { installFromGit(SAVED, 'program/', tmp); version = saved; } catch (err) { console.log(`The saved version ${saved} could not be used: ${reason(err)}`); }
  }
  if (process.argv.includes('--stay')) return `VERSION ${version}. Updates are off.`;

  const from = local('person.json')?.updates?.from;
  if (!from) return `VERSION ${version}. No address for updates.`;
  try {
    download(from, 'main', path.join(tmp, 'main'));
    const next = json(fs.readFileSync(path.join(tmp, 'main/setup/release.json')));
    if (!Number.isInteger(next.version) || !/^[0-9a-f]{40}$/.test(next.commit)) throw new Error('release.json cannot be read');
    if (next.version <= version) return `UP TO DATE. Version ${version}.`;
    const refused = local('refused.json')?.version ?? inGit(SAVED, 'refused.json')?.version;
    if (next.version === refused) return `VERSION ${version}. Version ${refused} failed here before, so it is skipped.`;

    const kit = path.join(tmp, 'kit'), out = path.join(tmp, 'out');
    download(from, next.commit, kit);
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
  try { console.log(main(tmp)); } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
