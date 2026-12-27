/**
 * Save what the Gmail and Calendar connectors returned in this session to the
 * folders the gather step reads, exactly as it came.
 *
 * Only an agent session can call the connectors, and their results reach it as
 * text. Copying them out by hand cost more than reading them and could garble a
 * message. The session keeps its own record of every result, so they are taken
 * from there: this session's, from the last two hours, and nothing else.
 *
 * Usage: node src/save-connector-results.mjs [--fresh]   --fresh empties the folders first
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MAIL = process.env.CONNECTOR_MESSAGES_FILE || '/tmp/connector-personal';
const CALENDAR = process.env.CONNECTOR_EVENTS_FILE || '/tmp/connector-calendar';
const HOURS = 2;

/** What a result is, by its shape: { name, dir } or null if it is something else. */
export function classify(text, id = '') {
  if (!/^\s*\{/.test(text)) return null;
  let d;
  try { d = JSON.parse(text); } catch { return null; }
  if (Array.isArray(d.events) && d.summary) return { dir: 'calendar', name: `calendar-${String(d.summary).replace(/\W+/g, '-')}` };
  if (Array.isArray(d.messages) && d.id && d.messages.every(m => m.threadId)) return { dir: 'mail', name: `thread-${d.id}`, size: d.messages.length };
  if (Array.isArray(d.threads) && d.threads.every(t => t.id && Array.isArray(t.messages))) return { dir: 'mail', name: `search-${id.replace(/\W/g, '').slice(-16)}` };
  return null;
}

/** Every tool result in a session record, the long ones read from the file they were moved to. */
export function resultsIn(jsonl, readFile) {
  const out = [];
  for (const line of jsonl.split('\n')) {
    if (!line.includes('tool_result')) continue;
    let r;
    try { r = JSON.parse(line); } catch { continue; }
    if (!Array.isArray(r.message?.content)) continue;
    for (const b of r.message.content) {
      if (b?.type !== 'tool_result') continue;
      const text = Array.isArray(b.content) ? b.content.filter(x => x.type === 'text').map(x => x.text).join('') : String(b.content || '');
      const moved = text.match(/saved to:? (\/\S+?\/tool-results\/[\w.-]+?\.(?:txt|json))/);
      out.push({ id: b.tool_use_id || '', at: Date.parse(r.timestamp) || 0, text: (moved && readFile(moved[1])) || text });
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
  if (process.argv.includes('--fresh')) for (const d of [MAIL, CALENDAR]) fs.rmSync(d, { recursive: true, force: true });
  for (const d of [MAIL, CALENDAR]) fs.mkdirSync(d, { recursive: true });
  let files = [];
  try {
    files = fs.readdirSync(root, { recursive: true }).filter(f => f.endsWith('.jsonl')).map(f => path.join(root, f)).filter(f => fs.statSync(f).mtimeMs > since);
  } catch { /* reported below */ }
  const readFile = f => { try { return path.resolve(f).startsWith(root) ? fs.readFileSync(f, 'utf8') : ''; } catch { return ''; } };
  const saved = { mail: 0, calendar: 0 };
  for (const r of files.flatMap(f => resultsIn(fs.readFileSync(f, 'utf8'), readFile)).filter(x => x.at > since).sort((a, b) => a.at - b.at)) {
    const what = classify(r.text, r.id);
    if (!what) continue;
    fs.writeFileSync(path.join(what.dir === 'mail' ? MAIL : CALENDAR, `${what.name}.json`), r.text);
    saved[what.dir]++;
  }
  console.log(`Saved ${saved.mail} mail and ${saved.calendar} calendar results to ${MAIL} and ${CALENDAR}`);
  if (!saved.mail) console.warn('WARN no Gmail results were found in this session. Save them by hand; see prompts/routine-prompt.md, Step 1.');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main();
