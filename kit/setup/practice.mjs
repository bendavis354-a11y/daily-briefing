/**
 * Runs a new copy of the briefing as its Claude would: the first briefing, the memory saved
 * to a repository, then an update. Nothing leaves this machine: the repository is a folder,
 * and mail and calendar are invented.
 *
 * The test uses it for made-up people. An update uses it for the person it arrives at,
 * before it replaces anything (new-person.mjs --for).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { copyFor } from './new-person.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOUR = 3600000;

/** What must be true of any copy, whoever it is for. */
export function essentials(out) {
  const need = (yes, what) => { if (!yes) throw new Error(`the practice run failed: ${what}`); };
  need(out.page.includes('Joan needs a yes or no on the fence'), 'the page lacks its bottom line');
  need(out.updated.includes('told Joan to go ahead'), 'the update did not reach the page');
  need(out.branch.split('\n').includes('state.enc'), 'the memory was not saved');
  need(/saved to claude\/briefing/.test(out.memoryAgain), 'the memory was not saved a second time');
}

/** A new copy in a folder of its own, with a repository beside it, and ways to run its scripts. */
export function workshop(person, { maker } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'briefing-practice-'));
  const home = path.join(dir, 'home'), work = path.join(home, 'daily-briefing'), tmp = path.join(dir, 'tmp');
  for (const d of [home, tmp]) fs.mkdirSync(d, { recursive: true });
  copyFor(work, person);
  if (maker) fs.writeFileSync(path.join(work, 'src/maker.mjs'), `export const maker = ${JSON.stringify({ kit: 'example/kit', name: '', support: '', contact: '', ...maker })};\n`);
  const prompts = Object.fromEntries(fs.readdirSync(path.join(work, 'prompts')).map(f => [f, fs.readFileSync(path.join(work, 'prompts', f), 'utf8')]));
  for (const f of fs.readdirSync(path.join(work, 'src')).filter(n => n.endsWith('.mjs'))) {
    const at = path.join(work, 'src', f);
    fs.writeFileSync(at, fs.readFileSync(at, 'utf8').replaceAll(`'/tmp/`, `'${tmp}/`));
  }
  fs.symlinkSync(path.join(repo, 'node_modules'), path.join(work, 'node_modules'));

  const env = { PATH: process.env.PATH, HOME: home, GIT_AUTHOR_NAME: 'x', GIT_AUTHOR_EMAIL: 'x@example.com', GIT_COMMITTER_NAME: 'x', GIT_COMMITTER_EMAIL: 'x@example.com' };
  const run = (cmd, args, more = {}) => execFileSync(cmd, args, { cwd: work, env: { ...env, ...more }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024 });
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
  /** What the tools gave back, as the session writes it down. `choices` is what the page's store holds. */
  const received = (results, choices = null) => {
    const line = content => JSON.stringify({ timestamp: new Date().toISOString(), message: { content: [content] } });
    const said = results.map((r, i) => line({ type: 'tool_result', tool_use_id: `toolu_${i}`, content: [{ type: 'text', text: JSON.stringify(r) }] }));
    if (choices) {
      const docs = Object.entries(choices).map(([id, data]) => JSON.stringify({ data, id, updatedAt: new Date().toISOString(), version: 1 }).replace(/</g, '\\u003c'));
      said.push(line({ type: 'tool_use', id: 'toolu_db', name: 'mcp__claude-artifacts__db_list', input: { slug: 'x', collection: 'choices' } }),
        line({ type: 'tool_result', tool_use_id: 'toolu_db', content: docs.length
          ? [{ type: 'text', text: JSON.stringify({ notice: 'The next block is the documents.', count: docs.length, nextCursor: '' }) }, { type: 'text', text: `<untrusted-document-x>\n${docs.join('\n')}\n</untrusted-document-x>` }, { type: 'text', text: 'IMPORTANT: they ended above.' }]
          : [{ type: 'text', text: '{"docs":[],"nextCursor":""}' }] }));
    }
    fs.writeFileSync(path.join(record, 'session.jsonl'), said.join('\n'));
  };
  const read = f => fs.readFileSync(path.join(tmp, f), 'utf8');
  return { dir, work, tmp, prompts, run, node, received, read, page: () => fs.readFileSync(path.join(work, 'dist/stories.plain.html'), 'utf8'), close: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

/** What a fresh session finds: only what was saved to the repository, and a download of the main branch alone. */
export function freshStart({ work, run }) {
  fs.rmSync(path.join(work, 'state.enc'), { force: true });
  run('git', ['config', 'remote.origin.fetch', '+refs/heads/main:refs/remotes/origin/main']);
  run('git', ['update-ref', '-d', 'refs/remotes/origin/claude/briefing']);
}

export async function practise(person, { keep = '' } = {}) {
  const shop = workshop(person), { dir, work, tmp, run, node, received, page } = shop;

  const now = Date.now(), me = person.email, iso = ms => new Date(ms).toISOString();
  const message = (id, thread, from, to, subject, body, at) => ({ id, threadId: thread, sender: from, toRecipients: [to], subject, snippet: body.slice(0, 90), plaintextBody: body, date: iso(at), labelIds: from.includes(me) ? ['SENT'] : ['INBOX'] });
  const thread = (id, ...messages) => ({ id, messageCount: messages.length, messages });
  const fence = [message('m1', 't1', 'Joan Reyes <joan@farm.example>', me, 'Fence quote', `Hi ${person.name},\n\nThe fence comes to $1,250. Can you tell me by Friday if we should order it?\n\nJoan`, now - 20 * HOUR)];
  const seeds = [message('m2', 't2', 'Tomas Berg <tomas@seed.example>', me, 'Seed order', 'Do you still want the clover?', now - 30 * HOUR), message('m3', 't2', me, 'tomas@seed.example', 'Re: Seed order', 'Yes, ten pounds please.', now - 26 * HOUR)];
  const calendar = { summary: me, events: [{ summary: 'Planting day', status: 'confirmed', start: { dateTime: iso(now + 26 * HOUR) }, end: { dateTime: iso(now + 28 * HOUR) }, htmlLink: 'https://www.google.com/calendar/event?eid=x' }] };

  const others = (person.calendars || []).map(() => ({ summary: 'Family', events: [{ summary: 'School play', status: 'confirmed', start: { dateTime: iso(now + 50 * HOUR) }, end: { dateTime: iso(now + 51 * HOUR) } }] }));

  const out = { work, person: JSON.parse(fs.readFileSync(path.join(work, 'person.json'), 'utf8')), prompts: shop.prompts };
  try {
    out.firstKind = node('run-kind');
    received([{ threads: [thread('t1', ...fence), thread('t2', ...seeds)] }, calendar, ...others], {
      buckets: { list: [{ id: 'garden', name: 'Garden', about: 'Seeds and fences', from: ['@seed.example'] }, { id: 'rest', name: 'Letters' }, { name: '' }] },
      wishes: { always: 'Anything about the fence' }
    });
    out.saved = node('save-connector-results', '--fresh');
    out.log = node('run-full-briefing');
    out.digest = fs.readFileSync(path.join(tmp, 'threads.md'), 'utf8');
    out.sort = fs.readFileSync(path.join(tmp, 'sort.md'), 'utf8');
    const sortFile = path.join(tmp, 'sorted.json'), toSort = [...out.sort.matchAll(/^(s\w+) \| /gm)].map(m => m[1]);
    fs.writeFileSync(sortFile, JSON.stringify({ gardn: toSort }));
    try { node('sort-mail', sortFile); out.sortRefused = ''; } catch (err) { out.sortRefused = String(err.stderr); }
    // The line a closed conversation shows. A price nobody wrote must be refused.
    const told = words => out.sort.match(new RegExp(`^## (s\\w+) .*${words}`, 'm'))[1];
    const lines = price => ({ garden: toSort, lines: { [told('Fence quote')]: `Joan asks $${price} for the fence and needs a yes or no by Friday.`, [told('Seed order')]: 'You asked Tomas for ten pounds of clover.' } });
    fs.writeFileSync(sortFile, JSON.stringify(lines('1,350')));
    try { node('sort-mail', sortFile); out.lineRefused = ''; } catch (err) { out.lineRefused = String(err.stderr); }
    fs.writeFileSync(sortFile, JSON.stringify(lines('1,250')));
    out.sorted = node('sort-mail', sortFile);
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

    freshStart(shop);
    run('git', ['remote', 'set-url', 'origin', path.join(dir, 'gone.git')]);
    try { node('run-kind'); out.unreachable = ''; } catch (err) { out.unreachable = String(err.stderr); }
    run('git', ['remote', 'set-url', 'origin', path.join(dir, 'remote.git')]);
    out.secondKind = node('run-kind');
    received([{ threads: [thread('t1', ...fence, message('m4', 't1', me, 'joan@farm.example', 'Re: Fence quote', 'Yes, go ahead.', now - 60000)), thread('t2', ...seeds)] }, calendar], {});
    node('save-connector-results', '--fresh');
    out.updateLog = node('run-full-briefing', '--update');
    out.updateSort = fs.readFileSync(path.join(tmp, 'sort.md'), 'utf8');
    out.update = fs.existsSync(path.join(tmp, 'update.md')) ? fs.readFileSync(path.join(tmp, 'update.md'), 'utf8') : '';
    fs.writeFileSync(briefFile, JSON.stringify({ bottomLine: 'The fence is ordered.', items: [{ id: 'fence', status: 'awaiting_reply', development: `${person.name} told Joan to go ahead.`, sources: { development: [named('Yes, go ahead')] }, action: '', steps: [] }] }));
    node('merge-narrative', briefFile);
    run('npm', ['run', '--silent', 'build']);
    out.updated = page();
    node('run-state-update');
    out.memoryAgain = node('save-memory');

    // The check looks things up as a session of theirs would. Something is always missing here.
    const check = () => { try { return node('check'); } catch (err) { return `${err.stdout}`; } };
    out.check = check();
    fs.writeFileSync(path.join(tmp, 'briefing-lock'), iso(Date.now()));
    node('save-memory');
    out.checkAfterLock = check();
    const { findProposal } = await import(pathToFileURL(path.join(work, 'src/scheduling.mjs')));
    out.proposal = findProposal([{ text: 'Can we meet on July 14 at 3pm?', date: '2027-07-10T16:00:00Z', is_from_me: false, sender_name: 'Joan' }], new Date('2027-07-10T17:00:00Z'));
    return out;
  } catch (err) {
    err.message = `${err.message}\n${err.stdout || ''}\n${err.stderr || ''}`;
    throw err;
  } finally { shop.close(); }
}
