/** What a briefing reads is what its person chose: every combination, the lock, and a change of mind. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { describe } from 'node:test';
import { spawnSync } from 'node:child_process';
import { changeFor, copyFor } from './new-person.mjs';
import { accountsFor, practiseWith } from './practice.mjs';
import { IDS, KINDS, includes } from '../template/src/sources.mjs';

const maria = { name: 'Maria', email: 'maria@gmail.com', timezone: 'America/Chicago' };
// Each alone, all but each, all, and what belongs together. Every one of the 127 would take too long.
const pick = (...list) => IDS.filter(id => list.includes(id));
const every = [...new Map([...IDS.map(id => [id]), ...IDS.map(id => IDS.filter(x => x !== id)), IDS, pick('mail', 'calendar', 'drive'), pick('mail', 'calendar'), pick('mail', 'texts'), pick('calendar', 'texts'), pick('outlook', 'outlookcal', 'onedrive'), pick('mail', 'outlook'), pick('calendar', 'outlookcal'), pick('drive', 'onedrive'), pick('mail', 'outlookcal')].map(list => [list.join(), list])).values()];

describe('many combinations', { concurrency: 3 }, () => { for (const sources of every) {
  test(`with ${sources.join(', ')}`, async () => {
    const { page, digest } = await practiseWith(maria, sources), has = what => includes(sources, what);
    const shown = page.replace(/<(script|style)[\s\S]*?<\/\1>/g, '');
    assert.equal(page.match(/<body data-without="([^"]*)"/)[1], KINDS.filter(id => !has(id)).join(' '));
    assert.equal((shown.match(/<li class="on"><h4>/g) || []).length, sources.length);
    const read = shown.match(/Read for this briefing: [^<]*/)[0];
    for (const [id, words] of Object.entries({ mail: sources.includes('mail') && sources.includes('outlook') ? '2 mailboxes' : '1 mailbox', calendar: 'your calendar', drive: 'the list of your files', texts: 'your texts' })) assert.equal(read.includes(words), has(id), `${id}: ${read}`);
    assert.doesNotMatch(shown, /could not be read|was not read|has not sent any|Nothing came/);
    if (!has('calendar')) assert.doesNotMatch(shown, /Nothing set|Nothing on your calendar/, 'without the calendar nobody can say that a day is free');
    assert.equal(/## Texts/.test(digest), has('texts'));
    assert.equal(/## Calendar/.test(digest), has('calendar'));
    if (sources.includes('onedrive')) assert.match(shown, /href="https:\/\/onedrive\.live\.com\/[^"]*"[^>]*>OneDrive: “Harvest plan\.xlsx”, changed by Lena Ortiz, /);
    if (sources.includes('drive')) assert.match(shown, /href="https:\/\/docs\.google\.com\/spreadsheets\/d\/d1\/edit[^"]*"[^>]*>Google Drive: “Greenhouse budget”, changed by Tomas Berg, /);
  });
} });

const copy = person => { const at = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'briefing-choice-')), 'copy'); copyFor(at, person); return at; };
const lock = (at, tool, uri) => spawnSync(process.execPath, [path.join(at, '.claude/guard.mjs')], { input: JSON.stringify({ tool_name: tool, tool_input: uri ? { uri } : {} }), encoding: 'utf8' });
const READS = { mail: ['mcp__Gmail__search_threads', 'mcp__claude_ai_Gmail__get_thread'], calendar: ['mcp__Google_Calendar__list_events'], drive: ['mcp__Google_Drive__search_files', 'mcp__Google_Drive__read_file_content', 'mcp__claude_ai_Google_Drive__get_file_metadata'], outlook: ['mcp__Microsoft_365__outlook_email_search'], outlookcal: ['mcp__claude_ai_Microsoft_365__outlook_calendar_search'], onedrive: ['mcp__Microsoft_365__sharepoint_search', 'mcp__Microsoft_365__sharepoint_folder_search'] };
const OPENS = { outlook: ['mail:///messages/AAMk1', 'https://graph.microsoft.com/v1.0/me/messages/AAMk1'], outlookcal: ['calendar:///events/E1'], onedrive: ['file:///b!x/01Y', 'https://farm.sharepoint.com/sites/x/plan.docx'], none: ['teams:///chats/1', 'meeting-transcript:///events/E1', 'https://example.com/', ''] };

