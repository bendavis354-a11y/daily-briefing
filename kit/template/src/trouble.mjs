/**
 * Notes what went wrong in a run, so that it can be reported to whoever makes this briefing.
 *
 * Every script imports this file first. If one crashes, it writes down which script, where in
 * it and what kind of error. Never what was being read: words from an error message are kept
 * only if they look like code. The page shows the note with a button that sends it, and
 * {{NAME}} sees every word before it goes.
 *
 *   node src/trouble.mjs                 what was noted in this run, and the link to report it
 *   node src/trouble.mjs page-not-published    note something only the agent can see (CODES)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const FILE = '/tmp/briefing-trouble.json';
const KIT = '{{KIT}}';
/** What an agent may note. A fixed list, so that nothing from the mail can slip in. */
export const CODES = {
  'mail-not-read': 'Gmail could not be read',
  'calendar-not-read': 'The calendar could not be read',
  'drive-not-read': 'Google Drive could not be read',
  'microsoft-not-read': 'Outlook or OneDrive could not be read',
  'account-not-read': 'A further account could not be reached',
  'texts-not-opened': 'The texts from the Mac could not be opened',
  'choices-not-read': 'The choices made on the page could not be read',
  'choices-off': 'The page cannot save choices',
  'page-not-published': 'The page could not be published',
  'memory-not-saved': 'The memory could not be saved',
  'update-failed': 'A new version did not pass its practice run',
  'went-back': 'A new version failed and was taken back',
  'brief-not-accepted': 'The brief was refused again and again'
};

const read = (file, otherwise) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return otherwise; } };
const version = () => read(new URL('../kit.json', import.meta.url), {}).version ?? 0;
export const noted = () => read(FILE, []);

/** An error's words, without anything that could have come from someone's mail. */
export function scrub(message) {
  return String(message || '').split('\n')[0]
    .replace(/(["'`])(.*?)\1/g, (all, q, inside) => (/^[a-z_$][\w$]*(?:[A-Z.][\w$]*)*$/.test(inside) && inside.length < 30 ? all : `${q}…${q}`))
    .replace(/\S*[@/\\]\S*/g, '…').replace(/\d{3,}/g, '…')
    .replace(/[^\x20-\x7e…]+/g, '…').slice(0, 140);
}

/** Where in our own files it happened: "render-stories.mjs:120". */
const place = stack => [...String(stack || '').matchAll(/\/(?:src\/)?([\w-]+\.mjs):(\d+)/g)].slice(0, 3).map(m => `${m[1]}:${m[2]}`).join(' < ');

export function note(entry) {
  const list = noted(), was = list.find(x => x.what === entry.what && x.where === entry.where);
  if (was) was.times = (was.times || 1) + 1; else list.push({ version: version(), ...entry });
  try { fs.writeFileSync(FILE, JSON.stringify(list.slice(-12))); } catch { /* the run matters more */ }
}

/** Only errors JavaScript itself raises have a wording that is safe to keep after scrubbing. */
const words = err => (/^(?:Type|Reference|Range|Syntax)Error$/.test(err?.name) && !/JSON|token/i.test(err.message) ? scrub(err.message) : '');
export const describe = err => `${err?.name || 'Error'}${err?.code ? ` ${String(err.code).slice(0, 40)}` : ''}${words(err) ? `: ${words(err)}` : ''}`;

export const lines = (list = noted()) => list.map(t => `- ${t.where ? `${t.where} ` : ''}${t.what}${t.times ? ` (${t.times} times)` : ''} [version ${t.version}]`);

/** A new entry in the kit's public list of problems, filled in. A person still has to send it. */
export function reportLink(list = noted()) {
  const body = `What I noticed:\n\n\n---\nNoted by the briefing. Nothing from any mail is in here.\n${lines(list).join('\n') || `- nothing [version ${version()}]`}`;
  return `https://github.com/${KIT}/issues/new?title=${encodeURIComponent(`Problem: ${(list.at(-1)?.what || 'something is wrong').slice(0, 80)}`)}&body=${encodeURIComponent(body)}`;
}

const script = path.basename(process.argv[1] || '');
process.on('uncaughtExceptionMonitor', err => {
  note({ where: place(err?.stack) || script, what: describe(err) });
  console.error(`\nNOTED for a report. If this cannot be mended, {{NAME}} can report it here: ${reportLink()}`);
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const code = process.argv[2];
  if (code && !CODES[code]) { console.error(`Not a problem this knows. One of: ${Object.keys(CODES).join(', ')}`); process.exit(1); }
  if (code) note({ where: '', what: CODES[code] });
  console.log(noted().length ? `${lines().join('\n')}\nTo report it: ${reportLink()}` : 'Nothing went wrong in this run.');
}
