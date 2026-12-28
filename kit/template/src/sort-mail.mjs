/**
 * Take the agent's sorting of the mail, and the line it wrote for each conversation, into the
 * page and the memory (SORT_FILE says what is asked). Usage: node src/sort-mail.mjs [/tmp/sorted.json]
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
const { problems, left, untold } = applySorted(update.mail, answer);
if (problems.length) fail(`correct this and run it again:\n  ${problems.slice(0, 12).join('\n  ')}`);
Object.assign(briefing.sections.mail, { buckets: update.mail.buckets, rows: update.mail.rows });
fs.writeFileSync(facts, JSON.stringify(briefing, null, 2));
fs.writeFileSync(stage, JSON.stringify(update, null, 2));
console.log(`Sorted ${update.mail.open.length - left} of ${update.mail.open.length}.${left ? ` The other ${left} stay where a first guess put them; add them to ${file} if they belong elsewhere (see ${SORT_FILE}).` : ''}`);
if (update.mail.tell?.length) console.log(`Lines for ${update.mail.tell.length - untold} of ${update.mail.tell.length} conversations.${untold ? ` The other ${untold} show their first words; add them under "lines" in ${file} if that is not what you want.` : ''}`);
