/**
 * Save what the connections to Google and Microsoft returned in this session to the
 * folders the gather step reads, exactly as it came.
 *
 * Only an agent session can call the connectors, and their results reach it as
 * text. Copying them out by hand cost more than reading them and could garble a
 * message. The session keeps its own record of every result, so they are taken
 * from there: this session's, from the last two hours, and nothing else.
 *
 * With several mailboxes it also says whose each result is: by the account that was asked for,
 * or else by whom the mail in it was sent to and from.
 *
 * Usage: node src/save-connector-results.mjs [--fresh]   --fresh empties the folders first
 */
import './trouble.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHOICES_FILE } from './buckets.mjs';
import { addressesIn, canonAddress } from './continuity.mjs';
import { fromMicrosoft } from './microsoft.mjs';
import { accounts, chose, outlookAccount, person, reads } from './person.mjs';

const MAIL = process.env.CONNECTOR_MESSAGES_FILE || '/tmp/connector-personal';
const CALENDAR = process.env.CONNECTOR_EVENTS_FILE || '/tmp/connector-calendar';
const DRIVE = process.env.CONNECTOR_DRIVE_FILE || '/tmp/connector-drive';
const FOLDER = { mail: MAIL, calendar: CALENDAR, drive: DRIVE };
const HOURS = 2;
const CHOICE = { mail: 'mail', calendar: 'calendar', drive: 'drive' }; // of what comes from Google
const isMicrosoft = server => /microsoft|office_?365|\bm365|outlook/i.test(server);

