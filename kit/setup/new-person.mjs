/**
 * Make a copy of the briefing for one person: template/ with their details filled in.
 *
 *   node setup/new-person.mjs <folder> '{"name":"Maria","email":"maria@example.com","timezone":"America/Chicago","sources":["mail","calendar"]}' [release.json]
 *   node setup/new-person.mjs --for <person.json> <folder>
 *   node setup/new-person.mjs --change <their folder> '{"timezone":"America/Denver"}' <release.json>
 *
 * --for is what their update.mjs calls: it practises with invented mail and, if that
 * works, writes the new version of what an update may replace. Copies already in use
 * depend on that form, so keep it working. --change corrects a detail in a copy that is in
 * use. It keeps the memory's key and the page, and renews the files no update replaces.
 *
 * "sources" is what they chose to have read: any of mail, calendar, drive and texts
 * (template/src/sources.mjs). Nothing is read that is not named, so a new copy must name it.
 *
 * Also accepted: "otherNames" (["Mari"], what people call them in mail), "pronouns"
 * ("she/her"; they/them if left out), "calendars" (ids of further calendars to read) and
 * "first" (true: gets new versions before everyone else).
 *
 * A copy reads one mailbox, through the Gmail connector, and its page is a private page in
 * the person's own Claude account. Its repository must be private: person.json holds the
 * key to the memory.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { IDS, SOURCES } from '../template/src/sources.mjs';

const kit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const own = f => fs.readFileSync(path.join(kit, 'setup/files', f), 'utf8');

const settings = () => JSON.parse(fs.readFileSync(path.join(kit, 'setup/project.json'), 'utf8'));

/** Where this kit lives, and so where updates come from: setup/project.json. */
export function project() {
  const { repository } = settings();
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository)) throw new Error('setup/project.json must name the GitHub repository of this kit, as "owner/name".');
  return repository;
}

