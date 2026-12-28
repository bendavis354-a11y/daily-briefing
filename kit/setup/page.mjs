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

const kit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(kit, 'setup', f), 'utf8');

export const startText = () => read('HANDOVER.md').replaceAll('{{REPOSITORY}}', project());
export const openLink = () => `https://claude.ai/code?prompt_url=${encodeURIComponent(`https://raw.githubusercontent.com/${project()}/main/setup/START.md`)}`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const escaped = startText().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  fs.writeFileSync(path.join(kit, 'setup/START.md'), startText());
  fs.mkdirSync(path.join(kit, 'dist'), { recursive: true });
  fs.writeFileSync(path.join(kit, 'dist/setup-page.html'), read('page.html').replace('{{OPEN}}', openLink()).replace('{{TEXT}}', () => escaped));
  console.log('setup/START.md and dist/setup-page.html are ready.');
}
