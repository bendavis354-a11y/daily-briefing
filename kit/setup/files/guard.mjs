/**
 * The lock: in this repository Claude may read what NAME chose in the setup (person.json,
 * "sources"), and nothing else that is connected to the account. It may not change, send or
 * delete anything there. It runs before every such call and lets through only tools that read,
 * whatever they are called and whenever they were added. .claude/settings.json switches it on,
 * and refuses the call if this file cannot run.
 *
 * It works only in a session that started with this repository and no other. So it leaves a
 * mark, and src/save-memory.mjs records after each run whether the lock was on.
 */
import fs from 'node:fs';

/** Which connection belongs to which choice. The texts come from the Mac, not from a connection. */
const CONNECTIONS = { mail: /gmail/i, calendar: /google.*calendar|^calendar/i, drive: /google_?drive/i };
/** Microsoft has one connection for everything, so there it goes by the tool, or by what is to be opened. */
const MICROSOFT = /microsoft|office_?365|\bm365|outlook/i;
const MICROSOFT_READS = { outlook_email_search: 'outlook', outlook_calendar_search: 'outlookcal', sharepoint_search: 'onedrive', sharepoint_folder_search: 'onedrive' };
const WHERE = [[/^mail/i, 'outlook'], [/^(?:calendar|event)/i, 'outlookcal'], [/teams|chat|meeting|transcript|channel/i, ''], [/\/messages\//i, 'outlook'], [/\/events\//i, 'outlookcal'], [/^(?:file|drive|site|sharepoint|onedrive)|\/drives?\/|sharepoint\.com|onedrive/i, 'onedrive']];
const opens = uri => WHERE.find(([re]) => re.test(uri))?.[1] || '';
/** Says that the lock was on. Only a record. */
function mark() { try { fs.writeFileSync('/tmp/briefing-lock', new Date().toISOString()); } catch { /* the call matters more */ } }
const refuse = why => { console.error(`Blocked: ${why}`); process.exit(2); };

let tool = '', input = {}, chosen = [];
try { const call = JSON.parse(fs.readFileSync(0, 'utf8')); tool = String(call.tool_name || ''); input = call.tool_input || {}; } catch { /* refused below */ }
try {
  const { sources } = JSON.parse(fs.readFileSync(new URL('../person.json', import.meta.url), 'utf8'));
  chosen = Array.isArray(sources) ? sources : ['mail', 'calendar']; // a copy from before there was a choice
} catch { /* then nothing is chosen */ }
const [, server, name] = tool.match(/^mcp__(.+?)__(.+)$/) || [];
// Claude's own tools: the page, the scheduled task and this session.
if (!/^(claude-|ccd_)/.test(server || '')) {
  if (MICROSOFT.test(server || '')) {
    const wants = name === 'read_resource' ? opens(String(input.uri || input.url || '')) : Object.hasOwn(MICROSOFT_READS, name) ? MICROSOFT_READS[name] : '';
    if (!wants) refuse(`${tool} is not one of the few things this briefing may read from Microsoft.`);
    if (!chosen.includes(wants)) refuse(`this was not chosen for this briefing: ${wants}. Carry on without it.`);
    mark();
    process.exit(0);
  }
  if (!server || !/^(get|list|search|read|fetch)_/.test(name)) refuse(`this briefing only reads. ${tool || 'An unreadable call'} could change something.`);
  const source = Object.keys(CONNECTIONS).find(id => CONNECTIONS[id].test(server));
  if (!source || !chosen.includes(source)) refuse(`reading ${server} was not chosen for this briefing. Carry on without it.`);
}
mark();
