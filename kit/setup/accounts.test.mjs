/** One person with several accounts: whose each result is, one conversation across mailboxes, and the setup's checks. */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { copyFor, labelFor } from './new-person.mjs';
import { fromMicrosoft, workshop } from './practice.mjs';

const HOUR = 3600000, now = Date.now(), iso = ms => new Date(ms).toISOString();
const ME = 'maria@gmail.com', FARM = 'maria@farm.example', CLUB = 'maria@club.example', LIVE = 'maria@outlook.com';
const maria = { name: 'Maria', email: ME, timezone: 'America/Chicago', sources: ['mail', 'calendar', 'drive', 'outlook', 'outlookcal'], accounts: [
  { email: FARM, through: 'connection', reads: ['mail', 'drive'] }, { email: CLUB, label: 'Club', through: 'helper', reads: ['mail', 'calendar'] }, { email: LIVE, kind: 'microsoft' }] };
const message = (id, thread, from, to, subject, body, at) => ({ id, threadId: thread, sender: from, toRecipients: [to].flat(), subject, snippet: body, plaintextBody: body, date: iso(at), labelIds: from.includes('maria@') ? ['SENT'] : ['INBOX'] });
const thread = (id, ...messages) => ({ id, messageCount: messages.length, messages });
const gmail = (says, input = { query: 'newer_than:2d' }, server = 'Gmail') => ({ tool: `mcp__${server}__search_threads`, input, says });

/** What a session with these accounts got, in the different ways it could come. */
const mine = thread('a1', message('m1', 'a1', 'Tomas <tomas@seed.example>', ME, 'Clover', 'Do you still want the clover?', now - 9 * HOUR));
const farm = [thread('b1', message('m2', 'b1', 'Joan <joan@seed.example>', FARM, 'Fence quote', 'Should we order the fence?', now - 30 * HOUR)), thread('b2', message('m3', 'b2', FARM, 'ortiz@seed.example', 'Prices', 'Here they are.', now - 5 * HOUR))];

const WAYS = {
  'the call names the account': [gmail({ threads: [mine] }, { query: 'x', account: ME }), gmail({ threads: farm }, { query: 'x', account: FARM })],
  'each account has its own connection': [gmail({ threads: [mine] }), gmail({ threads: farm }, { query: 'x' }, 'Gmail_maria_farm_example')],
  'nothing says it but the mail itself': [gmail({ threads: [mine, ...farm] })]
};
for (const [way, results] of Object.entries(WAYS)) test(`whose mail it is when ${way}`, () => {
  const shop = workshop(maria);
  try {
    shop.received([...results, { summary: ME, events: [] }, ...fromMicrosoft({ now })], {});
    shop.node('save-connector-results', '--fresh');
    const saved = fs.readdirSync(path.join(shop.tmp, 'connector-personal')).map(f => JSON.parse(shop.read(`connector-personal/${f}`)));
    const in_ = email => saved.filter(d => d.sourceAccount === email).flatMap(d => (d.threads ? d.threads.flatMap(t => t.messages) : d.messages)).map(m => m.id).sort();
    assert.deepEqual([in_(ME), in_(FARM), in_(LIVE)], [['m1'], ['m2', 'm3'], ['AAMk1']]);
  } finally { shop.close(); }
});

