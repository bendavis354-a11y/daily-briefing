/**
 * Durable assistant memory, stored as an encrypted file in the git repo.
 *
 * Why: no durable Google token can read the personal Drive (the Workspace
 * tokens lack Drive scope; the personal token dies weekly), and connector tool
 * results cannot reach disk without the agent re-typing them — unacceptable for
 * a file of any size. The repo is the one store the pipeline already reads and
 * writes durably, so memory lives there as `state.enc` on the deploy branch
 * (claude/briefing), AES-256-GCM encrypted — same posture as the published
 * briefing page.
 *
 * Format: "BAS1" | salt(16) | iv(12) | ciphertext | authTag(16)
 * Key: PBKDF2-SHA256, 250k iterations, from STATE_ENCRYPTION_KEY or
 * BRIEFING_PASSWORD.
 */
import crypto from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { emptyState } from './drive-state.mjs';

const MAGIC = Buffer.from('BAS1');
const ITERATIONS = 250000;
export const STATE_BRANCH = 'claude/briefing';
export const STATE_FILE = 'state.enc';

export function statePassword() {
  const pw = process.env.STATE_ENCRYPTION_KEY || process.env.BRIEFING_PASSWORD;
  if (!pw) throw new Error('No STATE_ENCRYPTION_KEY or BRIEFING_PASSWORD set — cannot encrypt/decrypt state.');
  return pw;
}

function deriveKey(password, salt) {
  return crypto.pbkdf2Sync(password, salt, ITERATIONS, 32, 'sha256');
}

/**
 * `compress` is for files only this code reads back. The browser and the Mac read
 * the others and expect plain JSON inside. Memory is 2 MB of it and every run
 * commits a new copy, which encryption keeps git from storing as a difference.
 */
export function encryptState(state, password = statePassword(), { compress = false } = {}) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveKey(password, salt), iv);
  const json = Buffer.from(JSON.stringify(state, null, 2), 'utf8');
  const ct = Buffer.concat([cipher.update(compress ? gzipSync(json, { level: 9 }) : json), cipher.final()]);
  return Buffer.concat([MAGIC, salt, iv, ct, cipher.getAuthTag()]);
}

export function decryptState(buf, password = statePassword(), label = STATE_FILE) {
  if (!Buffer.isBuffer(buf) || buf.length < 48 || !buf.subarray(0, 4).equals(MAGIC)) {
    throw new Error(`${label} is not a valid BAS1 blob`);
  }
  const salt = buf.subarray(4, 20);
  const iv = buf.subarray(20, 32);
  const tag = buf.subarray(buf.length - 16);
  const ct = buf.subarray(32, buf.length - 16);
  const decipher = crypto.createDecipheriv('aes-256-gcm', deriveKey(password, salt), iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(ct), decipher.final()]);
  return JSON.parse((plain[0] === 0x1f && plain[1] === 0x8b ? gunzipSync(plain) : plain).toString('utf8'));
}

/** Write the encrypted state next to the repo root for the deploy commit. */
export function saveStateLocal(state, file = STATE_FILE) {
  fs.writeFileSync(file, encryptState(state, undefined, { compress: true }));
  return file;
}

/** What went wrong, in one line. Git often puts advice after it. */
function reason(err) {
  const lines = String(err.stderr || '').trim().split('\n');
  return lines.find(l => /^(fatal|error):/.test(l)) || lines.at(-1) || err.message;
}

/**
 * Load durable state. Precedence:
 *   1. CONNECTOR_STATE_FILE (plain JSON handed in externally; kept for tests)
 *   2. local state.enc (already fetched/written this run)
 *   3. state.enc on origin/claude/briefing
 * Only a branch the remote says does not exist means first run → empty state
 * (loud log). Anything else that keeps the memory from being read is a hard
 * error, a wrong key included: a run that starts empty saves that over the real
 * memory when it ends.
 */
export function loadDurableState({ cwd = process.cwd() } = {}) {
  const connectorFile = process.env.CONNECTOR_STATE_FILE;
  if (connectorFile) {
    const state = JSON.parse(fs.readFileSync(connectorFile, 'utf8'));
    console.log(`State loaded from ${connectorFile}`);
    return state;
  }

  if (fs.existsSync(STATE_FILE)) {
    const state = decryptState(fs.readFileSync(STATE_FILE));
    console.log(`State loaded from local ${STATE_FILE}`);
    return state;
  }

  const git = args => execFileSync('git', args, { cwd, stdio: 'pipe', maxBuffer: 64 * 1024 * 1024 });
  const ref = `refs/remotes/origin/${STATE_BRANCH}`;
  try {
    if (!git(['ls-remote', 'origin', `refs/heads/${STATE_BRANCH}`]).toString().trim()) {
      console.warn(`There is no ${STATE_BRANCH} branch yet — starting with EMPTY state (first run).`);
      return emptyState();
    }
    // Both sides named: a single-branch clone fetches a bare branch name without updating origin/….
    git(['fetch', 'origin', `+refs/heads/${STATE_BRANCH}:${ref}`]);
  } catch (err) {
    throw new Error(`The memory could not be reached, and starting without it would replace it. Try again. (${reason(err)})`);
  }
  let state;
  try {
    state = decryptState(git(['show', `${ref}:${STATE_FILE}`]));
  } catch (err) {
    throw new Error(`The ${STATE_BRANCH} branch is there but its memory, ${STATE_FILE}, could not be read, and starting without it would replace it. (${reason(err)})`);
  }
  console.log(`State loaded from origin/${STATE_BRANCH}:${STATE_FILE} (updatedAt=${state.updatedAt})`);
  return state;
}
