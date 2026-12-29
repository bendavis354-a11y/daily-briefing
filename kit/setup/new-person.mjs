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
 * "sources" is what they chose to have read: any of the ids in template/src/sources.mjs.
 * Nothing is read that is not named, so a new copy must name it.
 *
 * Also accepted: "otherNames" (["Mari"], what people call them in mail), "pronouns"
 * ("she/her"; they/them if left out), "calendars" (ids of further calendars to read) and
 * "first" (true: gets new versions before everyone else).
 *
 * "accounts" holds their other accounts, besides "email":
 *   {"email":"maria@farm.example","label":"Farm","through":"helper","reads":["mail"]}
 *       a Google account that Claude cannot connect as well. A script in it sends its mail (src/helper)
 *   {"email":"maria@farm.example","through":"connection","reads":["mail","drive"]}
 *       a Google account that is connected in Claude beside the main one
 *   {"email":"maria@outlook.com","kind":"microsoft"}
 *       the Microsoft account, if there is a Google one too. What is read there follows from "sources"
 * With "reads":[] only the address counts as theirs, for an account of which just the calendar is
 * shared with the main one: its id then stands in "calendars".
 *
 * A copy's page is a private page in the person's own Claude account. Its repository must be private: person.json holds the
 * key to the memory.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { IDS, SOURCES, google, includes, microsoft } from '../template/src/sources.mjs';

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

const ADDRESS = /^[^\s@"'`\\<>]+@[^\s@"'`\\<>]+\.[^\s@"'`\\<>]+$/;

function check(p) {
  const problem = why => { throw new Error(why); };
  if (!/^\p{L}[\p{L} .-]*$/u.test(p.name || '')) problem('"name" is the first name, in letters only');
  for (const n of p.otherNames) if (!/^\p{L}[\p{L} .-]*$/u.test(n)) problem(`"otherNames": ${n} may hold letters only`);
  if (!ADDRESS.test(p.email || '')) problem('"email" is not an address');
  if (!/^[\w ]+\/[\w ]+$/.test(p.pronouns)) problem('"pronouns" must look like they/them');
  if (!Array.isArray(p.sources) || !p.sources.length || p.sources.some(s => !IDS.includes(s))) problem(`"sources" must name what they chose to have read, one or more of: ${IDS.join(', ')}. Ask them first`);
  if (p.calendars.length && !p.sources.includes('calendar')) problem('"calendars" were given, but reading the Google calendar was not chosen');
  if (!Array.isArray(p.accounts)) problem('"accounts" must be a list');
  const known = new Set([p.email.toLowerCase()]);
  for (const a of p.accounts) {
    if (!ADDRESS.test(a?.email || '')) problem(`"accounts": ${a?.email} is not an address`);
    if (known.has(a.email.toLowerCase())) problem(`"accounts": ${a.email} is there twice, or is the main one`);
    known.add(a.email.toLowerCase());
    if (a.label !== undefined && a.label !== a.email && !/^[\p{L}\p{N}][\p{L}\p{N} .&-]{0,23}$/u.test(a.label)) problem(`"accounts": the label of ${a.email} may hold up to 24 letters and numbers`);
    if (!['google', 'microsoft'].includes(a.kind || 'google')) problem(`"accounts": the kind of ${a.email} must be google or microsoft`);
    if (!['connection', 'helper'].includes(a.through || 'connection')) problem(`"accounts": ${a.email} can be read "through" a connection or a helper`);
    if (a.kind === 'microsoft') {
      if (a.through === 'helper') problem(`"accounts": the helper is for Google accounts, and ${a.email} is not one`);
      if (!microsoft(p.sources)) problem(`"accounts": ${a.email} is a Microsoft account, but nothing from Microsoft was chosen`);
    } else {
      for (const r of a.reads ?? ['mail']) if (!['mail', 'calendar', 'drive'].includes(r) || !p.sources.includes(r)) problem(`"accounts": "${r}" of ${a.email} was not chosen in "sources"`);
    }
  }
  const theirs = p.accounts.filter(a => a.kind === 'microsoft').length;
  if (theirs > 1) problem('Only one Microsoft account can be read');
  if (theirs && !google(p.sources)) problem('With nothing from Google the Microsoft account is the main one: give it as "email"');
  if (microsoft(p.sources) && google(p.sources) && !theirs) problem('"accounts" must name the Microsoft account, as {"email":"…","kind":"microsoft"}');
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
const SAID = { mail: 'their Gmail', calendar: 'their Google Calendar', drive: 'their Google Drive', outlook: 'their Outlook email', outlookcal: 'their Outlook calendar', onedrive: 'their OneDrive', texts: 'the text messages their Mac sends' };

/**
 * What the parts of a text can depend on. `mail`, `calendar`, `drive` and `texts` are true for anything
 * of that kind; gmail, gcal and gdrive only for Google's; the others for what they say.
 */
const partsOf = ({ sources, accounts }) => {
  const extra = accounts.filter(a => a.kind !== 'microsoft'), has = id => sources.includes(id);
  return {
    mail: includes(sources, 'mail'), calendar: includes(sources, 'calendar'), drive: includes(sources, 'drive'), texts: has('texts'),
    gmail: has('mail'), gcal: has('calendar'), gdrive: has('drive'), outlook: has('outlook'), outlookcal: has('outlookcal'), onedrive: has('onedrive'),
    google: google(sources), microsoft: microsoft(sources),
    helper: extra.some(a => a.through === 'helper'), connected: extra.some(a => a.through !== 'helper' && (a.reads ?? ['mail']).length)
  };
};

/** Leaves out what is about something they did not choose: {{#mail}} only with mail {{/mail}}, {{^mail}} only without {{/mail}}. */
export function partsFor(text, person) {
  const is = partsOf(person);
  const cut = t => t.replace(/\{\{([#^])(\w+)\}\}([\s\S]*?)\{\{\/\2\}\}/g, (all, sign, id, inside) => {
    if (!(id in is)) throw new Error(`"${id}" is not something a briefing can read`);
    return is[id] === (sign === '#') ? cut(inside) : '';
  });
  return cut(text);
}

/** A short name for an account: "Personal", "Greenfield" for maria@greenfield.org, or the address if that is taken. */
export function labelFor(email, taken = []) {
  const domain = email.split('@')[1].toLowerCase(), word = domain.split('.').slice(0, -1).sort((a, b) => b.length - a.length)[0] || domain;
  const name = /^(gmail|googlemail)\.com$/.test(domain) ? 'Personal' : /^(outlook|hotmail|live|msn)\./.test(domain) ? 'Outlook' : `${word[0].toUpperCase()}${word.slice(1)}`.slice(0, 24);
  return taken.includes(name) ? email : name;
}

/** The blanks in template/ and what goes into them. */
function blanks(p) {
  const calendars = p.calendars.map(c => `\`${c}\``).join(', ');
  const connected = p.accounts.filter(a => a.kind !== 'microsoft' && a.through !== 'helper');
  const of = what => connected.filter(a => (a.reads ?? ['mail']).includes(what)).map(a => `\`${a.email}\``).join(', ');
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
    ALSO_READ_SHORT: calendars && ` The same for ${calendars}.`,
    MORE_MAIL: of('mail') || 'none', MORE_CALENDARS: of('calendar') || 'none', MORE_FILES: of('drive') || 'none',
    ACCOUNTS: listed([p.email, ...p.accounts.map(a => a.email)].map(e => `\`${e}\``)),
    OUTLOOK: p.accounts.find(a => a.kind === 'microsoft')?.email || p.email
  };
}

