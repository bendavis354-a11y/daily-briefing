/**
 * Save what the Gmail, Calendar and Drive connectors returned in this session to the
 * folders the gather step reads, exactly as it came.
 *
 * Only an agent session can call the connectors, and their results reach it as
 * text. Copying them out by hand cost more than reading them and could garble a
 * message. The session keeps its own record of every result, so they are taken
 * from there: this session's, from the last two hours, and nothing else.
 *
 * Usage: node src/save-connector-results.mjs [--fresh]   --fresh empties the folders first
 */
import './trouble.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHOICES_FILE } from './buckets.mjs';
import { person, reads } from './person.mjs';

const MAIL = process.env.CONNECTOR_MESSAGES_FILE || '/tmp/connector-personal';
const CALENDAR = process.env.CONNECTOR_EVENTS_FILE || '/tmp/connector-calendar';
const DRIVE = process.env.CONNECTOR_DRIVE_FILE || '/tmp/connector-drive';
const FOLDER = { mail: MAIL, calendar: CALENDAR, drive: DRIVE };
const HOURS = 2;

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

/** Every tool result in a session record, the long ones read from the file they were moved to. */
export function resultsIn(jsonl, readFile) {
  const out = [], asked = new Map(), drive = new Map();
  for (const line of jsonl.split('\n')) {
    if (!/tool_result|db_list|search_files/.test(line)) continue;
    let r;
    try { r = JSON.parse(line); } catch { continue; }
    if (!Array.isArray(r.message?.content)) continue;
    for (const b of r.message.content) {
      if (b?.type === 'tool_use' && /db_list$/.test(b.name)) asked.set(b.id, b.input);
      if (b?.type === 'tool_use' && /drive.*__search_files$/i.test(b.name)) drive.set(b.id, b.input || {});
      if (b?.type !== 'tool_result') continue;
      const text = Array.isArray(b.content) ? b.content.filter(x => x.type === 'text').map(x => x.text).join(asked.has(b.tool_use_id) ? '\n' : '') : String(b.content || '');
      const moved = text.match(/saved to:? (\/\S+?\/tool-results\/[\w.-]+?\.(?:txt|json))/);
      out.push({ id: b.tool_use_id || '', at: Date.parse(r.timestamp) || 0, text: (moved && readFile(moved[1])) || text, store: asked.get(b.tool_use_id), drive: drive.get(b.tool_use_id) });
    }
  }
  return out;
}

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
  const saved = { mail: 0, calendar: 0, drive: 0 };
  let choices = null;
  for (const r of files.flatMap(f => resultsIn(fs.readFileSync(f, 'utf8'), readFile)).filter(x => x.at > since).sort((a, b) => a.at - b.at)) {
    if (r.store) {
      if (r.store.collection === 'choices' && (!person.page?.slug || String(r.store.slug).includes(person.page.slug))) choices = choicesIn(r.text) || choices;
      continue;
    }
    const what = classify(r.text, r.id, r.drive);
    if (!what || !reads(what.dir)) continue; // what was not chosen is not used, however it got here
    fs.writeFileSync(path.join(FOLDER[what.dir], `${what.name}.json`), what.data ? JSON.stringify(what.data) : r.text);
    saved[what.dir]++;
  }
  console.log(`Saved ${saved.mail} mail and ${saved.calendar} calendar results${reads('drive') ? `, and ${saved.drive} from Drive` : ''}`);
  if (choices) {
    fs.mkdirSync(path.dirname(CHOICES_FILE), { recursive: true });
    fs.writeFileSync(CHOICES_FILE, JSON.stringify(choices));
    console.log({ ok: 'The choices made on the page are saved too.', new: 'Nothing has been chosen on the page yet.', off: 'WARN the page has no store for choices.' }[choices.state]);
  } else if (person.page?.slug) console.warn('WARN the choices made on the page were not read (db_list, collection "choices").');
  for (const [id, name] of [['calendar', 'Google Calendar'], ['drive', 'Google Drive']]) if (reads(id) && !saved[id]) console.warn(`WARN no results from ${name} were found in this session. See prompts/routine-prompt.md, Step 1.`);
  if (reads('mail') && !saved.mail) console.warn('WARN no Gmail results were found in this session. Save them by hand; see prompts/routine-prompt.md, Step 1.');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main();
