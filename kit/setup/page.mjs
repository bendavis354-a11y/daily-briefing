/**
 * Builds what people set the briefing up from. Run: npm run page
 *
 *   setup/START.md        the text of HANDOVER.md, naming this kit. The page's button opens
 *                         Claude with it, so it must be on main.
 *   dist/setup-page.html  the page itself
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { project } from './new-person.mjs';
import { HELPER, SAFETY, SOURCES } from '../template/src/sources.mjs';

const kit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(kit, 'setup', f), 'utf8');

/** What can be read, in the words of template/src/sources.mjs, for their Claude to show and for the page. */
const FROM = ['Google', 'Microsoft', 'Your Mac'];
const told = () => FROM.map(from => `**From ${from.replace('Your', 'your')}**\n\n${SOURCES.filter(s => s.from === from).map(s => `- **${s.name}** (\`${s.id}\`${s.connector ? `, connection: ${s.connector}` : ', no connection: a helper on their Mac'}). ${s.reads} ${s.use} ${s.safe}${s.needs ? ` ${s.needs}` : ''}`).join('\n')}`).join('\n\n');
/** What stands beside each one while it is closed. Opened, it shows the full words of sources.mjs. */
const BRIEFLY = { mail: 'Finds what needs an answer', calendar: 'Shows your week, and what to prepare', drive: 'Notices changed files and waiting comments', outlook: 'Finds what needs an answer', outlookcal: 'Adds its events to your week', onedrive: 'Notices changed files, Word and Excel included', texts: 'Finds open questions and plans. Needs a Mac' };
const cards = () => FROM.map(from => {
  const its = SOURCES.filter(s => s.from === from), shared = its.length > 1 && [...new Set(its.map(s => s.needs).filter(Boolean))].sort((a, b) => a.length - b.length)[0];
  return `<div class="from"><h3>${from === 'Your Mac' ? 'Your Mac' : from}</h3>${shared ? `<p>${shared}</p>` : ''}<div class="list">${its.map(s => {
    const need = shared ? (s.needs || '').replace(shared, '').trim() : s.needs;
    return `<details><summary><span>${s.name}<small>${BRIEFLY[s.id]}</small></span></summary><div class="say"><p>${s.reads}</p><p>${s.use}</p><p><b>${s.safe}</b></p>${need ? `<p>${need}</p>` : ''}</div></details>`;
  }).join('')}</div></div>`;
}).join('\n');
/** Pictures of an invented person's briefing: setup/pictures. */
const picture = (all, name) => `data:image/webp;base64,${fs.readFileSync(path.join(kit, 'setup/pictures', `${name}.webp`)).toString('base64')}`;
const helper = `${HELPER.reads} ${HELPER.safe} ${HELPER.needs}`;
export const startText = () => read('HANDOVER.md').replaceAll('{{REPOSITORY}}', project()).replace('{{HELPER}}', () => helper).replace('{{SOURCES}}', told).replace('{{SAFETY}}', () => SAFETY.map(s => `- ${s}`).join('\n'));
export const openLink = () => `https://claude.ai/code?prompt_url=${encodeURIComponent(`https://raw.githubusercontent.com/${project()}/main/setup/START.md`)}`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const escaped = startText().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  fs.writeFileSync(path.join(kit, 'setup/START.md'), startText());
  fs.mkdirSync(path.join(kit, 'dist'), { recursive: true });
  fs.writeFileSync(path.join(kit, 'dist/setup-page.html'), read('page.html').replaceAll('{{OPEN}}', openLink()).replace(/\{\{PICTURE (\w+)\}\}/g, picture).replace('{{NAMES}}', () => SOURCES.map(s => `<span>${s.name}</span>`).join('')).replace('{{HELPER}}', () => `<p>${HELPER.reads}</p><p><b>${HELPER.safe}</b></p><p>${HELPER.needs}</p>`).replace('{{SOURCES}}', cards).replace('{{SAFETY}}', () => SAFETY.map(s => `<li>${s}</li>`).join('\n')).replace('{{TEXT}}', () => escaped));
  console.log('setup/START.md and dist/setup-page.html are ready.');
}
