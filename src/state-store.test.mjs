/**
 * Where the memory is loaded from, and that a run never starts empty by mistake:
 * what it starts with is saved over the real memory when it ends.
 * Everything happens in a temporary folder, with a folder in place of GitHub.
 * Run: node src/state-store.test.mjs
 */
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { STATE_BRANCH, STATE_FILE, encryptState, loadDurableState } from './state-store.mjs';

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`  ok  ${name}`); };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'state-store-'));
const at = (...p) => path.join(dir, ...p);
// Nothing from the real run may leak in: its memory, its key, or its git settings.
for (const k of Object.keys(process.env)) if (k.startsWith('GIT_')) delete process.env[k];
delete process.env.CONNECTOR_STATE_FILE;
Object.assign(process.env, {
  STATE_ENCRYPTION_KEY: 'made-up', GIT_CONFIG_GLOBAL: at('gitconfig'), GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0'
});
fs.writeFileSync(at('gitconfig'), '[user]\n\tname = Test\n\temail = test@example.com\n[init]\n\tdefaultBranch = main\n');
process.chdir(dir); // a state.enc in the real folder would be read first

const git = (cwd, ...args) => execFileSync('git', args, { cwd, stdio: 'pipe' }).toString();
const memory = n => ({ version: 2, updatedAt: `2027-01-0${n}T21:00:00Z`, conversations: { [`<${n}@mail.example>`]: { status: 'waiting_on_ben' } } });
const remote = at('remote.git');
const url = `file://${remote}`; // as a url, so a clone can be shallow like a real one

git(dir, 'init', '-q', '--bare', remote);
git(dir, 'init', '-q', 'writer');
const writer = at('writer');
git(writer, 'remote', 'add', 'origin', url);
git(writer, 'commit', '-q', '--allow-empty', '-m', 'The scripts');
git(writer, 'push', '-q', 'origin', 'main');
git(writer, 'checkout', '-q', '-b', STATE_BRANCH);
const publish = (file, data) => {
  fs.writeFileSync(path.join(writer, file), data);
  git(writer, 'add', file);
  git(writer, 'commit', '-q', '-m', file);
  git(writer, 'push', '-q', 'origin', STATE_BRANCH);
};
const clone = (name, ...how) => { git(dir, 'clone', '-q', '-b', 'main', ...how, url, name); return at(name); };

try {
  check('with no branch there is no memory yet, and only then does it start empty', () => {
    assert.deepStrictEqual(loadDurableState({ cwd: clone('first') }).conversations, {});
  });

  publish('imessages.enc', 'texts');
  check('a branch without the memory file is an error, not a first run', () => {
    assert.throws(() => loadDurableState({ cwd: clone('no-file') }), /memory, state\.enc, could not be read, and starting without it would replace it\. \(fatal: .*state\.enc/);
  });

  publish(STATE_FILE, encryptState(memory(1), undefined, { compress: true }));
  const full = clone('full');
  const single = clone('single', '--single-branch', '--depth', '1');
  check('the memory is found from a full copy and from a single-branch one', () => {
    assert.throws(() => git(single, 'rev-parse', '--verify', `origin/${STATE_BRANCH}`), 'the copy does not start with the branch');
    assert.deepStrictEqual(loadDurableState({ cwd: full }), memory(1));
    assert.deepStrictEqual(loadDurableState({ cwd: single }), memory(1));
  });
  check('a newer memory replaces the one fetched before, even after the branch was rewritten', () => {
    git(writer, 'reset', '-q', '--hard', 'HEAD~1');
    fs.writeFileSync(path.join(writer, STATE_FILE), encryptState(memory(2)));
    git(writer, 'add', STATE_FILE);
    git(writer, 'commit', '-q', '-m', 'Rewritten');
    git(writer, 'push', '-q', '--force', 'origin', STATE_BRANCH);
    for (const cwd of [full, single]) assert.deepStrictEqual(loadDurableState({ cwd }), memory(2));
  });

  const unreachable = /The memory could not be reached, and starting without it would replace it\. Try again\. \(fatal: /;
  check('a remote that cannot be reached is an error, even with an older copy at hand', () => {
    for (const cwd of [full, single]) {
      git(cwd, 'remote', 'set-url', 'origin', at('gone.git'));
      assert.throws(() => loadDurableState({ cwd }), unreachable);
    }
    git(dir, 'init', '-q', 'alone');
    assert.throws(() => loadDurableState({ cwd: at('alone') }), unreachable);
  });
  check('a wrong key is an error', () => {
    process.env.STATE_ENCRYPTION_KEY = 'another';
    try { assert.throws(() => loadDurableState({ cwd: clone('wrong-key') }), /memory, state\.enc, could not be read, and starting without it would replace it\. \(\S/); } finally { process.env.STATE_ENCRYPTION_KEY = 'made-up'; }
  });
  check('memory handed in as a file needs no remote', () => {
    fs.writeFileSync(at('state.json'), JSON.stringify(memory(3)));
    process.env.CONNECTOR_STATE_FILE = at('state.json');
    try { assert.deepStrictEqual(loadDurableState({ cwd: at('alone') }), memory(3)); } finally { delete process.env.CONNECTOR_STATE_FILE; }
  });

  const src = path.dirname(fileURLToPath(import.meta.url));
  const run = (cwd, script, ...args) => spawnSync(process.execPath, [path.join(src, script), ...args], { cwd, encoding: 'utf8' });
  check('the run says so and stops before it chooses what to do', () => {
    const lost = run(single, 'run-kind.mjs');
    assert.notStrictEqual(lost.status, 0);
    assert.match(lost.stderr, unreachable);
    assert.ok(!/RUN:/.test(lost.stdout), 'it must not go on to write a full briefing from nothing');
    assert.match(run(clone('new-day', '--single-branch'), 'run-kind.mjs').stdout, /^RUN: full \(no earlier briefing to update\)/m);
    assert.match(run(single, 'run-kind.mjs', '--full').stdout, /^RUN: full \(asked for\)/m);
  });
} finally {
  process.chdir(os.tmpdir());
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log(`\n${passed} checks passed.`);
