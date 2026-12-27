/**
 * Sets the briefing up for two made-up people and runs it as their Claude would: the
 * first briefing, the memory saved to a repository, then an update. Nothing leaves this
 * machine: the repository is a folder, and mail and calendar are invented.
 */
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { copyFor } from './new-person.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOUR = 3600000;
let passed = 0;
// Pages are large, so a failed check says which words it was about and not the whole page.
const has = (text, words) => assert.ok(words.test(text), `not found: ${words}`);
const hasNot = (text, words) => assert.ok(!words.test(text), `should not be there: ${(text.match(words) || [])[0]} … ${text.slice(Math.max(0, text.search(words) - 80), text.search(words) + 80)}`);
const ok = (what, fn) => { fn(); passed++; console.log(`  ok  ${what}`); };

async function setUp(person, { keep = '' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'new-person-'));
  const home = path.join(dir, 'home'), work = path.join(home, 'daily-briefing'), tmp = path.join(dir, 'tmp');
  for (const d of [home, tmp]) fs.mkdirSync(d, { recursive: true });
  copyFor(work, person);
  const untouched = Object.fromEntries(fs.readdirSync(path.join(work, 'prompts')).map(f => [f, fs.readFileSync(path.join(work, 'prompts', f), 'utf8')]));
  for (const f of fs.readdirSync(path.join(work, 'src')).filter(n => n.endsWith('.mjs'))) {
    const at = path.join(work, 'src', f);
    fs.writeFileSync(at, fs.readFileSync(at, 'utf8').replaceAll(`'/tmp/`, `'${tmp}/`));
  }
  fs.symlinkSync(path.join(repo, 'node_modules'), path.join(work, 'node_modules'));

  const env = { PATH: process.env.PATH, HOME: home, GIT_AUTHOR_NAME: 'x', GIT_AUTHOR_EMAIL: 'x@example.com', GIT_COMMITTER_NAME: 'x', GIT_COMMITTER_EMAIL: 'x@example.com' };
  const run = (cmd, args, more = {}) => execFileSync(cmd, args, { cwd: work, env: { ...env, ...more }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const node = (script, ...args) => run(process.execPath, [`src/${script}.mjs`, ...args], { CONNECTOR_MESSAGES_FILE: `${tmp}/connector-personal` });
  run('git', ['init', '-q', '--bare', path.join(dir, 'remote.git')]);
  run('git', ['init', '-q', '-b', 'main']);
  run('git', ['remote', 'add', 'origin', path.join(dir, 'remote.git')]);
  run('git', ['add', '-A']);
  run('git', ['commit', '-qm', 'Set up']);
  run('git', ['push', '-q', 'origin', 'main']);

  // The session was started in the folder above, so its record is filed under that one.
  const record = path.join(home, '.claude/projects', home.replace(/[^A-Za-z0-9]/g, '-'));
  fs.mkdirSync(record, { recursive: true });
  const received = results => fs.writeFileSync(path.join(record, 'session.jsonl'), results.map((r, i) => JSON.stringify({ timestamp: new Date().toISOString(), message: { content: [{ type: 'tool_result', tool_use_id: `toolu_${i}`, content: [{ type: 'text', text: JSON.stringify(r) }] }] } })).join('\n'));

  const now = Date.now(), me = person.email, iso = ms => new Date(ms).toISOString();
  const message = (id, thread, from, to, subject, body, at) => ({ id, threadId: thread, sender: from, toRecipients: [to], subject, snippet: body.slice(0, 90), plaintextBody: body, date: iso(at), labelIds: from.includes(me) ? ['SENT'] : ['INBOX'] });
  const thread = (id, ...messages) => ({ id, messageCount: messages.length, messages });
  const fence = [message('m1', 't1', 'Joan Reyes <joan@farm.example>', me, 'Fence quote', `Hi ${person.name},\n\nThe fence comes to $1,250. Can you tell me by Friday if we should order it?\n\nJoan`, now - 20 * HOUR)];
  const seeds = [message('m2', 't2', 'Tomas Berg <tomas@seed.example>', me, 'Seed order', 'Do you still want the clover?', now - 30 * HOUR), message('m3', 't2', me, 'tomas@seed.example', 'Re: Seed order', 'Yes, ten pounds please.', now - 26 * HOUR)];
  const calendar = { summary: me, events: [{ summary: 'Planting day', status: 'confirmed', start: { dateTime: iso(now + 26 * HOUR) }, end: { dateTime: iso(now + 28 * HOUR) }, htmlLink: 'https://www.google.com/calendar/event?eid=x' }] };

  const others = (person.calendars || []).map(() => ({ summary: 'Family', events: [{ summary: 'School play', status: 'confirmed', start: { dateTime: iso(now + 50 * HOUR) }, end: { dateTime: iso(now + 51 * HOUR) } }] }));

  const out = { work, person: JSON.parse(fs.readFileSync(path.join(work, 'person.json'), 'utf8')), prompts: untouched };
  const page = () => fs.readFileSync(path.join(work, 'dist/stories.plain.html'), 'utf8');
  try {
    out.firstKind = node('run-kind');
    received([{ threads: [thread('t1', ...fence), thread('t2', ...seeds)] }, calendar, ...others]);
    out.saved = node('save-connector-results', '--fresh');
    out.log = node('run-full-briefing');
    out.digest = fs.readFileSync(path.join(tmp, 'threads.md'), 'utf8');
    const refs = () => Object.values(JSON.parse(fs.readFileSync(path.join(tmp, 'refs.json'), 'utf8')).refs);
    const named = words => refs().find(r => `${r.title || ''} ${r.text || ''}`.includes(words)).ref;
    const briefFile = path.join(tmp, 'brief.json');
    const brief = more => ({ bottomLine: 'Joan needs a yes or no on the fence by Friday.', keyPoints: ['Joan quoted $1,250.'], items: [{ id: 'fence', title: 'Fence quote', account: me, priority: 4, status: 'action_required', development: 'Joan quoted $1,250 for the fence.', assessment: 'Likely waiting on this to order.', action: 'Tell Joan yes or no', conversationKeys: [], sources: { development: [named('The fence comes')] }, steps: [{ id: 'answer-joan', text: 'Tell Joan yes or no', from: named('The fence comes'), byReply: true }], memory: 'Quote is $1,250.', ...more }], otherDevelopments: [] });
    const keyOf = words => JSON.parse(fs.readFileSync(path.join(tmp, 'thread-links.json'), 'utf8')).find(l => l.threadIds.includes(words)).names[0];

    // A claim that they have not answered a thread they answered must still be refused.
    fs.writeFileSync(briefFile, JSON.stringify(brief({ development: `No reply from ${person.name} on the clover.`, conversationKeys: [keyOf('t2')] })));
    try { node('merge-narrative', briefFile); out.refused = ''; } catch (err) { out.refused = String(err.stderr); }

    fs.writeFileSync(briefFile, JSON.stringify(brief({ conversationKeys: [keyOf('t1')] })));
    node('merge-narrative', briefFile);
    run('npm', ['run', '--silent', 'build']);
    out.page = page();
    node('run-state-update');
    out.memory = node('save-memory');
    out.branch = run('git', ['ls-tree', '-r', '--name-only', 'origin/claude/briefing']).trim();
    if (keep) fs.writeFileSync(keep, out.page);

    // The next run starts from a fresh copy: only what was saved to the repository is there.
    // and it is a download of the main branch alone.
    fs.rmSync(path.join(work, 'state.enc'));
    run('git', ['config', 'remote.origin.fetch', '+refs/heads/main:refs/remotes/origin/main']);
    const forget = () => run('git', ['update-ref', '-d', 'refs/remotes/origin/claude/briefing']);
    forget();
    run('git', ['remote', 'set-url', 'origin', path.join(dir, 'gone.git')]);
    try { node('run-kind'); out.unreachable = ''; } catch (err) { out.unreachable = String(err.stderr); }
    run('git', ['remote', 'set-url', 'origin', path.join(dir, 'remote.git')]);
    out.secondKind = node('run-kind');
    received([{ threads: [thread('t1', ...fence, message('m4', 't1', me, 'joan@farm.example', 'Re: Fence quote', 'Yes, go ahead.', now - 60000)), thread('t2', ...seeds)] }, calendar]);
    node('save-connector-results', '--fresh');
    out.updateLog = node('run-full-briefing', '--update');
    out.update = fs.existsSync(path.join(tmp, 'update.md')) ? fs.readFileSync(path.join(tmp, 'update.md'), 'utf8') : '';
    fs.writeFileSync(briefFile, JSON.stringify({ bottomLine: 'The fence is ordered.', items: [{ id: 'fence', status: 'awaiting_reply', development: `${person.name} told Joan to go ahead.`, sources: { development: [named('Yes, go ahead')] }, action: '', steps: [] }] }));
    node('merge-narrative', briefFile);
    run('npm', ['run', '--silent', 'build']);
    out.updated = page();
    node('run-state-update');
    out.memoryAgain = node('save-memory');
    const { findProposal } = await import(pathToFileURL(path.join(work, 'src/scheduling.mjs')));
    out.proposal = findProposal([{ text: 'Can we meet on July 14 at 3pm?', date: '2027-07-10T16:00:00Z', is_from_me: false, sender_name: 'Joan' }], new Date('2027-07-10T17:00:00Z'));
    return out;
  } catch (err) {
    err.message = `${err.message}\n${err.stdout || ''}\n${err.stderr || ''}`;
    throw err;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

const people = [
  { person: { name: 'Maria', otherNames: ['Mari'], email: 'maria@gmail.com', timezone: 'America/Chicago', pronouns: 'she/her' }, threePm: '2027-07-14T20:00:00.000Z' },
  { person: { name: 'José', email: 'jose@school.example', timezone: 'Asia/Kolkata', calendars: ['family@group.calendar.google.com'] }, threePm: '2027-07-14T09:30:00.000Z' }
];
for (const { person, threePm } of people) {
  const r = await setUp(person, { keep: process.argv[2] && `${process.argv[2]}-${person.timezone.split('/')[1]}.html` });
  console.log(`${person.name}, ${person.timezone}`);
  ok('the first run is a full briefing and the next one an update', () => {
    has(r.firstKind, /RUN: full/);
    if (!/RUN: update/.test(r.secondKind)) has(r.secondKind, /afternoon|first run of the day/);
  });
  ok('mail and calendar are taken from a session started in the folder above', () => {
    const n = 1 + (person.calendars || []).length;
    has(r.saved, new RegExp(`Saved 1 mail and ${n} calendar`));
    if (n > 1) has(r.page, /School play/);
  });
  ok('a question that names them, or goes to them alone, waits on them', () => has(r.digest, new RegExp(`${person.name.toUpperCase()} \\(${person.email}\\)`)));
  ok('a claim that they have not answered is refused when they have', () => has(r.refused, new RegExp(`${person.name} has not answered`)));
  ok('the page is theirs, needs no password and reports nothing missing', () => {
    has(r.page, /Joan needs a yes or no on the fence/);
    has(r.page, /<title>Daily briefing<\/title>/);
    has(r.page, /Read for this briefing: 1 mailbox /);
    hasNot(r.page.replace(/<script[\s\S]*?<\/script>/g, ''), /\btexts\b|email could not be read|Check for updates|Mac helper/);
    hasNot(r.page.replace(/base64,[A-Za-z0-9+/=]+/g, ''), /bendavis|heartspring|biodynamic|\bBen\b/i);
  });
  ok('the memory is saved to its own branch and opens with their key alone', () => {
    has(r.memory, /saved to claude\/briefing/);
    assert.strictEqual(r.branch, 'state.enc');
    assert.ok(r.person.memoryKey.length >= 40);
    has(r.memoryAgain, /saved to claude\/briefing/);
    has(r.unreachable, /could not be reached, and starting without it would replace it/);
  });
  ok('an update sees their answer and rewrites the story', () => {
    has(r.update, /go ahead/i);
    has(r.updated, /told Joan to go ahead/);
  });
  ok('three in the afternoon is three where they live', () => assert.strictEqual(new Date(r.proposal.start).toISOString(), threePm));
  ok('the instructions name them, their mailbox and calendars, and nothing of the original', () => {
    const all = Object.values(r.prompts).join('\n');
    has(all, new RegExp(person.email));
    for (const c of person.calendars || []) assert.strictEqual(all.split(c).length - 1, 2);
    hasNot(all, /deploy-briefing|refresh-status|index\.html and|Workspace|OAuth|classic|three accounts|bendavis|iMessage\) arrive/i);
  });
}
assert.throws(() => copyFor('/nowhere', { name: `D'Arcy`, email: 'a@b.example', timezone: 'America/Chicago' }), /letters only/);
assert.throws(() => copyFor('/nowhere', { name: 'Ann', email: 'a@b.example', timezone: 'Central' }), /timezone/);
passed++;
console.log(`\n${passed} checks passed.`);
