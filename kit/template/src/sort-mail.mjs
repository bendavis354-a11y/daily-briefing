/**
 * Take the agent's sorting of the mail (SORT_FILE says what to sort) into the page and the
 * memory. Usage: node src/sort-mail.mjs [/tmp/sorted.json]
 */
import './trouble.mjs';
import fs from 'node:fs';
import { SORT_FILE, applySorted } from './buckets.mjs';

const file = process.argv[2] || '/tmp/sorted.json', facts = process.env.BRIEFING_JSON || 'briefing.json', stage = '/tmp/briefing-state-update.json';
const fail = why => { console.error(`SORTING NOT USED: ${why}`); process.exit(1); };
let answer;
try { answer = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (err) { fail(`cannot read ${file}: ${err.message}`); }

const briefing = JSON.parse(fs.readFileSync(facts, 'utf8')), update = JSON.parse(fs.readFileSync(stage, 'utf8'));
if (!update.mail) fail('run src/run-full-briefing.mjs first');
const { problems, left } = applySorted(update.mail, answer);
if (problems.length) fail(`correct this and run it again:\n  ${problems.slice(0, 12).join('\n  ')}`);
briefing.sections.mail = { buckets: update.mail.buckets, rows: update.mail.rows };
fs.writeFileSync(facts, JSON.stringify(briefing, null, 2));
fs.writeFileSync(stage, JSON.stringify(update, null, 2));
console.log(`Sorted ${update.mail.open.length - left} of ${update.mail.open.length}.${left ? ` The other ${left} stay where a first guess put them; add them to ${file} if they belong elsewhere (see ${SORT_FILE}).` : ''}`);
