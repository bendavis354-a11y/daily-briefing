/** Whose briefing this is (person.json, written by the setup) and which version (kit.json). */
import fs from 'node:fs';

export const person = JSON.parse(fs.readFileSync(new URL('../person.json', import.meta.url), 'utf8'));
export const { version } = JSON.parse(fs.readFileSync(new URL('../kit.json', import.meta.url), 'utf8'));

/** What they chose to have read (sources.mjs). Copies from before there was a choice were set up for these two. */
export const sources = Array.isArray(person.sources) ? person.sources : ['mail', 'calendar'];
export const reads = id => sources.includes(id);

/** The one mailbox, in the shape accounts.mjs reads. It is read through the Gmail connector. */
export const accountsJson = JSON.stringify([{ email: person.email, label: person.label, type: 'Personal', auth: 'connector' }]);
