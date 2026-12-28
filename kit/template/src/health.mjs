/**
 * What the last run left behind about itself: when it finished, with which version, whether
 * the lock on sending mail was on and what became of the update and what went wrong. Nothing from the mail.
 * save-memory.mjs writes it beside the memory and check.mjs reads it.
 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { version } from './person.mjs';
import { lines as troubles } from './trouble.mjs';

export const HEALTH_FILE = 'health.json';
const LOCK = '/tmp/briefing-lock';
const read = file => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };

export const healthNow = (now = new Date()) => ({
  finishedAt: now.toISOString(),
  version,
  lock: now - Date.parse(read(LOCK)) < 6 * 3600000,
  update: read('update-result.txt').trim(),
  trouble: troubles()
});

/** This repository as "owner/name", or '' if it is not on GitHub (a practice run). */
export const repository = (() => {
  try { return execFileSync('git', ['remote', 'get-url', 'origin'], { stdio: 'pipe' }).toString().trim().match(/^https?:\/\/.*?([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/)?.[1] || ''; } catch { return ''; }
})();

/** true, false, or null if GitHub cannot be asked. The memory's key is in this repository. */
export function isPublic() {
  if (!repository) return null;
  try {
    const said = execFileSync('gh', ['api', `repos/${repository}`, '--jq', '.private'], { stdio: 'pipe', timeout: 20000 }).toString().trim();
    return said === 'false' ? true : said === 'true' ? false : null;
  } catch { return null; }
}