/** What a result is, by its shape: { name, dir } or null if it is something else. `asked` is what was asked, if it was a search in Drive. */
export function classify(text, id = '', asked) {
  if (!/^\s*\{/.test(text)) return null;
  let d;
  try { d = JSON.parse(text); } catch { return null; }
  // An empty answer from Drive is just {}.
  if (asked && (Array.isArray(d.files) || !Object.keys(d).length)) return { dir: 'drive', name: `files-${id.replace(/\W/g, '').slice(-16)}`, data: { asked: String(asked.query || ''), files: d.files || [] } };
  if (Array.isArray(d.events) && d.summary) return { dir: 'calendar', name: `calendar-${String(d.summary).replace(/\W+/g, '-')}` };
  if (Array.isArray(d.messages) && d.id && d.messages.every(m => m.threadId)) return { dir: 'mail', name: `thread-${d.id}`, size: d.messages.length };
  if (Array.isArray(d.threads) && d.threads.every(t => t.id && Array.isArray(t.messages))) return { dir: 'mail', name: `search-${id.replace(/\W/g, '').slice(-16)}` };
  return null;
}

/**
 * What `db_list` said about the page's own store, where {{NAME}}'s choices are kept:
 * { state, docs }, or null if it is about something else or cannot be read.
 */
export function choicesIn(text) {
  if (/not_declared/.test(text)) return { state: 'off', docs: {} };
  const docs = {};
  for (const line of text.split('\n')) {
    if (!line.startsWith('{') || !line.includes('"data"')) continue;
    try { const d = JSON.parse(line); if (d.id && d.data && typeof d.data === 'object') docs[d.id] = d.data; } catch { /* not a line of it */ }
  }
  return Object.keys(docs).length ? { state: 'ok', docs } : /"docs"\s*:\s*\[\s*\]|"count"\s*:\s*0/.test(text) ? { state: 'new', docs } : null;
}

/** Every tool result in a session record, with what was asked. The long ones are read from the file they were moved to. */
export function resultsIn(jsonl, readFile) {
  const out = [], asked = new Map();
  for (const line of jsonl.split('\n')) {
    if (!/tool_result|"tool_use"/.test(line)) continue;
    let r;
    try { r = JSON.parse(line); } catch { continue; }
    if (!Array.isArray(r.message?.content)) continue;
    for (const b of r.message.content) {
      if (b?.type === 'tool_use') { const [, server, tool] = String(b.name).match(/^mcp__(.+?)__(.+)$/) || []; if (server) asked.set(b.id, { server, tool, input: b.input || {} }); }
      if (b?.type !== 'tool_result') continue;
      const call = asked.get(b.tool_use_id) || {}, texts = Array.isArray(b.content) ? b.content.filter(x => x.type === 'text').map(x => x.text) : [String(b.content || '')];
      const text = texts.join(call.tool === 'db_list' ? '\n' : '');
      const moved = text.match(/saved to:? (\/\S+?\/tool-results\/[\w.-]+?\.(?:txt|json))/), whole = moved && readFile(moved[1]);
      out.push({
        id: b.tool_use_id || '', at: Date.parse(r.timestamp) || 0, text: whole || text, texts: whole ? [whole] : texts, failed: b.is_error === true, ...call,
        store: call.tool === 'db_list' ? call.input : undefined, drive: /drive/i.test(call.server || '') && call.tool === 'search_files' ? call.input : undefined
      });
    }
  }
  return out;
}

/** The account a search was made in, if the call itself says so. */
export function askedFor({ server = '', input = {} }, theirs) {
  const plain = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_');
  const named = Object.entries(input).filter(([k]) => /account|mailbox|user|profile|as$/i.test(k)).map(([, v]) => String(v).toLowerCase());
  return theirs.find(a => named.includes(a.email.toLowerCase())) || theirs.find(a => plain(server).includes(plain(a.email)));
}

/**
 * Whose a conversation is, going by the mail itself: { email, sent }. An account that wrote in it
 * (`sent`), or else the one that most of it was sent to. '' if none of theirs is in it.
 */
export function ownerOf(thread, theirs) {
  const votes = new Map(), wrote = [];
  const count = address => { const a = theirs.find(x => canonAddress(x.email) === address); if (a) votes.set(a.email, (votes.get(a.email) || 0) + 1); return a; };
  for (const m of thread.messages || []) {
    if ((m.labelIds || []).includes('SENT')) for (const x of addressesIn(m.sender || m.from)) { const a = count(x); if (a) wrote.push(a.email); }
    for (const x of addressesIn([m.toRecipients, m.ccRecipients].flat().join())) count(x);
  }
  return { email: wrote[0] || mostOf(votes) || '', sent: wrote.length > 0 };
}
const mostOf = votes => [...votes].sort((a, b) => b[1] - a[1])[0]?.[0];

function main() {
  const recordOf = dir => path.join(os.homedir(), '.claude/projects', dir.replace(/[^A-Za-z0-9]/g, '-'));
  let started = process.cwd();
  while (!fs.existsSync(recordOf(started)) && started !== path.dirname(started)) started = path.dirname(started);
  const root = recordOf(started);
  const since = Date.now() - HOURS * 3600000;
  if (process.argv.includes('--fresh')) for (const d of Object.values(FOLDER)) fs.rmSync(d, { recursive: true, force: true });
  for (const d of Object.values(FOLDER)) fs.mkdirSync(d, { recursive: true });
  let files = [];
  try {
    files = fs.readdirSync(root, { recursive: true }).filter(f => f.endsWith('.jsonl')).map(f => path.join(root, f)).filter(f => fs.statSync(f).mtimeMs > since);
  } catch { /* reported below */ }
  const readFile = f => { try { return path.resolve(f).startsWith(root) ? fs.readFileSync(f, 'utf8') : ''; } catch { return ''; } };
  const saved = { mail: 0, calendar: 0, drive: 0 }, from = new Map(), unknown = {};
  const came = (what, email) => { saved[what]++; from.set(`${what}:${email}`, (from.get(`${what}:${email}`) || 0) + 1); };
  const write = (what, name, data) => fs.writeFileSync(path.join(FOLDER[what], `${name}.json`), typeof data === 'string' ? data : JSON.stringify(data));
  const short = id => id.replace(/\W/g, '').slice(-16);
  // Google accounts that are read through the connection. With one, everything is from there.
  const theirs = accounts.filter(a => a.kind === 'google' && a.through === 'connection'), several = theirs.length > 1;
  let choices = null;
  const results = files.flatMap(f => resultsIn(fs.readFileSync(f, 'utf8'), readFile)).filter(x => x.at > since).sort((a, b) => a.at - b.at);

  const ways = new Map(), mail = [];
  for (const r of results) {
    if (r.store) {
      if (r.store.collection === 'choices' && (!person.page?.slug || String(r.store.slug).includes(person.page.slug))) choices = choicesIn(r.text) || choices;
      continue;
    }
    if (isMicrosoft(r.server || '')) {
      const got = outlookAccount && !r.failed && fromMicrosoft({ tool: r.tool, input: r.input, texts: r.texts, me: outlookAccount.email });
      if (!got || !outlookAccount.reads.includes(got.dir)) continue;
      if (got.unknown) { unknown[got.dir] = (unknown[got.dir] || 0) + 1; continue; }
      write(got.dir, `microsoft-${short(r.id)}`, got.data);
      came(got.dir, outlookAccount.email);
      continue;
    }
    const what = classify(r.text, r.id, r.drive);
    if (!what || !chose(CHOICE[what.dir])) continue; // what was not chosen is not used, however it got here
    if (!several || what.dir === 'calendar') { write(what.dir, what.name, what.data || r.text); came(what.dir, theirs[0].email); continue; }
    const said = askedFor(r, theirs);
    if (what.dir === 'drive') { const a = said || theirs[0]; write('drive', what.name, { ...what.data, account: a.email }); came('drive', a.email); continue; }
    // Not every tool says which mailbox it looked in. What came the same way belongs together.
    const way = JSON.stringify([r.server, Object.entries(r.input || {}).filter(([k]) => /account|mailbox|user|profile|as$/i.test(k))]), data = JSON.parse(r.text);
    const threads = data.threads || [data];
    ways.set(way, [...(ways.get(way) || []), ...threads.map(t => ownerOf(t, theirs)).filter(o => o.email)]);
    mail.push({ what, data, said, way });
  }
  for (const { what, data, said, way } of mail) {
    const owners = ways.get(way), count = new Map();
    for (const o of owners) count.set(o.email, (count.get(o.email) || 0) + 1);
    // Nearly all of it is one mailbox's, and only that one wrote: then this way of asking leads there, and the
    // rest are copies it was sent. Otherwise it answers for all of them at once.
    const top = mostOf(count) || theirs[0].email, alone = (count.get(top) || 0) >= owners.length * 0.85 && !owners.some(o => o.sent && o.email !== top);
    const whose = t => said?.email || (alone && top) || ownerOf(t, theirs).email || top;
    const parts = new Map();
    for (const t of data.threads || [data]) { const email = whose(t); parts.set(email, [...(parts.get(email) || []), t]); }
    for (const [email, threads] of parts) {
      write('mail', `${what.name}-${theirs.findIndex(a => a.email === email)}`, { ...(data.threads ? { threads } : threads[0]), sourceAccount: email });
      came('mail', email);
    }
  }
  console.log(`Saved ${saved.mail} mail and ${saved.calendar} calendar results${reads('drive') ? `, and ${saved.drive} lists of files` : ''}`);
  if (choices) {
    fs.mkdirSync(path.dirname(CHOICES_FILE), { recursive: true });
    fs.writeFileSync(CHOICES_FILE, JSON.stringify(choices));
    console.log({ ok: 'The choices made on the page are saved too.', new: 'Nothing has been chosen on the page yet.', off: 'WARN the page has no store for choices.' }[choices.state]);
  } else if (person.page?.slug) console.warn('WARN the choices made on the page were not read (db_list, collection "choices").');
  const NAMES = { google: { mail: 'Gmail', calendar: 'Google Calendar', drive: 'Google Drive' }, microsoft: { mail: 'Outlook email', calendar: 'the Outlook calendar', drive: 'OneDrive' } };
  for (const a of accounts.filter(x => x.through === 'connection')) for (const what of a.reads) {
    if (from.has(`${what}:${a.email}`)) continue;
    const name = `${NAMES[a.kind][what]}${accounts.length > 1 ? ` for ${a.email}` : ''}`;
    if (a.kind === 'microsoft' && unknown[what]) console.warn(`WARN ${unknown[what]} answers from ${name} came in a form this does not know. Write them down by hand: prompts/routine-prompt.md, "By hand".`);
    else if (what === 'mail') console.warn(`WARN no ${name === 'Gmail' ? 'Gmail' : name} results were found in this session. See prompts/routine-prompt.md, Step 1.`);
    else console.warn(`WARN no results from ${name} were found in this session. See prompts/routine-prompt.md, Step 1.`);
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main();
