/**
 * Sends new versions to a made-up person, whose copy starts every run as a fresh download,
 * as it does in the cloud. Both repositories are folders on this machine.
 */
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { project } from './new-person.mjs';
import { nextRelease } from './release.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'briefing-updates-'));
const at = (...p) => path.join(dir, ...p);
const env = { ...process.env, GIT_AUTHOR_NAME: 'x', GIT_AUTHOR_EMAIL: 'x@example.com', GIT_COMMITTER_NAME: 'x', GIT_COMMITTER_EMAIL: 'x@example.com' };
const run = (cwd, cmd, ...args) => execFileSync(cmd, args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const read = (...p) => fs.readFileSync(at(...p), 'utf8');
let passed = 0;
const ok = what => { passed++; console.log(`  ok  ${what}`); };

try {
  // The project that sends versions out: the files as they are here, whether committed or not.
  fs.mkdirSync(at('source'));
  for (const f of run(repo, 'git', 'ls-files', '--cached', '--others', '--exclude-standard').split('\n')) {
    if (/^(template|setup)\/|^package\.json$/.test(f) && f !== 'setup/release.json' && fs.existsSync(path.join(repo, f))) fs.cpSync(path.join(repo, f), at('source', f));
  }
  fs.cpSync(path.join(repo, 'node_modules'), at('source/node_modules'), { recursive: true }); // so that no network is needed
  run(at('source'), 'git', 'init', '-q', '-b', 'main');
  const commit = what => { run(at('source'), 'git', 'add', '-A', '-f'); run(at('source'), 'git', 'commit', '--allow-empty', '-qm', what); return run(at('source'), 'git', 'rev-parse', 'HEAD'); };
  let release = null;
  const sendOut = (changes, more = {}) => {
    release = nextRelease(release, { commit: commit(changes), changes, ...more });
    fs.writeFileSync(at('source/setup/release.json'), JSON.stringify(release));
    commit(`Send version ${release.version}`);
  };
  const edit = (file, from, to) => { const text = read('source', file); assert.ok(text.includes(from), `${file} lacks ${from}`); fs.writeFileSync(at('source', file), text.replace(from, to)); };
  fs.writeFileSync(at('source/first'), '');
  sendOut('The first version.');

  // The person's copy, set up with version 1.
  run(at('source'), process.execPath, 'setup/new-person.mjs', at('maria'), '{"name":"Maria","email":"maria@gmail.com","timezone":"America/Chicago"}', 'setup/release.json');
  const person = JSON.parse(read('maria/person.json'));
  assert.strictEqual(person.updates.from, `https://github.com/${project()}`);
  person.updates.from = at('source');
  fs.writeFileSync(at('maria/person.json'), JSON.stringify(person));
  run(dir, 'git', 'init', '-q', '--bare', '-b', 'main', 'remote.git');
  for (const a of [['init', '-q', '-b', 'main'], ['add', '-A'], ['commit', '-qm', 'Set up'], ['remote', 'add', 'origin', at('remote.git')], ['push', '-q', 'origin', 'main']]) run(at('maria'), 'git', ...a);
  let day = 0;
  const newDay = () => { day++; run(dir, 'git', 'clone', '-q', '--single-branch', at('remote.git'), `day${day}`); fs.symlinkSync(path.join(repo, 'node_modules'), at(`day${day}/node_modules`)); };
  const here = (...p) => [`day${day}`, ...p];
  const update = (...args) => run(at(...here()), process.execPath, 'update.mjs', ...args);
  const version = () => JSON.parse(read(...here('kit.json'))).version;
  const save = async () => {
    const { encryptState } = await import(pathToFileURL(at(...here('src/state-store.mjs'))));
    fs.writeFileSync(at(...here('state.enc')), encryptState({ conversations: { [`day ${day}`]: {} } }));
    return run(at(...here()), process.execPath, 'src/save-memory.mjs');
  };
  const inBranch = () => run(at('remote.git'), 'git', 'ls-tree', '--name-only', 'claude/briefing').split('\n').sort().join(' ');
  const fixed = () => ['update.mjs', 'person.json', '.claude/settings.json', 'README.md'].map(f => read(...here(f))).join('\n');

  newDay();
  const asSetUp = fixed();
  assert.match(update(), /^UP TO DATE\. Version 1\./);
  await save();
  assert.strictEqual(inBranch(), 'state.enc');
  ok('with nothing new, nothing changes and only the memory is saved');

  edit('template/prompts/update-prompt.md', '# Updating the briefing', '# Updating the briefing, better');
  edit('setup/files/settings.json', '"mcp__Gmail__send_message",', '');
  edit('setup/files/update.mjs', 'const here =', '// changed\nconst here =');
  commit('Work that has not been sent out');
  newDay();
  assert.match(update(), /^UP TO DATE/);
  ok('a change that has not been sent out reaches nobody');

  sendOut('Clearer updates.');
  newDay();
  assert.match(update(), /^UPDATED from version 1 to 2\. What changed: Clearer updates\./);
  assert.match(read(...here('prompts/update-prompt.md')), /briefing, better/);
  assert.strictEqual(version(), 2);
  ok('a version that was sent out arrives before the next run');
  assert.strictEqual(fixed(), asSetUp);
  assert.match(asSetUp, /mcp__Gmail__send_message/);
  ok('it leaves the blocks on sending mail, the key and the updater as they were');
  await save();
  assert.strictEqual(inBranch(), 'program state.enc');

  fs.renameSync(at('source'), at('away'));
  newDay();
  assert.strictEqual(version(), 1);
  assert.match(update(), /^NOT UPDATED: .*Carrying on with version 2\.$/);
  assert.match(read(...here('prompts/update-prompt.md')), /briefing, better/);
  assert.strictEqual(version(), 2);
  assert.match(update('--stay'), /^VERSION 2\. Updates are off/);
  fs.renameSync(at('away'), at('source'));
  ok('if the project cannot be reached, the newest version already here is used');

  edit('template/src/render-stories.mjs', 'const personal =', 'throw new Error("broken"); const personal =');
  sendOut('This one is broken.');
  newDay();
  assert.match(update(), /^NOT UPDATED: .*Carrying on with version 2\.$/);
  assert.doesNotMatch(read(...here('src/render-stories.mjs')), /"broken"/);
  await save();
  ok('a broken version fails its practice run and is not used');

  sendOut('Back to the version before.', { undo: true });
  assert.strictEqual(release.commit, release.history[1].commit);
  newDay();
  assert.match(update(), /^UPDATED from version 2 to 4/);
  await save();
  ok('a version can be taken back for everybody');

  edit('template/src/render-stories.mjs', 'throw new Error("broken"); ', '');
  edit('template/prompts/update-prompt.md', 'briefing, better', 'briefing, worse');
  sendOut('Works in practice, but not in real life.');
  newDay();
  assert.match(update(), /^UPDATED from version 4 to 5/);
  assert.match(update('--back'), /^BACK on version 4\. Version 5 will not be tried here again/);
  assert.match(read(...here('prompts/update-prompt.md')), /briefing, better/);
  assert.match(update('--back'), /^NOTHING TO GO BACK TO/);
  assert.match(update(), /^VERSION 4\. Version 5 failed here before/);
  await save();
  newDay();
  assert.match(update(), /^VERSION 4\. Version 5 failed here before/);
  sendOut('Mended.');
  assert.match(update(), /^UPDATED from version 4 to 6/);
  ok('a version that fails in a real run is undone there, and the next one is tried again');

  assert.throws(() => nextRelease(null, { commit: 'a', changes: ' ' }), /plain words/);
  assert.throws(() => nextRelease(null, { changes: 'x', undo: true }), /no earlier version/);
  ok('nothing is sent out without saying what changed');
  console.log(`\n${passed} checks passed.`);
} catch (err) {
  err.message = `${err.message}\n${err.stdout || ''}\n${err.stderr || ''}`.slice(0, 3000);
  throw err;
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
