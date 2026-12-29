/**
 * Builds what people set the briefing up from. Run: npm run page
 *
 *   setup/START.md        the text of HANDOVER.md, naming this kit. The page's button opens
 *                         Claude with it, so it must be on main.
 *   setup/mac/contacts.html  pictures for a Mac without contacts. install.sh opens it if texts have
 *                         no names, so it is kept in the project too
 *   dist/setup-page.html  the page itself. It asks three questions (steps.mjs), shows how to do
 *                         each step in moving pictures (guides.mjs), and opens Claude
 *                         with MESSAGE.md, which holds the answers and points to START.md
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { project } from './new-person.mjs';
import { guides } from './guides.mjs';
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
const startAt = () => `https://raw.githubusercontent.com/${project()}/main/setup/START.md`;
/** Without the answers: for a browser that cannot show the questions. Claude asks them then. */
export const openLink = () => `https://claude.ai/code?prompt_url=${encodeURIComponent(startAt())}`;
/** The first message. The page puts the answers in place of {{CHOICE}}. */
export const message = () => read('MESSAGE.md').trim().replace('{{START}}', startAt()).replaceAll('{{REPOSITORY}}', project());
/** For a script in the page: nothing in it can end that script. */
const data = value => JSON.stringify(value).replace(/</g, '\\u003c');
const inPage = f => read(f).replace(/^\/\*\*[\s\S]*?\*\/\n/, '').replace(/^export /gm, '');
const forPage = () => data({ message: message(), safety: SAFETY, sources: SOURCES.map(({ id, name, from, reads, safe, needs }) => ({ id, name, from, reads, safe, needs, brief: BRIEFLY[id] })) });

/** One page with one row of pictures: how the contacts of a phone get on the Mac. */
export const contactsPage = () => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Get your contacts on this Mac</title>
<!-- Built by setup/page.mjs from guides.mjs. Change it there. -->
<style>:root{--ink:#1d1d1f;--soft:#6e6e73;--line:#d2d2d7;--card:#fff;--back:#f5f5f7;--blue:#0071e3}*{box-sizing:border-box}body{margin:0;background:var(--back);color:var(--ink);font:17px/1.5 -apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif}main{max-width:640px;margin:0 auto;padding:48px 20px 64px}h1{font-size:32px;line-height:1.15;margin:0 0 12px}p{margin:0 0 14px}button{font:inherit}
${read('../template/src/helper/guide.css')}</style></head>
<body><main><h1>Get your contacts on this Mac</h1>
<p>Your briefing takes the names of people who text you from the contacts on this Mac. Most of them are not here yet, so it would show only phone numbers.</p>
<div id="guide"></div>
<p style="margin-top:28px">Done? Go back to the Terminal window and press <b>Return</b>.</p></main>
<script>${inPage('../template/src/helper/guide.js')}
document.getElementById('guide').append(makeGuide(${data(guides({ reads: [] }, {}).contacts)}));</script></body></html>
`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const escaped = startText().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  fs.writeFileSync(path.join(kit, 'setup/START.md'), startText());
  fs.writeFileSync(path.join(kit, 'setup/mac/contacts.html'), contactsPage());
  fs.mkdirSync(path.join(kit, 'dist'), { recursive: true });
  fs.writeFileSync(path.join(kit, 'dist/setup-page.html'), read('page.html').replaceAll('{{OPEN}}', openLink()).replace(/\{\{PICTURE (\w+)\}\}/g, picture).replace('{{NAMES}}', () => SOURCES.map(s => `<span>${s.name}</span>`).join('')).replace('{{HELPER}}', () => `<p>${HELPER.reads}</p><p><b>${HELPER.safe}</b></p><p>${HELPER.needs}</p>`).replace('{{SOURCES}}', cards).replace('{{SAFETY}}', () => SAFETY.map(s => `<li>${s}</li>`).join('\n')).replace('{{TEXT}}', () => escaped).replace('{{DATA}}', forPage).replace('{{STEPS}}', () => ['../template/src/helper/guide.js', 'guides.mjs', 'steps.mjs'].map(inPage).join('\n')).replace('{{GUIDE_CSS}}', () => read('../template/src/helper/guide.css')));
  console.log('setup/START.md and dist/setup-page.html are ready.');
}