/** Who makes it, from the same file. All three may be left empty: then the page does not mention them. */
export function maker({ maker = '', support = '', contact = '' } = settings()) {
  if (maker && !/^\p{L}[\p{L} .'’-]*$/u.test(maker)) throw new Error('setup/project.json: "maker" is a name, in letters only');
  if (support && !/^https:\/\/[\w.-]+\.[a-z]{2,}(?:\/[\w./~%?=&+-]*)?$/i.test(support)) throw new Error('setup/project.json: "support" must be a link that starts with https://');
  if (contact && !/^[^\s@"'`\\<>]+@[^\s@"'`\\<>]+\.[^\s@"'`\\<>]+$/.test(contact)) throw new Error('setup/project.json: "contact" is not a mail address');
  return { MAKER: maker.replace(/'/g, '’'), SUPPORT: support, CONTACT: contact };
}

function check(p) {
  const problem = why => { throw new Error(why); };
  if (!/^\p{L}[\p{L} .-]*$/u.test(p.name || '')) problem('"name" is the first name, in letters only');
  for (const n of p.otherNames) if (!/^\p{L}[\p{L} .-]*$/u.test(n)) problem(`"otherNames": ${n} may hold letters only`);
  if (!/^[^\s@"'`\\]+@[^\s@"'`\\]+\.[^\s@"'`\\]+$/.test(p.email || '')) problem('"email" is not an address');
  if (!/^[\w ]+\/[\w ]+$/.test(p.pronouns)) problem('"pronouns" must look like they/them');
  if (!Array.isArray(p.sources) || !p.sources.length || p.sources.some(s => !IDS.includes(s))) problem(`"sources" must name what they chose to have read, one or more of: ${IDS.join(', ')}. Ask them first`);
  if (p.calendars.length && !p.sources.includes('calendar')) problem('"calendars" were given, but reading the calendar was not chosen');
  for (const c of p.calendars) if (!/^[^\s`]+$/.test(c)) problem(`"calendars": ${c} is not a calendar id`);
  try { new Intl.DateTimeFormat('en-US', { timeZone: p.timezone || 'missing' }); } catch { problem('"timezone" must be a name like America/Chicago'); }
}

/** What people call them, as a pattern. \b does not work beside an accented letter, so the template uses its own edges. */
function namePattern({ name, otherNames }) {
  const plain = s => s.normalize('NFD').replace(/\p{M}/gu, '');
  const all = [name, ...otherNames].flatMap(n => [n, plain(n)]).map(n => n.toLowerCase().replace(/\./g, '\\.'));
  return `(?:${[...new Set(all)].sort((a, b) => b.length - a.length).join('|')})`;
}

/** "a, b and c" */
const listed = words => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0]);
const SAID = { mail: 'their Gmail', calendar: 'their Google Calendar', drive: 'their Google Drive', texts: 'the text messages their Mac sends' };

/** Leaves out what is about something they did not choose: {{#mail}} only with mail {{/mail}}, {{^mail}} only without {{/mail}}. */
export function partsFor(text, sources) {
  return text.replace(/\{\{([#^])(\w+)\}\}([\s\S]*?)\{\{\/\2\}\}/g, (all, sign, id, inside) => {
    if (!IDS.includes(id)) throw new Error(`"${id}" is not something a briefing can read`);
    return sources.includes(id) === (sign === '#') ? partsFor(inside, sources) : '';
  });
}

/** The blanks in template/ and what goes into them. */
function blanks(p) {
  const calendars = p.calendars.map(c => `\`${c}\``).join(', ');
  return {
    KIT: project(),
    ...maker(),
    NAME: p.name,
    NAME_CAPS: p.name.toUpperCase(),
    NAME_PATTERN: namePattern(p),
    NAMES_JSON: JSON.stringify(['you', ...[p.name, ...p.otherNames].map(n => n.toLowerCase().split(' ')[0])]),
    EMAIL: p.email,
    TIME_ZONE: p.timezone,
    READS: listed(SOURCES.filter(s => p.sources.includes(s.id)).map(s => SAID[s.id])),
    CITY: p.timezone.split('/').at(-1).replace(/_/g, ' '),
    PRONOUNS: p.pronouns,
    ALSO_READ: calendars && ` Do the same for ${calendars}.`,
    ALSO_READ_SHORT: calendars && ` The same for ${calendars}.`
  };
}

/** A copy in use from before there was a choice has a key to its memory. It was set up for mail and calendar. */
const withDefaults = (input, inUse = input) => ({ otherNames: [], calendars: [], pronouns: 'they/them', ...(inUse.memoryKey && { sources: ['mail', 'calendar'] }), ...input });

/** What an update may replace: update.mjs lists the same under PROGRAM. */
export function programFor(target, input, release = {}, old = input) {
  const p = withDefaults(input, old);
  check(p);
  const fill = blanks(p);
  fs.cpSync(path.join(kit, 'template'), target, { recursive: true });
  for (const f of fs.readdirSync(path.join(kit, 'template'), { recursive: true }).filter(f => /\.(mjs|js|css|md|json)$/.test(f))) {
    const file = path.join(target, f), text = fs.readFileSync(file, 'utf8');
    fs.writeFileSync(file, (f.endsWith('.md') ? partsFor(text, p.sources) : text).replace(/\{\{([A-Z_]+|[#^/]\w+)\}\}/g, (all, key) => {
      if (!(key in fill)) throw new Error(`template/${f} has a blank nobody fills: ${all}`);
      return fill[key];
    }));
  }
  fs.writeFileSync(path.join(target, 'kit.json'), `${JSON.stringify({ version: release.version || 0, commit: release.commit || '' }, null, 2)}\n`);
  return p;
}

/** A whole new copy, with the files that stay as they are from then on. `old` is the person.json it replaces. */
export function copyFor(target, input, release, old = {}) {
  if (fs.existsSync(path.join(target, 'person.json'))) throw new Error(`${target} already holds a briefing.`);
  const from = `https://github.com/${project()}`;
  const p = programFor(target, input, release, old);
  const write = (f, data) => { const to = path.join(target, f); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, data); };
  write('update.mjs', own('update.mjs'));
  write('.claude/settings.json', own('settings.json'));
  write('.claude/guard.mjs', own('guard.mjs').replaceAll('NAME', p.name));
  for (const f of ['README.md', 'CLAUDE.md']) write(f, own(f).replaceAll('NAME', p.name).replaceAll('READS', listed(SOURCES.filter(s => p.sources.includes(s.id)).map(s => SAID[s.id]))));
  write('.gitignore', 'node_modules/\npackage-lock.json\ndist/\nbriefing.json\nstate.enc\nrefused.json\nupdate-result.txt\n');
  const label = /@(gmail|googlemail)\.com$/i.test(p.email) ? 'Personal' : 'Mail';
  write('person.json', `${JSON.stringify({ name: p.name, otherNames: p.otherNames, email: p.email, label, timezone: p.timezone, pronouns: p.pronouns, calendars: p.calendars, sources: IDS.filter(s => p.sources.includes(s)), memoryKey: old.memoryKey || crypto.randomBytes(32).toString('base64url'), page: old.page || { slug: '', url: '' }, updates: old.updates || { from, ...(p.first === true && { first: true }) } }, null, 2)}\n`);
}

/** Correct details in a copy that is in use. */
export function changeFor(target, changes, release) {
  const old = JSON.parse(fs.readFileSync(path.join(target, 'person.json'), 'utf8'));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'briefing-change-'));
  try {
    const next = { ...old, ...changes };
    // Other calendars go with the calendar, if they do not want that read any more.
    if (next.sources && !next.sources.includes('calendar')) next.calendars = [];
    copyFor(tmp, next, release, old);
    for (const f of fs.readdirSync(tmp)) {
      fs.rmSync(path.join(target, f), { recursive: true, force: true });
      fs.cpSync(path.join(tmp, f), path.join(target, f), { recursive: true });
    }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

async function main(args) {
  if (args[0] === '--for' && args.length === 3) {
    const person = JSON.parse(fs.readFileSync(args[1], 'utf8'));
    const { practise, practiseWith, essentials } = await import('./practice.mjs');
    // First with mail, which tries most of it, and then with exactly what they chose.
    essentials(await practise({ ...person, sources: ['mail', 'calendar'] }));
    await practiseWith(person, withDefaults(person).sources);
    programFor(path.resolve(args[2]), person);
    console.log('Practised, and written.');
  } else if (args[0] === '--change' && args.length === 4) {
    changeFor(path.resolve(args[1]), JSON.parse(args[2]), JSON.parse(fs.readFileSync(args[3], 'utf8')));
    console.log('Changed. It counts once it is on main.');
  } else if (args.length === 2 || args.length === 3) {
    copyFor(path.resolve(args[0]), JSON.parse(args[1]), args[2] && JSON.parse(fs.readFileSync(args[2], 'utf8')));
    console.log(`The briefing is ready in ${path.resolve(args[0])}. Nothing is published yet.`);
  } else throw new Error('Usage: node setup/new-person.mjs <folder> \'{"name":"…","email":"…","timezone":"…","sources":["…"]}\' [release.json]');
}

// Not awaited here: practice.mjs imports this file, and would wait for it for ever.
if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).catch(err => { console.error(`Error: ${err.message}`); process.exitCode = 1; });
