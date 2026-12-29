/**
 * Is everything about this briefing in order? For whoever sets it up or mends it.
 *
 *   node src/check.mjs
 *
 * One line for each thing: OK, TO DO (the setup has not got there yet), FIX (with what to
 * do) or UNKNOWN. It changes nothing and shows nothing from the mail. The scheduled task,
 * the connections and the page itself can only be looked up with Claude's own tools: see
 * prompts/help.md.
 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { HEALTH_FILE, isPublic, repository } from './health.mjs';
import { loadImessageExport } from './imessage-store.mjs';
import { loadBoxes } from './mailboxes.mjs';
import { namesMissing } from './names.mjs';
import { accounts, person, reads, sources, version } from './person.mjs';
import { SOURCES } from './sources.mjs';
import { STATE_BRANCH, STATE_FILE, decryptState } from './state-store.mjs';
import { clockAt, localDate, longDay } from './when.mjs';

const git = (...args) => execFileSync('git', args, { stdio: 'pipe', maxBuffer: 64 * 1024 * 1024 });
const said = err => (err.stderr?.toString() || err.message || '').trim().split('\n').at(-1);
const when = iso => { const ms = Date.parse(iso); return `${longDay(localDate(ms))} at ${clockAt(ms)}`; };

/** What the last finished run says about itself, as lines. */
export function judge(health, now = new Date()) {
  if (!health) return [['TO DO', 'No run has finished yet.']];
  const lines = [], hours = (now - Date.parse(health.finishedAt)) / 3600000;
  lines.push(hours < 30
    ? ['OK', `The last run finished on ${when(health.finishedAt)}, with version ${health.version}.`]
    : ['FIX', `No run has finished since ${when(health.finishedAt)}. Look at the scheduled task and its last run (prompts/help.md).`]);
  lines.push(health.lock
    ? ['OK', 'The lock on sending mail was on in that run.']
    : ['FIX', `The lock on sending mail was OFF in that run. The task itself must hold ${repository || 'this repository'} and no other: see "The lock" in prompts/help.md.`]);
  if (/^NOT UPDATED/.test(health.update)) lines.push(['FIX', `Improvements do not arrive: ${health.update}`]);
  else if (health.update) lines.push(['OK', `Updates: ${health.update}`]);
  for (const t of health.trouble || []) lines.push(['FIX', `Something went wrong in that run: ${t.replace(/^- /, '')}. If it happens again, see "Report a problem" in prompts/help.md.`]);
  return lines;
}

function main() {
  const lines = [];
  const add = (state, text) => lines.push([state, text]);

  const open = isPublic();
  if (open === null) add('UNKNOWN', `GitHub did not say whether ${repository} is private. Look it up.`);
  else if (open) add('FIX', `${repository} is PUBLIC, and it holds the memory with its key. Make it private now: see "The repository is public" in prompts/help.md.`);
  else add('OK', `${repository} is private.`);

  const tracked = git('ls-files').toString().split('\n').filter(f => /^(state\.enc|briefing\.json|dist\/)/.test(f));
  if (tracked.length) add('FIX', `These belong only in the memory's branch or nowhere: ${tracked.join(', ')}`);
  let settings = '';
  try { settings = fs.readFileSync('.claude/settings.json', 'utf8'); } catch { /* reported next */ }
  if (/guard\.mjs/.test(settings) && fs.existsSync('.claude/guard.mjs')) add('OK', 'The lock on sending mail is in place.');
  else add('FIX', 'The lock on sending mail is missing: .claude/settings.json and .claude/guard.mjs must be as they were set up.');

  add('OK', `It may read: ${SOURCES.filter(s => sources.includes(s.id)).map(s => s.name).join(', ')}. Everything else is refused.`);
  if (reads('texts')) {
    const { status, data } = loadImessageExport();
    if (status === 'fresh') {
      add('OK', `The Mac last sent texts on ${when(data.exportedAt)}.`);
      const n = data.names, missing = namesMissing(n);
      if (n?.people) add(missing ? 'TO DO' : 'OK', `The Mac found names for ${n.named} of ${n.people} people who texted${missing ? `${{ closed: ', because it may not look in Contacts', empty: ', because nobody is in Contacts on that Mac' }[missing] || ''}: see "Numbers instead of names" in prompts/help.md` : ''}.`);
    }
    else if (status === 'error') add('FIX', 'The texts from the Mac cannot be opened: see "Text messages" in prompts/help.md.');
    else add('TO DO', `${data ? `The Mac has not sent texts since ${when(data.exportedAt)}` : 'The Mac has not sent any texts yet'}: see "Text messages" in prompts/help.md.`);
  }

  for (const a of accounts.slice(1).filter(x => x.through === 'connection' && x.kind === 'google' && x.reads.length)) add('OK', `${a.email} is read through its own connection in Claude. Whether that works only a run can tell.`);
  for (const b of loadBoxes()) {
    const sent = b.sentAt && when(b.sentAt);
    if (b.status === 'fresh') add('OK', `The helper in ${b.email} last sent mail on ${sent}.`);
    else if (b.status === 'error') add('FIX', `What the helper in ${b.email} sent cannot be opened (${b.error}): see "Another account" in prompts/help.md.`);
    else add(sent ? 'FIX' : 'TO DO', `The helper in ${b.email} has not sent ${sent ? `mail since ${sent}` : 'anything yet'}: see "Another account" in prompts/help.md.`);
  }

  if (person.page?.slug) add('OK', `The page is ${person.page.url || person.page.slug}`);
  else add('TO DO', 'There is no page yet: person.json names none.');

  let health = null;
  try {
    if (!git('ls-remote', 'origin', `refs/heads/${STATE_BRANCH}`).toString().trim()) add('TO DO', 'No memory has been saved yet.');
    else {
      git('fetch', '-q', 'origin', `+refs/heads/${STATE_BRANCH}:refs/remotes/origin/${STATE_BRANCH}`);
      const state = decryptState(git('show', `origin/${STATE_BRANCH}:${STATE_FILE}`));
      add('OK', `The memory opens. It knows ${Object.keys(state.conversations || {}).length} conversations.`);
      try { health = JSON.parse(git('show', `origin/${STATE_BRANCH}:${HEALTH_FILE}`)); } catch { /* judged below */ }
    }
  } catch (err) { add('FIX', `The memory could not be opened: ${said(err)}`); }
  lines.push(...judge(health));

  console.log(`Briefing for ${person.name}, version ${version}`);
  for (const [state, text] of lines) console.log(`${state.padEnd(8)}${text}`);
  const bad = lines.filter(([s]) => s !== 'OK').length;
  console.log(bad ? `\n${bad} not in order.` : '\nEverything is in order.');
  process.exitCode = bad ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
