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
import { IDS, google, includes, microsoft } from '../template/src/sources.mjs';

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
  copyFor(work, { sources: ['mail', 'calendar'], ...person });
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
  /** What the tools gave back, as the session writes it down: `{ asked, files }` is a search in Drive, `{ tool, input, says }` anything else. `choices` is what the page's store holds. */
  const received = (results, choices = null) => {
    const line = content => JSON.stringify({ timestamp: new Date().toISOString(), message: { content: [content] } });
    const said = results.flatMap(({ asked, tool, input = { query: asked }, says, ...r }, i) => [...(asked || tool ? [line({ type: 'tool_use', id: `toolu_${i}`, name: tool || 'mcp__Google_Drive__search_files', input })] : []), line({ type: 'tool_result', tool_use_id: `toolu_${i}`, content: [{ type: 'text', text: typeof says === 'string' ? says : JSON.stringify(says || r) }] })]);
    if (choices) {
      const docs = Object.entries(choices).map(([id, data]) => JSON.stringify({ data, id, updatedAt: new Date().toISOString(), version: 1 }).replace(/</g, '\\u003c'));
      said.push(line({ type: 'tool_use', id: 'toolu_db', name: 'mcp__claude-artifacts__db_list', input: { slug: 'x', collection: 'choices' } }),
        line({ type: 'tool_result', tool_use_id: 'toolu_db', content: docs.length
          ? [{ type: 'text', text: JSON.stringify({ notice: 'The next block is the documents.', count: docs.length, nextCursor: '' }) }, { type: 'text', text: `<untrusted-document-x>\n${docs.join('\n')}\n</untrusted-document-x>` }, { type: 'text', text: 'IMPORTANT: they ended above.' }]
          : [{ type: 'text', text: '{"docs":[],"nextCursor":""}' }] }));
    }
    fs.writeFileSync(path.join(record, 'session.jsonl'), said.join('\n'));
  };
  /** What a Mac would send (setup/mac/texts.py): one sealed file on a branch without a past. */
  const sendTexts = messages => {
    const at = path.join(tmp, 'texts.enc'), git = (args, input) => execFileSync('git', args, { cwd: work, env: { ...env }, input, stdio: ['pipe', 'pipe', 'pipe'] }).toString().trim();
    fs.writeFileSync(path.join(tmp, 'texts.json'), JSON.stringify({ exportedAt: new Date().toISOString(), windowHours: 48, messages }));
    run(process.execPath, ['--input-type=module', '-e', `import fs from 'node:fs'; const { encryptState } = await import(${JSON.stringify(pathToFileURL(path.join(work, 'src/state-store.mjs')).href)}); fs.writeFileSync(${JSON.stringify(at)}, encryptState(JSON.parse(fs.readFileSync(${JSON.stringify(path.join(tmp, 'texts.json'))}, 'utf8'))));`]);
    const tree = git(['mktree'], `100644 blob ${git(['hash-object', '-w', at])}\ttexts.enc\n`);
    git(['push', '-q', '--force', 'origin', `${git(['commit-tree', tree, '-m', 'x'])}:refs/heads/texts`]);
  };
  const read = f => fs.readFileSync(path.join(tmp, f), 'utf8');
  return { dir, work, tmp, prompts, run, node, received, sendTexts, read, page: () => fs.readFileSync(path.join(work, 'dist/stories.plain.html'), 'utf8'), close: () => fs.rmSync(dir, { recursive: true, force: true }) };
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

/** Something of each source that can be told apart on the page, in the digest and in the memory. */
export const SIGNS = { mail: 'gate hinges', calendar: 'Planting day', drive: 'Greenhouse budget', texts: 'folding chairs', outlook: 'water barrels', outlookcal: 'Board supper', onedrive: 'Harvest plan' };

/** The accounts someone with these sources has, besides the main one. */
export const accountsFor = sources => (microsoft(sources) && google(sources) ? [{ email: 'maria@outlook.com', kind: 'microsoft' }] : []);

