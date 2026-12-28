/**
 * Files in Google Drive, as the Drive connector listed them in this run: what was changed in
 * the last days and by whom, and which ones have a comment waiting for {{NAME}}. Names and
 * dates only. The run opens a file itself if one matters (prompts/routine-prompt.md).
 */
import fs from 'node:fs';
import path from 'node:path';
import { canonAddress } from './continuity.mjs';

export const DAYS = 3;
/** More than this and only the newest are kept. A comment that waits is always kept. */
const MOST = 60;
const TYPES = [[/google-apps\.document|wordprocessing|msword|opendocument\.text/, 'document'], [/spreadsheet|ms-excel|csv/, 'spreadsheet'], [/presentation|powerpoint/, 'presentation'], [/google-apps\.form/, 'form'], [/pdf/, 'PDF'], [/^image\//, 'picture'], [/^video\//, 'video'], [/^audio\//, 'recording']];
const web = url => (/^https:\/\/[\w.-]+\.google\.com\//.test(String(url || '')) ? url : '');

/** @returns {{ read: boolean, files: { id, title, type, link, at, who, mine, comment }[] }}  newest first */
export function loadDriveFiles({ folder = process.env.CONNECTOR_DRIVE_FILE || '/tmp/connector-drive', mine = [], now = new Date() } = {}) {
  const names = fs.existsSync(folder) ? fs.readdirSync(folder).filter(n => n.endsWith('.json')).sort() : [];
  const own = new Set(mine.map(canonAddress)), found = new Map();
  let read = false;
  for (const n of names) {
    let d;
    try { d = JSON.parse(fs.readFileSync(path.join(folder, n), 'utf8')); } catch (err) { console.warn(`WARN ${n} from Drive could not be read: ${err.message}`); continue; }
    read = true;
    const comment = /followUp/i.test(String(d.asked || ''));
    for (const f of Array.isArray(d.files) ? d.files : []) {
      if (!f?.id || f.trashed || /google-apps\.(?:folder|shortcut)/.test(f.mimeType || '')) continue;
      const at = Date.parse(f.modifiedTime) || 0;
      if (!comment && now - at > DAYS * 86400000) continue;
      const had = found.get(f.id);
      if (had) { had.comment ||= comment; continue; }
      const email = String(f.lastModifyingUserEmail || '');
      found.set(f.id, {
        id: String(f.id), title: String(f.title || 'A file without a name').replace(/\s+/g, ' ').trim().slice(0, 200), type: TYPES.find(([re]) => re.test(f.mimeType || ''))?.[1] || 'file',
        link: web(f.viewUrl), at, who: String(f.lastModifyingUserName || email || ''), mine: Boolean(email) && own.has(canonAddress(email)), comment
      });
    }
  }
  const files = [...found.values()].sort((a, b) => b.at - a.at);
  return { read, files: files.filter((f, i) => f.comment || i < MOST) };
}
