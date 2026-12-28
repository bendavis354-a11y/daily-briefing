/**
 * The text messages that {{NAME}}'s Mac sends (the kit's setup/mac/texts.py), if they chose to
 * have them read. They come as one encrypted file on a branch of their own, sealed with the
 * memory's key, and each time the file replaces the one before. This only reads it.
 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { decryptState } from './state-store.mjs';

export const TEXTS_BRANCH = 'texts';
export const TEXTS_FILE = 'texts.enc';

/** Older than this and a briefing has already had them: showing them again would present yesterday's chats as new. */
export const STALE_AFTER_HOURS = 24;

/** Used, but the briefing says that later texts are missing. */
export const LAGGING_AFTER_HOURS = 6;

function classify(data, now) {
  const at = Date.parse(data?.exportedAt || '');
  if (!at) return { status: 'stale', ageHours: null };
  const ageHours = (now - at) / 3600000;
  return { status: ageHours > STALE_AFTER_HOURS ? 'stale' : 'fresh', ageHours };
}

/**
 * Never throws: without texts there is still a briefing. `status` is fresh, stale, missing (the
 * Mac has sent nothing) or error (what it sent cannot be opened, which is not a sleeping Mac).
 * IMESSAGE_EXPORT_FILE names a plain file instead, for practice runs.
 */
export function loadImessageExport({ cwd = process.cwd(), now = new Date() } = {}) {
  const none = (status, error) => ({ data: null, status, ageHours: null, error });
  const plain = process.env.IMESSAGE_EXPORT_FILE;
  if (plain) {
    try { const data = JSON.parse(fs.readFileSync(plain, 'utf8')); return { data, ...classify(data, now) }; } catch (err) { return none('missing', err.message); }
  }
  const git = args => execFileSync('git', args, { cwd, stdio: 'pipe', maxBuffer: 64 * 1024 * 1024 });
  let buf;
  try {
    if (!git(['ls-remote', 'origin', `refs/heads/${TEXTS_BRANCH}`]).toString().trim()) return none('missing', `there is no branch ${TEXTS_BRANCH} yet`);
    // The branch is written anew each time, so it is taken as it is.
    git(['fetch', '-q', '--depth', '1', 'origin', `+refs/heads/${TEXTS_BRANCH}:refs/remotes/origin/${TEXTS_BRANCH}`]);
    buf = git(['show', `origin/${TEXTS_BRANCH}:${TEXTS_FILE}`]);
  } catch (err) { return none('error', (err.stderr || err.message).toString().trim().split('\n').at(-1)); }
  try { const data = decryptState(buf, undefined, TEXTS_FILE); return { data, ...classify(data, now) }; } catch (err) { return none('error', err.message); }
}