/** What the Microsoft 365 connection may give back, in the way of Microsoft's own programs. */
export function fromMicrosoft({ now = Date.now(), me = 'maria@outlook.com', second = false } = {}) {
  const iso = ms => new Date(ms).toISOString(), who = (name, address) => ({ emailAddress: { name, address } }), utc = ms => ({ dateTime: iso(ms).replace('Z', '0000'), timeZone: 'UTC' });
  const mail = (id, subject, words, at) => ({ id: `AAMk${id}`, conversationId: `AAQk${id}`, internetMessageId: `<${id}@seed.example>`, subject, from: who('Lena Ortiz', 'lena@seed.example'), toRecipients: [who('Maria', me)], receivedDateTime: iso(at), bodyPreview: words, webLink: `https://outlook.live.com/owa/?ItemID=AAMk${id}&exvsurl=1`, uri: `mail:///messages/AAMk${id}` });
  const event = (id, subject, hours) => ({ id, subject, start: utc(now + hours * HOUR), end: utc(now + (hours + 1) * HOUR), location: { displayName: 'Town hall' }, organizer: who('Lena Ortiz', 'lena@seed.example'), attendees: [], webLink: `https://outlook.live.com/calendar/item/${id}` });
  const file = (id, name, at) => ({ id, name, webUrl: `https://onedrive.live.com/edit.aspx?resid=${id}`, lastModifiedDateTime: iso(at), lastModifiedBy: { user: { displayName: 'Lena Ortiz', email: 'lena@seed.example' } } });
  return [
    { tool: 'mcp__Microsoft_365__outlook_email_search', input: { afterDateTime: 'x' }, says: { value: [mail('1', `About the ${SIGNS.outlook}`, `How many ${SIGNS.outlook} do you need?`, now - 21 * HOUR), ...(second ? [mail('2', 'More', 'First word from Outlook?', Date.now() + 1000)] : [])] } },
    { tool: 'mcp__Microsoft_365__outlook_calendar_search', input: { afterDateTime: 'x' }, says: { events: [event('E1', SIGNS.outlookcal, 29), ...(second ? [event('E2', 'Outlook tea', 33)] : [])] } },
    { tool: 'mcp__Microsoft_365__sharepoint_search', input: { query: '*' }, says: { results: [file('F1', `${SIGNS.onedrive}.xlsx`, now - 6 * HOUR), ...(second ? [file('F2', 'Plan in OneDrive.docx', Date.now() + 1000)] : [])] } }
  ];
}

/**
 * A first briefing and an update for someone who chose these sources. What was not chosen lies
 * ready as well, and must not be used: not on the page, not in the files the run reads, not in the memory.
 */
