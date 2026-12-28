/** What a briefing reads is what its person chose: every combination, the lock, and a change of mind. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { describe } from 'node:test';
import { spawnSync } from 'node:child_process';
import { changeFor, copyFor } from './new-person.mjs';
import { practiseWith } from './practice.mjs';
import { IDS } from '../template/src/sources.mjs';

const maria = { name: 'Maria', email: 'maria@gmail.com', timezone: 'America/Chicago' };
const every = Array.from({ length: 2 ** IDS.length - 1 }, (_, n) => IDS.filter((_, i) => n + 1 >> i & 1));

describe('every combination', { concurrency: 3 }, () => { for (const sources of every) {
  test(`with ${sources.join(', ')}`, async () => {
    const { page, digest } = await practiseWith(maria, sources), has = id => sources.includes(id);
    const shown = page.replace(/<(script|style)[\s\S]*?<\/\1>/g, '');
    assert.equal(page.match(/<body data-without="([^"]*)"/)[1], IDS.filter(id => !has(id)).join(' '));
    assert.equal((shown.match(/<li class="on"><h4>/g) || []).length, sources.length);
    const read = shown.match(/Read for this briefing: [^<]*/)[0];
    for (const [id, words] of Object.entries({ mail: '1 mailbox', calendar: 'Google calendars', drive: 'Google Drive', texts: 'your texts' })) assert.equal(read.includes(words), has(id), `${id}: ${read}`);
    assert.doesNotMatch(shown, /could not be read|was not read|has not sent any/);
    if (!has('calendar')) assert.doesNotMatch(shown, /Nothing set|Google calendars/, 'without the calendar nobody can say that a day is free');
    assert.equal(/## Texts/.test(digest), has('texts'));
    assert.equal(/## Calendar/.test(digest), has('calendar'));
    if (has('drive')) assert.match(shown, /href="https:\/\/docs\.google\.com\/spreadsheets\/d\/d1\/edit[^"]*"[^>]*>Google Drive: “Greenhouse budget”, changed by Tomas Berg, /);
  });
} });

const copy = person => { const at = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'briefing-choice-')), 'copy'); copyFor(at, person); return at; };
const lock = (at, tool) => spawnSync(process.execPath, [path.join(at, '.claude/guard.mjs')], { input: JSON.stringify({ tool_name: tool }), encoding: 'utf8' });
const READS = { mail: ['mcp__Gmail__search_threads', 'mcp__claude_ai_Gmail__get_thread'], calendar: ['mcp__Google_Calendar__list_events'], drive: ['mcp__Google_Drive__search_files', 'mcp__Google_Drive__read_file_content', 'mcp__claude_ai_Google_Drive__get_file_metadata'] };

test('the lock lets through only the reading that was chosen', () => {
  for (const sources of every) {
    const at = copy({ ...maria, sources });
    for (const [id, tools] of Object.entries(READS)) for (const t of tools) assert.equal(lock(at, t).status, sources.includes(id) ? 0 : 2, `${t} with ${sources}`);
    for (const t of ['mcp__Gmail__send_message', 'mcp__Google_Calendar__create_event', 'mcp__Google_Drive__share_file', 'mcp__Google_Drive__download_file_content', 'mcp__Google_Sheets__get_values', 'mcp__Slack__search_messages', 'mcp__Notion__read_page']) assert.equal(lock(at, t).status, 2, `${t} with ${sources}`);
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
