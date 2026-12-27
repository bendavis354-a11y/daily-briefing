/**
 * The lock: in this repository Claude may read mail, calendars and anything else that is
 * connected, and may not change, send or delete there. It runs before every such call and
 * lets through only tools that read, whatever they are called and whenever they were added.
 * .claude/settings.json switches it on, and refuses the call if this file cannot run.
 *
 * It works only in a session that started with this repository and no other. So it leaves a
 * mark, and src/save-memory.mjs records after each run whether the lock was on.
 */
import fs from 'node:fs';

let tool = '';
try { tool = String(JSON.parse(fs.readFileSync(0, 'utf8')).tool_name || ''); } catch { /* refused below */ }
const [, server, name] = tool.match(/^mcp__(.+?)__(.+)$/) || [];
// Claude's own tools: the page, the scheduled task and this session.
const claudes = /^(claude-|ccd_)/.test(server || '');
if (!server || !(claudes || /^(get|list|search|read|fetch)_/.test(name))) {
  console.error(`Blocked: this briefing only reads. ${tool || 'An unreadable call'} could change something.`);
  process.exit(2);
}
try { fs.writeFileSync('/tmp/briefing-lock', new Date().toISOString()); } catch { /* only a record */ }