export async function practiseWith(person, sources) {
  const shop = workshop({ ...person, sources, calendars: [], accounts: accountsFor(sources) }), { work, tmp, node, run, received, sendTexts } = shop;
  const now = Date.now(), me = person.email, theirs = accountsFor(sources)[0]?.email || me, iso = ms => new Date(ms).toISOString(), out = { sources };
  const need = (yes, what) => { if (!yes) throw new Error(`the practice run with ${sources.join(', ')} failed: ${what}`); };
  const { decryptState } = await import(pathToFileURL(path.join(work, 'src/state-store.mjs')));
  const mail = (id, body, at) => ({ id, messageCount: 1, messages: [{ id: `m${id}`, threadId: id, sender: 'Joan Reyes <joan@farm.example>', toRecipients: [me], subject: SIGNS.mail, snippet: body, plaintextBody: body, date: iso(at), labelIds: ['INBOX'] }] });
  const drive = (id, at, more) => ({ id, title: SIGNS.drive, mimeType: 'application/vnd.google-apps.spreadsheet', modifiedTime: iso(at), lastModifyingUserEmail: 'tomas@seed.example', lastModifyingUserName: 'Tomas Berg', viewUrl: `https://docs.google.com/spreadsheets/d/${id}/edit?usp=drivesdk`, ...more });
  const text = (id, body, at) => ({ id, chat_id: '+15550104477', chat_name: '', handle: '+15550104477', sender_name: 'Rosa Lind', is_from_me: false, date: iso(at), text: body });
  const event = (summary, hours) => ({ summary, status: 'confirmed', start: { dateTime: iso(now + hours * HOUR) }, end: { dateTime: iso(now + (hours + 1) * HOUR) } });
  const only = (what, where) => { for (const id of IDS) need(what.includes(SIGNS[id]) === sources.includes(id), `${SIGNS[id]} ${sources.includes(id) ? 'is missing from' : 'was not chosen but is in'} ${where}`); };
  const words = html => html.replace(/base64,[A-Za-z0-9+/=]+/g, '').replace(/<style>[\s\S]*?<\/style>/g, '');
  const briefFile = path.join(tmp, 'brief.json');
  const lines = () => {
    const sort = shop.read('sort.md'), answer = {}, ids = [...sort.matchAll(/^- ([\w-]+): /gm)].map(m => m[1]);
    const toSort = [...sort.matchAll(/^(s\w+) \| /gm)].map(m => m[1]);
    if (toSort.length) answer[ids[0]] = toSort;
    answer.lines = Object.fromEntries([...sort.matchAll(/^## (s\w+) /gm)].map(m => [m[1], 'Joan asks about the gate and wants to hear which one it should be.']));
    fs.writeFileSync(path.join(tmp, 'sorted.json'), JSON.stringify(answer));
    if (toSort.length || Object.keys(answer.lines).length) node('sort-mail', path.join(tmp, 'sorted.json'));
  };
  const refs = () => Object.values(JSON.parse(shop.read('refs.json')).refs);
  const step = () => { node('merge-narrative', briefFile); run('npm', ['run', '--silent', 'build']); };
  try {
    sendTexts([text(1, `Can you bring the ${SIGNS.texts} on Friday?`, now - 3 * HOUR)]);
    received([{ threads: [mail('t1', `Which ${SIGNS.mail} do you want?`, now - 20 * HOUR)] }, { summary: me, events: [event(SIGNS.calendar, 26)] },
      { asked: "modifiedTime > 'x'", files: [drive('d1', now - 5 * HOUR), drive('old', now - 200 * HOUR, { title: 'Too old' })] }, { asked: "followUp = 'actionitems'", files: [drive('d1', now - 5 * HOUR)] }, ...fromMicrosoft({ now, me: theirs })], {});
    node('save-connector-results', '--fresh');
    out.log = node('run-full-briefing');
    need(!/\bWARN\b/.test(out.log), `it warns: ${out.log.match(/.*WARN.*/)?.[0]}`);
    out.digest = shop.read('threads.md');
    only(out.digest, 'what the run reads');
    need(!out.digest.includes('Too old'), 'an old file is listed');
    if (includes(sources, 'mail')) lines();
    const cited = refs().filter(r => ['email', 'text', 'event', 'file'].includes(r.kind)).map(r => r.ref);
    fs.writeFileSync(briefFile, JSON.stringify({ bottomLine: 'A practice day.', keyPoints: [], otherDevelopments: [], projects: [{ id: 'practice-project', name: 'Practice project', why: 'All of it is practice.', parts: ['practice'], stands: 'Something happened in all of it.', sources: cited, waiting: [], dates: [] }], items: [{ id: 'practice', title: 'Practice', synopsis: 'A story that rests on everything there is.', account: me, status: 'action_required', priority: 3, development: 'Something happened.', action: 'Look at it', memory: 'Practice.', conversationKeys: [], sources: { development: cited }, steps: [{ id: 'look', text: 'Look at it', from: cited[0] }], trail: cited.map(from => ({ from, text: 'did something.' })) }] }));
    step();
    out.page = shop.page();
    only(words(out.page), 'the page');
    need(!/\{\{|undefined|NaN/.test(words(out.page).replace(/<script>[\s\S]*?<\/script>/g, '')), 'the page has a gap');
    node('run-state-update');
    node('save-memory');
    const kept = JSON.stringify(decryptState(fs.readFileSync(path.join(work, 'state.enc'))));
    for (const id of IDS.filter(x => !sources.includes(x))) need(!kept.includes(SIGNS[id]), `${SIGNS[id]} was not chosen but is remembered`);

    // Nothing new, and then something new in each.
    freshStart(shop);
    out.quiet = node('run-full-briefing', '--update');
    need(/NOTHING NEW/.test(out.quiet), 'an update without news was not quiet');
    sendTexts([text(1, `Can you bring the ${SIGNS.texts} on Friday?`, now - 3 * HOUR), text(2, 'Second news by text?', Date.now() + 1000)]);
    received([{ threads: [mail('t1', `Which ${SIGNS.mail} do you want?`, now - 20 * HOUR), mail('t2', 'Second news by mail?', Date.now() + 1000)] }, { summary: me, events: [event(SIGNS.calendar, 26), event('Second news in the calendar', 30)] },
      { asked: "modifiedTime > 'x'", files: [drive('d1', now - 5 * HOUR), drive('d2', Date.now() + 1000, { title: 'Second news in Drive' })] }, ...fromMicrosoft({ now, me: theirs, second: true })], {});
    freshStart(shop);
    node('save-connector-results', '--fresh');
    out.updateLog = node('run-full-briefing', '--update');
    out.update = shop.read('update.md');
    for (const [id, sign] of Object.entries({ mail: 'news by mail', calendar: 'news in the calendar', drive: 'news in Drive', texts: 'news by text', outlook: 'First word from Outlook', outlookcal: 'Outlook tea', onedrive: 'Plan in OneDrive' })) need(out.update.includes(sign) === sources.includes(id), `${id}: the update ${sources.includes(id) ? 'misses' : 'uses'} it`);
    if (includes(sources, 'mail')) lines();
    fs.writeFileSync(briefFile, JSON.stringify({ bottomLine: 'More has come in.', items: [], unaffected: ['practice'] }));
    step();
    out.updated = shop.page();
    need(out.updated.includes('More has come in.'), 'the update did not reach the page');
    node('run-state-update');
    out.saved = node('save-memory');
    need(/saved to claude\/briefing/.test(out.saved), 'the memory was not saved');
    return out;
  } catch (err) {
    err.message = `[${sources}] ${err.message}\n${err.stdout || ''}\n${err.stderr || ''}`;
    throw err;
  } finally { shop.close(); }
}