/** A copy in use from before there was a choice has a key to its memory. It was set up for mail and calendar. */
const withDefaults = (input, inUse = input) => ({ otherNames: [], calendars: [], accounts: [], pronouns: 'they/them', ...(inUse.memoryKey && { sources: ['mail', 'calendar'] }), ...input });

/** What an update may replace: update.mjs lists the same under PROGRAM. */
export function programFor(target, input, release = {}, old = input) {
  const p = withDefaults(input, old);
  check(p);
  const fill = blanks(p);
  fs.cpSync(path.join(kit, 'template'), target, { recursive: true });
  for (const f of fs.readdirSync(path.join(kit, 'template'), { recursive: true }).filter(f => /\.(mjs|js|css|md|json)$/.test(f))) {
    const file = path.join(target, f), text = fs.readFileSync(file, 'utf8');
    fs.writeFileSync(file, (f.endsWith('.md') ? partsFor(text, p) : text).replace(/\{\{([A-Z_]+|[#^/]\w+)\}\}/g, (all, key) => {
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
  const label = !p.accounts.length && !/@(gmail|googlemail)\.com$/i.test(p.email) ? 'Mail' : labelFor(p.email), taken = [label];
  const accounts = p.accounts.map(a => {
    const name = a.label && !taken.includes(a.label) ? a.label : labelFor(a.email, taken);
    taken.push(name);
    return a.kind === 'microsoft' ? { email: a.email, label: name, kind: 'microsoft' } : { email: a.email, label: name, through: a.through || 'connection', reads: a.reads ?? ['mail'] };
  });
  write('person.json', `${JSON.stringify({ name: p.name, otherNames: p.otherNames, email: p.email, label, accounts, timezone: p.timezone, pronouns: p.pronouns, calendars: p.calendars, sources: IDS.filter(s => p.sources.includes(s)), memoryKey: old.memoryKey || crypto.randomBytes(32).toString('base64url'), page: old.page || { slug: '', url: '' }, updates: old.updates || { from, ...(p.first === true && { first: true }) } }, null, 2)}\n`);
}

/** Correct details in a copy that is in use. */
export function changeFor(target, changes, release) {
  const old = JSON.parse(fs.readFileSync(path.join(target, 'person.json'), 'utf8'));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'briefing-change-'));
  try {
    const next = { ...old, ...changes };
    // What belonged to something they do not want read any more goes with it.
    if (next.sources && !changes.calendars && !next.sources.includes('calendar')) next.calendars = [];
    if (next.sources && next.accounts && !changes.accounts) next.accounts = next.accounts.filter(a => a.kind !== 'microsoft' || (microsoft(next.sources) && google(next.sources))).map(a => (a.reads ? { ...a, reads: a.reads.filter(r => next.sources.includes(r)) } : a));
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
