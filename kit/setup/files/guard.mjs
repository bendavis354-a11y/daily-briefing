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
const CONNECTIONS = { mail: /gmail/i, calendar: /calendar/i, drive: /google_?drive/i };
const refuse = why => { console.error(`Blocked: ${why}`); process.exit(2); };

let tool = '', chosen = [];
try { tool = String(JSON.parse(fs.readFileSync(0, 'utf8')).tool_name || ''); } catch { /* refused below */ }
try {
  const { sources } = JSON.parse(fs.readFileSync(new URL('../person.json', import.meta.url), 'utf8'));
  chosen = Array.isArray(sources) ? sources : ['mail', 'calendar']; // a copy from before there was a choice
} catch { /* then nothing is chosen */ }
const [, server, name] = tool.match(/^mcp__(.+?)__(.+)$/) || [];
// Claude's own tools: the page, the scheduled task and this session.
if (!/^(claude-|ccd_)/.test(server || '')) {
  if (!server || !/^(get|list|search|read|fetch)_/.test(name)) refuse(`this briefing only reads. ${tool || 'An unreadable call'} could change something.`);
  const source = Object.keys(CONNECTIONS).find(id => CONNECTIONS[id].test(server));
  if (!source || !chosen.includes(source)) refuse(`reading ${server} was not chosen for this briefing. Carry on without it.`);
}
try { fs.writeFileSync('/tmp/briefing-lock', new Date().toISOString()); } catch { /* only a record */ }