test('four accounts make one briefing', async () => {
  const shop = workshop(maria), { work, tmp, node, run, received, read } = shop, briefFile = path.join(tmp, 'brief.json');
  try {
    // The club's helper sends a file sealed with the briefing's key. In it, Maria answers what also reached her main mailbox.
    const { branchOf } = await import(pathToFileURL(path.join(work, 'src/mailboxes.mjs')).href), { encryptState } = await import(pathToFileURL(path.join(work, 'src/state-store.mjs')).href);
    const branch = branchOf(CLUB), { memoryKey } = JSON.parse(fs.readFileSync(path.join(work, 'person.json'), 'utf8'));
    const send = (threads, at = now - HOUR / 2) => {
      const file = path.join(tmp, 'box.enc'), ids = f => run('git', ['hash-object', '-w', f]).trim();
      fs.writeFileSync(file, encryptState({ version: 1, email: CLUB, exportedAt: iso(at), threads, events: [{ summary: 'Choir night', status: 'confirmed', start: { dateTime: iso(now + 31 * HOUR) }, end: { dateTime: iso(now + 32 * HOUR) }, attendees: [] }] }, memoryKey));
      fs.writeFileSync(path.join(tmp, 'account.enc'), fs.readFileSync(file));
      const index = { GIT_INDEX_FILE: path.join(tmp, `index-${crypto.randomUUID()}`) };
      run('git', ['update-index', '--add', '--cacheinfo', `100644,${ids(file)},account.enc`], index);
      run('git', ['push', '-q', '--force', 'origin', `${run('git', ['commit-tree', run('git', ['write-tree'], index).trim(), '-m', 'x']).trim()}:refs/heads/${branch}`]);
    };
    const own = (m, more) => ({ id: m.id, threadId: m.threadId, from: m.sender, to: m.toRecipients.join(', '), subject: m.subject, date: m.date, body: m.plaintextBody, snippet: m.snippet, labelIds: m.labelIds, attachments: [], ...more });
    const ask = message('m4', 'c1', 'Rosa Lind <rosa@choir.example>', [CLUB, ME], 'Concert hall', 'Can we book the hall for May?', now - 20 * HOUR);
    send([{ id: 'c1', messages: [own({ ...ask, id: 'k1' }, { messageId: '<hall@choir.example>' }), own(message('k2', 'c1', CLUB, 'rosa@choir.example', 'Re: Concert hall', 'Yes, book it.', now - 10 * HOUR), { messageId: '<yes@club.example>', inReplyTo: '<hall@choir.example>', references: '<hall@choir.example>' })] }]);
    const results = [gmail({ threads: [mine, ...farm, thread('a4', { ...ask, id: 'm9', threadId: 'a4' })] }), { summary: ME, events: [] }, { asked: "modifiedTime > 'x'", files: [] }, ...fromMicrosoft({ now }).slice(0, 2)];
    received(results, {});
    node('save-connector-results', '--fresh');
    const log = node('run-full-briefing');
    for (const [email, n] of [[ME, 2], [FARM, 2], [CLUB, 2], [LIVE, 1]]) assert.match(log, new RegExp(`${email}: ${n} messages`), log);
    const digest = read('threads.md'), hall = digest.slice(digest.indexOf('Concert hall'));
    assert.match(hall.slice(0, 1200), /Yes, book it\./, 'an answer from another mailbox is seen');
    const rows = JSON.parse(fs.readFileSync(path.join(work, 'briefing.json'), 'utf8')).sections.mail.rows;
    assert.equal(rows.filter(r => r.s === 'Concert hall').length, 1);
    assert.equal(rows.find(r => r.s === 'Concert hall').w, 0, 'and it no longer wants one');
    fs.writeFileSync(path.join(tmp, 'sorted.json'), '{}');
    const refs = Object.values(JSON.parse(read('refs.json')).refs), fence = refs.find(r => r.subject === 'Fence quote');
    fs.writeFileSync(briefFile, JSON.stringify({ bottomLine: 'The fence waits.', keyPoints: [], otherDevelopments: [], items: [{ id: 'fence', title: 'Fence', synopsis: 'Joan waits for a yes or no on the fence.', account: FARM, status: 'action_required', priority: 4, development: 'Joan asks whether to order the fence.', action: 'Say yes or no', memory: 'Joan asked.', conversationKeys: [fence.thread], sources: { development: [fence.ref] }, steps: [{ id: 'answer', text: 'Say yes or no', from: fence.ref }] }] }));
    node('merge-narrative', briefFile); run('npm', ['run', '--silent', 'build']);
    const page = shop.page(), data = JSON.parse(page.match(/id="briefing-data">([\s\S]*?)<\/script>/)[1]), shown = page.replace(/<(script|style)[\s\S]*?<\/\1>/g, '');
    const row = s => data.rows.find(r => r[4] === s);
    assert.deepEqual([row('Clover')[10], row('Clover')[11]], ['Personal', '']);
    assert.equal(row('Fence quote')[10], 'Farm'); assert.match(decodeURIComponent(row('Fence quote')[11]), /maria@farm\.example[\s\S]*#(all|inbox)\/b1/);
    assert.equal(row('Concert hall')[10], 'Club');
    assert.equal(row('About the water barrels')[10], 'Outlook'); assert.match(row('About the water barrels')[11], /^https:\/\/outlook\.live\.com\//); assert.equal(row('About the water barrels')[12], 1);
    assert.deepEqual(data.calendar.calendars.filter(c => c[2]).map(c => c[1]).sort(), ['Club', 'Outlook'], 'calendars from elsewhere can only be looked at');
    assert.ok(data.calendar.google);
    assert.match(shown, /Read for this briefing: 4 mailboxes, your calendar and the list of your files/);
    assert.match(shown, /<span class="acct other">Farm<\/span>/, 'the story says which account it is from');
    assert.doesNotMatch(shown, /could not be read|Newer mail is not here/);

    // An hour later the club sends mail that was written before the briefing. It is news all the same.
    node('run-state-update'); node('save-memory');
    send([{ id: 'c9', messages: [own(message('k9', 'c9', 'Rosa Lind <rosa@choir.example>', CLUB, 'Late post', 'Who brings the piano?', now - 20 * 60000), { messageId: '<piano@choir.example>' })] }], Date.now() + 1000);
    node('run-full-briefing', '--update');
    assert.match(read('update.md'), /Who brings the piano\?/);
    // And one that has stopped sending is said on the page.
    send([], now - 9 * HOUR);
    assert.match(node('run-full-briefing'), /WARN maria@club\.example: the helper there last sent mail/);
    run('git', ['push', '-q', 'origin', `:refs/heads/${branch}`]);
    assert.match(node('run-full-briefing'), /WARN maria@club\.example: the helper there has not sent anything yet/);
    const check = (() => { try { return node('check'); } catch (err) { return err.stdout; } })();
    assert.match(check, /maria@club\.example[^\n]*has not sent/);
  } catch (err) { err.message += `\n${err.stderr || ''}`; throw err; } finally { shop.close(); }
});

test('a form of Microsoft’s that this does not know is said, not passed over', async () => {
  const shop = workshop({ ...maria, email: LIVE, accounts: [], sources: ['outlook', 'outlookcal'] });
  try {
    const { fromMicrosoft: read, moment } = await import(pathToFileURL(path.join(shop.work, 'src/microsoft.mjs')).href);
    const tool = 'outlook_email_search', of = says => read({ tool, texts: [typeof says === 'string' ? says : JSON.stringify(says)], me: LIVE });
    assert.equal(of('Subject: Hello | From: Joan').unknown, true);
    for (const none of ['', '{"value":[]}', 'No emails found.', { count: 0 }]) assert.deepEqual([of(none).unknown, of(none).count], [undefined, 0], JSON.stringify(none));
    // The same mail in other words, and inside a text inside the answer.
    const one = { messageId: 'x', subject: 'Hi', sender: 'Joan <joan@seed.example>', receivedAt: '2027-01-02T10:00:00', body: { contentType: 'html', content: '<p>One &amp; two</p><script>x()</script>' } };
    for (const says of [{ data: { items: [one] } }, [{ type: 'text', text: JSON.stringify({ emails: [one] }) }], JSON.stringify(one)]) { const [m] = of(says).data.messages; assert.deepEqual([m.subject, m.from, m.date, m.body.trim()], ['Hi', 'Joan <joan@seed.example>', '2027-01-02T10:00:00.000Z', 'One & two']); }
    assert.equal(moment('2027-07-01T09:00:00.0000000', 'Pacific Standard Time'), '2027-07-01T16:00:00.000Z');
    assert.equal(moment('2027-01-05T09:00:00', 'Nowhere'), '2027-01-05T15:00:00.000Z', 'an unknown zone counts as their own');
    assert.equal(read({ tool: 'chat_message_search', texts: ['{}'], me: LIVE }), null);
    shop.received([{ tool: `mcp__Microsoft_365__${tool}`, input: {}, says: 'Subject: Hello | From: Joan' }], {});
    // Its warnings go beside the log.
    const { spawnSync } = await import('node:child_process');
    const said = spawnSync(process.execPath, ['src/save-connector-results.mjs', '--fresh'], { cwd: shop.work, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: path.dirname(shop.work) } });
    assert.match(said.stderr, /WARN 1 answers from Outlook email came in a form this does not know\. Write them down by hand/);
  } finally { shop.close(); }
});

test('the page with the steps names every account, and holds no key of the briefing', async () => {
  const shop = workshop({ ...maria, accounts: [{ email: CLUB, label: 'Club', through: 'helper', reads: ['mail', 'calendar'] }, { email: FARM, reads: [] }, { email: LIVE, kind: 'microsoft' }] });
  try {
    const { accountsPage } = await import(pathToFileURL(path.join(shop.work, 'src/helper/page.mjs')).href), { memoryKey } = JSON.parse(fs.readFileSync(path.join(shop.work, 'person.json'), 'utf8'));
    const helpers = [{ email: CLUB, label: 'Club', reads: ['mail', 'calendar'] }], page = accountsPage({ helpers, calendars: [FARM], main: ME, repo: 'maria/daily-briefing' });
    assert.match(page, /Part 1 of 3[\s\S]*Make a key[\s\S]*Part 2 of 3[\s\S]*Connect maria@club\.example[\s\S]*It also takes the events of its calendar[\s\S]*Part 3 of 3[\s\S]*Share the calendar of maria@farm\.example[\s\S]*Make changes to events/);
    assert.ok(!page.includes(memoryKey)); assert.doesNotMatch(page, /undefined|\{\{|__\w+__/);
    const sharing = accountsPage({ helpers: [], calendars: [FARM], main: ME, repo: 'maria/daily-briefing' });
    assert.match(sharing, /Part 1 of 1/); assert.doesNotMatch(sharing, /Make a key|Is this safe/);
  } finally { shop.close(); }
});

test('the setup takes no accounts that cannot work, and names the rest', () => {
  const at = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'briefing-accounts-')), 'copy');
  const says = (accounts, words, more = {}) => assert.throws(() => copyFor(at, { ...maria, ...more, accounts }), words);
  const live = { email: LIVE, kind: 'microsoft' };
  says([], /must name the Microsoft account/);
  says([live, { email: 'x@outlook.com', kind: 'microsoft' }], /Only one Microsoft/);
  says([live, { email: ME.toUpperCase() }], /is there twice, or is the main one/);
  says([live, { email: 'nonsense' }], /is not an address/);
  says([live, { email: FARM, through: 'forwarding' }], /connection or a helper/);
  says([live, { email: FARM, reads: ['texts'] }], /was not chosen/);
  says([live, { email: FARM, label: '<b>' }], /label/);
  says([{ ...live, through: 'helper' }], /helper is for Google/);
  says([live], /nothing from Microsoft was chosen/, { sources: ['mail'] });
  says([live], /is the main one: give it as "email"/, { sources: ['outlook'] });
  copyFor(at, { ...maria, accounts: [live, { email: FARM }, { email: 'maria@farm.example.org', reads: [] }, { email: 'office@farm.example' }] });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(at, 'person.json'), 'utf8')).accounts, [
    { email: LIVE, label: 'Outlook', kind: 'microsoft' }, { email: FARM, label: 'Farm', through: 'connection', reads: ['mail'] },
    { email: 'maria@farm.example.org', label: 'Example', through: 'connection', reads: [] }, { email: 'office@farm.example', label: 'office@farm.example', through: 'connection', reads: ['mail'] }]);
  assert.equal(labelFor('a@mail.greenfield.co.uk'), 'Greenfield');
  fs.rmSync(path.dirname(at), { recursive: true, force: true });
});
