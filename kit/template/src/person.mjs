/** Whose briefing this is (person.json, written by the setup) and which version (kit.json). */
import fs from 'node:fs';
import { google, includes, microsoft } from './sources.mjs';

export const person = JSON.parse(fs.readFileSync(new URL('../person.json', import.meta.url), 'utf8'));
export const { version } = JSON.parse(fs.readFileSync(new URL('../kit.json', import.meta.url), 'utf8'));

/** What they chose to have read (sources.mjs). Copies from before there was a choice were set up for these two. */
export const sources = Array.isArray(person.sources) ? person.sources : ['mail', 'calendar'];
/** Exactly this choice, such as Gmail (`mail`) or Outlook (`outlook`). */
export const chose = id => sources.includes(id);
/** Anything of this kind, wherever it comes from: mail, calendar, drive (files) or texts. */
export const reads = what => includes(sources, what);

const main = { email: person.email, label: person.label, kind: google(sources) || !microsoft(sources) ? 'google' : 'microsoft', through: 'connection' };
main.reads = ['mail', 'calendar', 'drive'].filter(w => (main.kind === 'google' ? chose(w) : reads(w)));

/**
 * Every account of theirs, the main one first: { email, label, kind: 'google' | 'microsoft',
 * through: 'connection' | 'helper', reads: ['mail', …] }. One of which only a shared calendar is
 * read has nothing under `reads`: its address is still theirs, and the calendar is in person.calendars.
 */
export const accounts = [main, ...(person.accounts || []).map(a => ({
  ...a, kind: a.kind || 'google', through: a.through || 'connection',
  reads: a.kind === 'microsoft' ? ['mail', 'calendar', 'drive'].filter(w => chose({ mail: 'outlook', calendar: 'outlookcal', drive: 'onedrive' }[w])) : (a.reads || ['mail']).filter(chose)
}))];
export const accountOf = email => accounts.find(a => a.email.toLowerCase() === String(email || '').toLowerCase());
export const outlookAccount = accounts.find(a => a.kind === 'microsoft');
export const mailboxes = accounts.filter(a => a.reads.includes('mail'));
export const helped = accounts.filter(a => a.through === 'helper');

/** The same in the shape accounts.mjs reads. None of them has a key of its own here. */
export const accountsJson = JSON.stringify(accounts.map(a => ({ email: a.email, label: a.label, type: 'Personal', auth: 'connector' })));