test('the lock lets through only the reading that was chosen', () => {
  for (const sources of every) {
    const at = copy({ ...maria, sources, accounts: accountsFor(sources) });
    for (const [id, tools] of Object.entries(READS)) for (const t of tools) assert.equal(lock(at, t).status, sources.includes(id) ? 0 : 2, `${t} with ${sources}`);
    for (const [id, list] of Object.entries(OPENS)) for (const uri of list) assert.equal(lock(at, 'mcp__Microsoft_365__read_resource', uri).status, sources.includes(id) ? 0 : 2, `opening ${uri} with ${sources}`);
    for (const t of ['mcp__Microsoft_365__outlook_send_mail', 'mcp__Microsoft_365__outlook_create_event', 'mcp__Microsoft_365__chat_message_search', 'mcp__Microsoft_365__teams_list_chats', 'mcp__Microsoft_365__sharepoint_delete_item', 'mcp__Microsoft_365__search_people', 'mcp__Microsoft_365__constructor', 'mcp__Gmail__send_message', 'mcp__Google_Calendar__create_event', 'mcp__Google_Drive__share_file', 'mcp__Google_Drive__download_file_content', 'mcp__Google_Sheets__get_values', 'mcp__Slack__search_messages', 'mcp__Notion__read_page']) assert.equal(lock(at, t).status, 2, `${t} with ${sources}`);
    for (const t of ['mcp__claude-artifacts__publish_files', 'mcp__claude-code-remote__send_later']) assert.equal(lock(at, t).status, 0, t);
    fs.rmSync(path.dirname(at), { recursive: true, force: true });
  }
  const at = copy({ ...maria, sources: ['mail'] });
  fs.writeFileSync(path.join(at, 'person.json'), 'broken');
  assert.equal(lock(at, 'mcp__Gmail__search_threads').status, 2, 'if the choice cannot be read, nothing is');
  fs.writeFileSync(path.join(at, 'person.json'), '{"name":"Maria"}');
  assert.equal(lock(at, 'mcp__Gmail__search_threads').status, 0, 'a copy from before there was a choice');
  assert.equal(lock(at, 'mcp__Google_Drive__search_files').status, 2);
});

test('nothing is read that nobody chose, and a choice can be changed', () => {
  for (const sources of [undefined, [], ['mail', 'photos'], 'mail', null]) assert.throws(() => copyFor('/nowhere', { ...maria, sources }), /Ask them first/, String(sources));
  assert.throws(() => copyFor('/nowhere', { ...maria, sources: ['mail'], calendars: ['family@group.calendar.google.com'] }), /calendar was not chosen/);
  const at = copy({ ...maria, sources: ['calendar', 'mail'], calendars: ['family@group.calendar.google.com'] }), person = () => JSON.parse(fs.readFileSync(path.join(at, 'person.json'), 'utf8')), prompt = () => fs.readFileSync(path.join(at, 'prompts/routine-prompt.md'), 'utf8');
  const { memoryKey } = person();
  assert.deepEqual(person().sources, ['mail', 'calendar']);
  assert.match(prompt(), /`search_threads` across/); assert.doesNotMatch(prompt(), /search_files/);
  changeFor(at, { sources: ['drive', 'texts'] }, {});
  assert.deepEqual([person().sources, person().calendars, person().memoryKey], [['drive', 'texts'], [], memoryKey]);
  assert.match(prompt(), /`search_files` twice/); assert.doesNotMatch(prompt(), /`search_threads` across|`list_events` for|family@group/);
  assert.match(prompt(), /what may be read here: their Google Drive and the text messages their Mac sends\./);
  assert.match(fs.readFileSync(path.join(at, 'README.md'), 'utf8') + fs.readFileSync(path.join(at, 'CLAUDE.md'), 'utf8'), /Google Drive and the text messages/);
  fs.rmSync(path.dirname(at), { recursive: true, force: true });
});
