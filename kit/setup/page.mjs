/** Builds the page people set the briefing up from: dist/setup-page.html. Run: npm run page */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { project } from './new-person.mjs';

const kit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(kit, 'setup', f), 'utf8');
const text = read('HANDOVER.md').replaceAll('{{REPOSITORY}}', project());
const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
fs.mkdirSync(path.join(kit, 'dist'), { recursive: true });
fs.writeFileSync(path.join(kit, 'dist/setup-page.html'), read('page.html').replace('{{TEXT}}', () => escaped));
console.log('dist/setup-page.html is ready.');
