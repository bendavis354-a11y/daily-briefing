/**
 * Rehearse the whole evening run on a made-up day and look at the pages.
 *
 *   node examples/rehearsal/run.mjs      writes dist/rehearsal.html (new layout)
 *                                        and dist/rehearsal-current.html (today's)
 *
 * The sample page then finds what Ben did later that evening, the way the live one
 * does after a background refresh.
 *
 * It cannot reach the live briefing. The scripts run as copies in a temporary
 * folder with no git remote, their /tmp files are moved into that folder, and
 * the network is replaced by stand-ins. Nothing is published: the memory stays in
 * that folder, and the refresh runs as a dry run.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { BD, EVENING, HS, LATE, ME, NEXT_DAY, brief, calendars, eveningTexts, laterCalendars, mail, state, texts } from './day.mjs';
import { encryptState } from '../../src/state-store.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/**
 * `ticks` is what he ticked by hand after the briefing was written, as the page stores it.
 * `days` are full briefings that follow the first one, each on the memory the last one left:
 * `{ now, ticks, mail, texts, write }`, where `mail` is what has come in since and `texts`
 * the whole export his Mac sends then, if not the evening's.
 */
export function rehearse({ write = brief, texts: sent = texts, later = false, update = null, ticks = {}, days = [] } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rehearsal-'));
  const at = (...p) => path.join(dir, ...p);
  for (const d of ['src', 'schemas', 'examples', 'assets']) fs.cpSync(path.join(repo, d), at(d), { recursive: true });
  fs.symlinkSync(path.join(repo, 'node_modules'), at('node_modules'));
  fs.writeFileSync(at('package.json'), '{"type":"module"}');
  fs.mkdirSync(at('tmp', 'mail'), { recursive: true });
  for (const f of fs.readdirSync(at('src')).filter(n => n.endsWith('.mjs'))) {
    fs.writeFileSync(at('src', f), fs.readFileSync(at('src', f), 'utf8').replaceAll("'/tmp/", `'${dir}/tmp/`));
  }
  const save = (name, data) => { fs.writeFileSync(at('tmp', name), JSON.stringify(data)); return at('tmp', name); };
  const read = name => JSON.parse(fs.readFileSync(at('tmp', name), 'utf8'));
  save('mail/personal.json', { sourceAccount: ME, messages: mail.filter(m => m.box === ME && m.at < Date.parse(EVENING)).map(m => ({ id: m.id, threadId: m.threadId, sender: m.from, toRecipients: [ME], subject: m.subject, snippet: m.body, plaintextBody: m.body, date: new Date(m.at).toISOString(), labelIds: m.labels })) });

  const env = {
    PATH: process.env.PATH, HOME: dir, GOOGLE_OAUTH_CLIENT_ID: 'made-up', GOOGLE_OAUTH_CLIENT_SECRET: 'made-up', HS_TOKEN: HS, BD_TOKEN: BD,
    GMAIL_ACCOUNTS_JSON: JSON.stringify([{ email: HS, label: 'Heartspring', type: 'Business', refreshTokenEnv: 'HS_TOKEN' }, { email: BD, label: 'Biodynamics', type: 'Board', refreshTokenEnv: 'BD_TOKEN' }, { email: ME, label: 'Personal', type: 'Personal', auth: 'connector' }]),
    CONNECTOR_MESSAGES_FILE: at('tmp', 'mail'), CONNECTOR_EVENTS_FILE: save('calendar.json', { summary: ME, events: calendars[ME] }),
    CONNECTOR_STATE_FILE: save('state.json', state), IMESSAGE_EXPORT_FILE: save('texts.json', sent), TICKS_FILE: save('ticks.json', {})
  };
  // What he does after the briefing is written: the same scripts, on a later clock.
  const setLater = (now, more) => Object.assign(env, { REHEARSAL_NOW: now, TICKS_FILE: save('ticks.json', ticks), IMESSAGE_EXPORT_FILE: save('texts.json', eveningTexts), CONNECTOR_EVENTS_FILE: save('calendar.json', { summary: ME, events: laterCalendars[ME] }), ...more });
  const step = (script, ...args) => execFileSync(process.execPath, ['--import', at('examples/rehearsal/stand-ins.mjs'), at('src', script), ...args], { cwd: dir, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

  const log = step('run-full-briefing.mjs');
  const refIn = refs => words => {
    const hit = Object.values(refs).find(r => `${r.title || ''} ${r.text || ''}`.includes(words));
    if (!hit) throw new Error(`Nothing in the made-up day says "${words}"`);
    return hit.ref;
  };
  save('brief.json', write(refIn(read('refs.json').refs)));
  try {
    step('merge-narrative.mjs', at('tmp', 'brief.json'));
    step('render-briefing.mjs');
    step('render-stories.mjs');
    const page = name => fs.readFileSync(at('dist', name), 'utf8');
    const out = { log, digest: fs.readFileSync(at('tmp', 'threads.md'), 'utf8'), briefing: JSON.parse(fs.readFileSync(at('briefing.json'), 'utf8')), update: read('briefing-state-update.json'), page: page('stories.plain.html'), current: page('briefing.plain.html') };
    if (!later && !update && !days.length) return out;
    env.STATE_ENCRYPTION_KEY = 'made-up';
    step('run-state-update.mjs');
    const memory = at('tmp', 'next-state.json');
    out.state = read('next-state.json');
    out.days = days.map(day => {
      setLater(day.now, { CONNECTOR_STATE_FILE: memory, TICKS_FILE: save('day-ticks.json', day.ticks || {}), LATER_MAIL_FILE: save('later-mail.json', day.mail || []), ...(day.texts ? { IMESSAGE_EXPORT_FILE: save('day-texts.json', day.texts) } : {}) });
      const seen = { log: step('run-full-briefing.mjs'), digest: fs.readFileSync(at('tmp', 'threads.md'), 'utf8') };
      save('brief.json', day.write(refIn(read('refs.json').refs)));
      step('merge-narrative.mjs', at('tmp', 'brief.json'));
      step('render-briefing.mjs');
      step('render-stories.mjs');
      step('run-state-update.mjs');
      return { ...seen, page: page('stories.plain.html'), briefing: JSON.parse(fs.readFileSync(at('briefing.json'), 'utf8')), state: read('next-state.json') };
    });
    if (days.length) return out;
    if (update) {
      setLater(EVENING, { CONNECTOR_STATE_FILE: memory });
      out.updateLog = step('run-full-briefing.mjs', '--update');
      out.updateDigest = fs.readFileSync(at('tmp', 'update.md'), 'utf8');
      save('brief.json', update(refIn(read('refs.json').refs)));
      step('merge-narrative.mjs', at('tmp', 'brief.json'));
      step('render-briefing.mjs');
      step('render-stories.mjs');
      Object.assign(out, { updated: page('stories.plain.html'), updatedBriefing: JSON.parse(fs.readFileSync(at('briefing.json'), 'utf8')) });
      step('run-state-update.mjs');
      out.updatedState = read('next-state.json');
      out.refreshLog = step('refresh-status.mjs', '--dry-run', at('tmp', 'facts.json'));
      out.facts = read('facts.json');
      setLater(LATE, { CONNECTOR_STATE_FILE: memory });
      out.quietLog = step('run-full-briefing.mjs', '--update');
      return out;
    }
    setLater(EVENING, { CONNECTOR_STATE_FILE: memory });
    out.refreshLog = step('refresh-status.mjs', '--dry-run', at('tmp', 'facts.json'));
    out.facts = read('facts.json');
    setLater(NEXT_DAY, { CONNECTOR_STATE_FILE: memory });
    step('run-full-briefing.mjs');
    out.nextDay = { digest: fs.readFileSync(at('tmp', 'threads.md'), 'utf8'), briefing: JSON.parse(fs.readFileSync(at('briefing.json'), 'utf8')), refs: read('refs.json').refs };
    return out;
  } catch (err) {
    err.message = String(err.stderr || err.message);
    throw err;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

/** Gives the sample page a password and the evening's facts, in place of the live file. */
export const eveningJs = facts => `sessionStorage.setItem('briefing.key', 'made-up');
window.fetch = function () {
  var bytes = Uint8Array.from(atob('${encryptState(facts, 'made-up').toString('base64')}'), function (c) { return c.charCodeAt(0); });
  return Promise.resolve(new Response(bytes));
};`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = rehearse({ later: true });
  fs.mkdirSync(path.join(repo, 'dist'), { recursive: true });
  const label = '<p><b>Sample.</b> Every name, message and date here is made up, so the links lead nowhere.</p>';
  fs.writeFileSync(path.join(repo, 'dist/rehearsal.html'), out.page.replace(/<div class="note"(?: hidden)?>/, `<div class="note">${label}`).replace('<script>', () => `<script>${eveningJs(out.facts)}</script>\n<script>`));
  fs.writeFileSync(path.join(repo, 'dist/rehearsal-current.html'), out.current);
  if (process.argv.includes('--digest')) console.log(out.digest);
  console.log('Wrote dist/rehearsal.html (new layout) and dist/rehearsal-current.html (today\'s layout).');
}
