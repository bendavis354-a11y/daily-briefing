/**
 * Make a copy of this briefing for someone else.
 *
 *   node setup/new-person.mjs <folder> '{"name":"Maria","email":"maria@example.com","timezone":"America/Chicago"}' [release.json]
 *   node setup/new-person.mjs --for <person.json> <folder>
 *
 * The second form is what their update.mjs calls: it practises with invented mail and, if
 * that works, writes the new version of what an update may replace. Copies already in use
 * depend on that form, so keep it working.
 *
 * Also accepted: "otherNames" (["Mari"], what people call them in mail), "pronouns"
 * ("she/her"; they/them if left out) and "calendars" (ids of further calendars to read).
 *
 * The copy is simpler than the original. It reads one mailbox, through the Gmail
 * connector, and its page is a private page in the person's own Claude account. So it
 * needs no password, no public website, no Google app and no GitHub settings. Its
 * repository must be private: person.json holds the key to the memory.
 *
 * Every change below must find the text it replaces, and nothing about the original
 * owner may be left. Otherwise this stops, and setup/new-person.test.mjs fails.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = 'https://github.com/bendavis354-a11y/daily-briefing'; // where updates come from
const STEPS = ['run-kind', 'run-full-briefing', 'save-connector-results', 'merge-narrative', 'render-briefing', 'render-stories', 'run-state-update'];
const read = p => fs.readFileSync(path.join(repo, p), 'utf8');

/** The scripts a run uses, and everything they import. */
function scripts() {
  const seen = new Set();
  const visit = f => {
    if (seen.has(f)) return;
    seen.add(f);
    for (const m of read(f).matchAll(/from '\.\/([\w-]+\.mjs)'/g)) visit(`src/${m[1]}`);
  };
  STEPS.forEach(s => visit(`src/${s}.mjs`));
  return [...seen];
}

function check(p) {
  const problem = why => { throw new Error(why); };
  if (!/^\p{L}[\p{L} .-]*$/u.test(p.name || '')) problem('"name" is the first name, in letters only');
  for (const n of p.otherNames || []) if (!/^\p{L}[\p{L} .-]*$/u.test(n)) problem(`"otherNames": ${n} may hold letters only`);
  if (!/^[^\s@"'`\\]+@[^\s@"'`\\]+\.[^\s@"'`\\]+$/.test(p.email || '')) problem('"email" is not an address');
  try { new Intl.DateTimeFormat('en-US', { timeZone: p.timezone || 'missing' }); } catch { problem('"timezone" must be a name like America/Chicago'); }
}

/** What people call them, as a pattern. \b does not work beside an accented letter. */
function namePattern({ name, otherNames = [] }) {
  const plain = s => s.normalize('NFD').replace(/\p{M}/gu, '');
  const all = [name, ...otherNames].flatMap(n => [n, plain(n)]).map(n => n.toLowerCase().replace(/\./g, '\\.'));
  return `(?:${[...new Set(all)].sort((a, b) => b.length - a.length).join('|')})`;
}
const BEFORE = '(?<![a-z\\u00c0-\\u024f])', AFTER = '(?![a-z\\u00c0-\\u024f])';

const withDefaults = input => ({ otherNames: [], calendars: [], pronouns: 'they/them', ...input });
const writeIn = target => (f, data) => { const to = path.join(target, f); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, data); };

/** What an update may replace: update.mjs lists the same under PROGRAM. */
export function programFor(target, input, release = {}) {
  const p = withDefaults(input);
  check(p);
  p.label = /@(gmail|googlemail)\.com$/i.test(p.email) ? 'Personal' : 'Mail';
  const NAME = namePattern(p), city = p.timezone.split('/').at(-1).replace(/_/g, ' ');

  const files = {};
  for (const f of [...scripts(), 'src/page/page.css', 'src/page/page.js', 'schemas/briefing.schema.json', 'prompts/routine-prompt.md', 'prompts/update-prompt.md', 'prompts/action-kits.md']) files[f] = read(f);
  /** Replace text that must be there, once. */
  const swap = (file, from, to) => {
    const parts = files[file].split(from);
    if (parts.length !== 2) throw new Error(`setup: ${file} should hold this once, found ${parts.length - 1}: ${from.slice(0, 90)}`);
    files[file] = parts.join(to);
  };
  /** Replace from the start of one passage up to the start of another. */
  const passage = (file, from, until, to) => {
    const a = files[file].indexOf(from), b = files[file].indexOf(until, a + 1);
    if (a < 0 || b < 0) throw new Error(`setup: ${file} no longer holds the passage "${from.slice(0, 60)}"`);
    files[file] = files[file].slice(0, a) + to + files[file].slice(b);
  };

  // ── one mailbox, read through the connector ────────────────────────────────
  swap('src/accounts.mjs', 'export function loadAccounts(raw = process.env.GMAIL_ACCOUNTS_JSON) {', `import { accountsJson } from './person.mjs';\n\nexport function loadAccounts(raw = accountsJson) {`);
  swap('src/gmail-api.mjs', `defaultAccount = 'bendavis354@gmail.com'`, 'defaultAccount = loadAccounts()[0].email');
  swap('src/run-full-briefing.mjs', 'if (!clientId || !clientSecret) throw', 'if (accounts.some(a => !isConnectorAccount(a)) && (!clientId || !clientSecret)) throw');
  swap('src/run-full-briefing.mjs', `  if (acctEmail.includes('heartspring') || acctEmail.includes('biodynamics')) return true;\n`, '');
  swap('src/render-briefing.mjs', `  if (email.includes('biodynamics')) cls = 'tag-bda';\n  else if (email.includes('heartspring')) cls = 'tag-hs';\n  else if (email)`, '  if (email)');
  swap('src/render-briefing.mjs', `  if (e.includes('biodynamics')) return { label: 'BIODYNAMICS', cls: 'tag-bda' };\n  if (e.includes('heartspring')) return { label: 'HEARTSPRING', cls: 'tag-hs' };\n`, '');
  swap('src/render-briefing.mjs', `  if (id.includes('biodynamics')) return 'var(--bda)';\n  if (id.includes('heartspring')) return 'var(--hs)';\n`, '');
  swap('src/render-stories.mjs', `    if (e.includes('biodynamics')) return { id: 'bd', name: 'Biodynamics' };\n    if (e.includes('heartspring')) return { id: 'hs', name: 'Heartspring' };\n    if (/@(gmail|googlemail)\\.com$/.test(e)) return { id: 'me', name: 'Personal' };`,
    `    if (e === accounts[0]?.email.toLowerCase()) return { id: 'me', name: accounts[0].label || 'Mail' };`);
  swap('src/page-facts.mjs', 'const isPersonal = a => /@(gmail|googlemail)\\.com$/i.test(a.email);', 'const isPersonal = () => true; // the connector reads it, whatever its address');

  // The session can start in a folder above this one, as it does during the setup.
  swap('src/save-connector-results.mjs', `const root = path.join(os.homedir(), '.claude/projects', process.cwd().replace(/[^A-Za-z0-9]/g, '-'));`,
    `const recordOf = dir => path.join(os.homedir(), '.claude/projects', dir.replace(/[^A-Za-z0-9]/g, '-'));
  let started = process.cwd();
  while (!fs.existsSync(recordOf(started)) && started !== path.dirname(started)) started = path.dirname(started);
  const root = recordOf(started);`);

  // ── the page: private, in Claude, with nothing to unlock or fetch ───────────
  swap('src/state-store.mjs', 'process.env.STATE_ENCRYPTION_KEY || process.env.BRIEFING_PASSWORD;', 'person.memoryKey;');
  swap('src/state-store.mjs', `import { emptyState } from './drive-state.mjs';`, `import { emptyState } from './drive-state.mjs';\nimport { person } from './person.mjs';`);
  swap('src/state-store.mjs', `if (!pw) throw new Error('No STATE_ENCRYPTION_KEY or BRIEFING_PASSWORD set — cannot encrypt/decrypt state.');`, `if (!pw) throw new Error('person.json holds no memoryKey, so the memory cannot be opened.');`);
  // A download of the main branch alone would not see the memory, start empty and then
  // overwrite it. So fetch it by its full name, and go on without it only if there is none.
  passage('src/state-store.mjs', `  try {\n    execFileSync('git', ['fetch', 'origin', STATE_BRANCH]`, '  let buf;', `  const git = args => execFileSync('git', args, { cwd, stdio: 'pipe' }).toString();
  let saved;
  try {
    saved = git(['ls-remote', 'origin', \`refs/heads/\${STATE_BRANCH}\`]).trim();
    if (saved) git(['fetch', 'origin', \`+refs/heads/\${STATE_BRANCH}:refs/remotes/origin/\${STATE_BRANCH}\`]);
  } catch (err) {
    throw new Error(\`The memory could not be reached, and starting without it would replace it. Try again. (\${(err.stderr || err.message).toString().trim().split('\\n').at(-1)})\`);
  }
  if (!saved) { console.log(\`No \${STATE_BRANCH} branch yet, so this is the first briefing.\`); return emptyState(); }
`);
  passage('src/state-store.mjs', '  try {\n    buf = execFileSync(', '  const state = decryptState(buf); // throws', `  buf = execFileSync('git', ['show', \`origin/\${STATE_BRANCH}:\${STATE_FILE}\`], { cwd, maxBuffer: 64 * 1024 * 1024 });
`);
  swap('src/render-stories.mjs', '<title>Daily briefing, ${esc(longDay(today))}</title>', '<title>Daily briefing</title>\n<meta name="claude:search" content="A private daily briefing: the bottom line, the week ahead, one story for each open matter with its sources, and a list of tasks to tick off.">');
  swap('src/render-stories.mjs', '<button type="button" class="check" id="check">Check for updates</button>', '<button type="button" id="check" hidden></button>');
  swap('src/render-stories.mjs', `const personal = accounts.find(a => acct(a.email).id === 'me')?.email || '';`, `const personal = accounts[0]?.email || '';`);
  swap('src/render-stories.mjs', 'Nothing is sent or scheduled for you.<p id="link-pref" hidden></p>', 'Nothing is sent or scheduled for you. Version ${version}.');
  swap('src/render-stories.mjs', `import { clock, clockAt,`, `import { version } from './person.mjs';\nimport { clock, clockAt,`);
  swap('src/render-stories.mjs', 'When your mail, texts or calendar show one is done', 'When your mail or calendar shows one is done');
  swap('src/link-routing.mjs', '    if (IS_IOS) {', '    if (false) { // the page cannot open an app from inside Claude');
  // No texts are collected, so their absence is not news.
  swap('src/page-facts.mjs', ` : 'Your texts could not be read, so none are here.');`, ` : '');`);
  swap('src/page-facts.mjs', `if (accounts.some(isPersonal) && !s.personalCalendar) out.push('Your personal calendar was not read, so the week may be missing things.');\n  return out;`,
    `if (accounts.some(isPersonal) && !s.personalCalendar) out.push('Your calendar was not read, so the week may be missing things.');\n  return out.filter(Boolean);`);
  passage('src/run-full-briefing.mjs', `} else {\n  imessageSection.push({\n    id: 'imsg-missing-notice',`, `// Token expiry is the likeliest`, '}\n\n');

  // ── the time zone ──────────────────────────────────────────────────────────
  // This one tried the two New York offsets only, and was wrong everywhere else.
  passage('src/scheduling.mjs', '/** A New York wall-clock time as an instant', 'function statedDay(', `/** A local wall-clock time as an instant, whatever zone this runs in. */
function instant(day, hour, minute) {
  const wanted = Date.parse(\`\${day}T\${pad(hour)}:\${pad(minute)}:00Z\`);
  const shownAt = ms => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms)).map(x => [x.type, x.value]));
    return Date.parse(\`\${p.year}-\${p.month}-\${p.day}T\${p.hour}:\${p.minute}:00Z\`);
  };
  let at = wanted;
  for (let i = 0; i < 2; i++) at += wanted - shownAt(at); // twice, for a clock change in between
  return new Date(at).toISOString();
}

`);

  // ── the name, where the scripts look for it ────────────────────────────────
  swap('src/continuity.mjs', '[ ,]+)?ben(?:jamin)?\\s*', `[ ,]+)?${NAME}\\s*`);
  swap('src/continuity.mjs', '/\\bben(?:jamin)?\\b/i', `/${BEFORE}${NAME}${AFTER}/i`);
  swap('src/asks.mjs', '/\\bben(?:jamin)?\\b/i', `/${BEFORE}${NAME}${AFTER}/i`);
  swap('src/run-full-briefing.mjs', '/\\bben\\b/i', `/${BEFORE}${NAME}${AFTER}/i`);
  swap('src/thread-digest.mjs', `/\\bben(?:'s|’s) (?:`, `/${BEFORE}${NAME}(?:'s|’s) (?:`);
  swap('src/thread-digest.mjs', `\`\\bben(?:'s|’s)?\\b[^.;]`, `\`${BEFORE}${NAME}(?:'s|’s)?${AFTER}[^.;]`);
  swap('src/thread-digest.mjs', 'from ben\\b`', `from ${NAME}${AFTER}\``);
  swap('src/stories.mjs', `['you', 'ben']`, JSON.stringify(['you', ...[p.name, ...p.otherNames].map(n => n.toLowerCase().split(' ')[0])]));

  // ── the instructions ───────────────────────────────────────────────────────
  const R = 'prompts/routine-prompt.md', U = 'prompts/update-prompt.md';
  const publish = `Publish the page first: \`dist/stories.plain.html\` as the \`index.html\` of the
artifact named in \`person.json\` (\`page.slug\`), as a new version of that same page. Use the
session's artifact tools: \`get_artifact\` for the live version, then \`publish_files\` with
\`slug\`, \`base_version\` and the file's full path. Never make a second page, share this one, or
change who can see it. If it cannot be published, carry on with the memory and say so at the
end, with the reason.`;
  passage(R, 'Ben operates three accounts', 'This routine runs one or more times', `Everything comes from one mailbox, \`${p.email}\`, and its Google calendar, both read through
the connectors. Use that address wherever \`account\` is asked for. No texts are collected,
so never write that texts are missing. The scheduled task's own message may say more about
who Ben is and what matters most.

Where these instructions say he, him or his about Ben, the right pronouns are
${p.pronouns}. On the page itself Ben is "you" or goes by name.

`);
  swap(R, `Between runs a background job republishes the volatile
facts a few times a day, and the page's "Check for updates" button pulls them —
so the analysis you write is the part that must hold until the next run.`, 'Nothing changes on the page between runs, so what you write must hold until the next one.');
  swap(R, `- Do not push to \`main\`. Publish only with the STEP 5 scripts, which write to
  \`claude/briefing\`.`, '- Do not push to `main`. Save and publish only as STEP 5 says.');
  swap(R, `If data is missing (stale texts, failed scan),`, 'If data is missing (a failed scan),');
  passage(R, '1. `search_threads` across the WHOLE mailbox', '   - `newer_than:2d`', '1. `search_threads` across the WHOLE mailbox:\n');
  swap(R, `Most of this
   mail is a copy of what the scripts read in the work accounts; Step 2 names the few
   threads that only this mailbox has.`, 'Step 2 names\n   the threads worth reading in full.');
  swap(R, 'today to 30 days ahead, `pageSize` 250. If it must', `today to 30 days ahead, \`pageSize\` 250.${p.calendars.length ? ` Do the same for ${p.calendars.map(c => `\`${c}\``).join(', ')}.` : ''} If it must`);
  swap(R, `Scans Workspace mailboxes over OAuth, merges personal connector mail, dedupes
across accounts, scans calendars, loads texts, writes \`briefing.json\` and the
state payloads.`, 'It puts the saved mail and calendar together and writes `briefing.json` and the state\npayloads.');
  swap(R, `This step makes many Gmail API calls and can take a few minutes. Run it with a
10-minute command timeout (timeout: 600000). Do not kill and re-run it midway —
if it fails, read the error output first; every network call has a 30s timeout,
so a genuine failure reports itself rather than hanging.`, 'If it fails, read the error output first.');
  swap(R, 'It holds what Ben wrote since the last\nbrief from all three accounts,', 'It holds what Ben wrote since the last\nbrief,');
  swap(R, `- Balance the three accounts; do not let one loud account crowd out the others.
  Personal matters that are waiting on Ben qualify as priority items.`, '- Balance work and personal matters. A personal one that is waiting on Ben qualifies too.');
  swap(R, 'typically replies to Krebs within', 'typically replies to Lena within');
  swap(R, 'The same `brief.json` also fills the main page, `index.html`: one story per matter,', 'The same `brief.json` fills the page: one story per matter,');
  swap(R, ' `actionKit` is shown on both pages.', '');
  passage(R, 'npm run build # validates', 'Tomorrow\'s edition decrypts', `npm run build # validates, then writes dist/stories.plain.html
\`\`\`
If the build fails, fix the brief and retry. Never publish a broken page.

## STEP 5 — Publish the page and save the memory
${publish}

Then:
\`\`\`bash
node src/run-state-update.mjs   # merges the run into the memory, writes encrypted state.enc
node src/save-memory.mjs        # saves it to the claude/briefing branch
\`\`\`
Never push to \`main\`. Do not hand-copy any state content; the scripts own the bytes.

`);
  swap(U, '`pageSize` 250.\n\nThen', `\`pageSize\` 250.${p.calendars.length ? ` The same for ${p.calendars.map(c => `\`${c}\``).join(', ')}.` : ''}\n\nThen`);
  swap(U, '- Never push to `main`. Publish only with the scripts in step 4. Never commit', '- Never push to `main`. Publish only as step 4 says. Never commit');
  swap(U, 'Do not guess anyone\'s pronouns.', `Do not guess anyone's pronouns. Ben's are ${p.pronouns}, also where this text says he.`);
  swap(U, '"No reply from Cooney"', '"No reply from Lena"');
  passage(U, 'node src/run-state-update.mjs\n', '## 5.', `\`\`\`
${publish}

Then save the memory:
\`\`\`bash
node src/run-state-update.mjs
node src/save-memory.mjs
\`\`\`

`);

  // ── the rest: whatever still names the first owner or New York ──────────────
  for (const f of Object.keys(files)) {
    files[f] = files[f]
      .replaceAll('America/New_York', p.timezone).replace(/\bNew York\b/g, city).replace(/\bnewYork\b/g, 'localDay')
      .replaceAll('bendavis354@gmail.com', p.email).replaceAll('ben@heartspringgardens.org', 'the work account').replaceAll('heartspringgardens.org', 'the garden\'s site')
      .replace(/\b(?:Heartspring|Biodynamics)\b/g, 'work')
      .replaceAll('ben-assistant-state', 'briefing-state').replaceAll('ben-briefing', 'daily-briefing').replaceAll('ben-answers', 'own-answers')
      .replace(/\bBen\b/g, p.name).replace(/\bBEN\b/g, p.name.toUpperCase());
  }
  files['src/continuity.mjs'] = files['src/continuity.mjs'].replace(/\bben\b/g, 'owner'); // a variable there

  // All checked before anything is written.
  for (const [f, text] of Object.entries(files)) {
    const left = text.split('\n').find(l => /bendavis|heartspring|biodynamic|\bben(?:jamin)?\b/i.test(l.replaceAll(p.email, '').replace(new RegExp(NAME, 'gi'), '')));
    if (left) throw new Error(`setup: ${f} still names the first owner: ${left.trim().slice(0, 140)}`);
  }
  const write = writeIn(target), own = f => read(`setup/files/${f}`);
  for (const [f, text] of Object.entries(files)) write(f, text);
  for (const f of ['schibsted-grotesk.woff2', 'schibsted-grotesk-LICENSE.txt']) write(`assets/${f}`, fs.readFileSync(path.join(repo, 'assets', f)));
  write('src/person.mjs', own('person.mjs'));
  write('src/save-memory.mjs', own('save-memory.mjs'));
  write('package.json', `${JSON.stringify({ private: true, type: 'module', scripts: { build: 'node src/render-briefing.mjs && node src/render-stories.mjs' }, dependencies: JSON.parse(read('package.json')).dependencies }, null, 2)}\n`);
  write('kit.json', `${JSON.stringify({ version: release.version || 0, commit: release.commit || '' }, null, 2)}\n`);
  return p;
}

/** A whole new copy, with the files that stay as they are from then on. */
export function copyFor(target, input, release) {
  if (fs.existsSync(path.join(target, 'person.json'))) throw new Error(`${target} already holds a briefing. Edit its person.json instead of running this again.`);
  const p = programFor(target, input, release);
  const write = writeIn(target), own = f => read(`setup/files/${f}`);
  write('update.mjs', own('update.mjs'));
  write('.claude/settings.json', own('settings.json'));
  write('README.md', own('README.md').replaceAll('NAME', p.name));
  write('.gitignore', 'node_modules/\npackage-lock.json\ndist/\nbriefing.json\nstate.enc\nrefused.json\n');
  write('person.json', `${JSON.stringify({ name: p.name, otherNames: p.otherNames, email: p.email, label: p.label, timezone: p.timezone, pronouns: p.pronouns, calendars: p.calendars, memoryKey: crypto.randomBytes(32).toString('base64url'), page: { slug: '', url: '' }, updates: { from: SOURCE } }, null, 2)}\n`);
}

async function main(args) {
  if (args[0] === '--for' && args.length === 3) {
    const person = JSON.parse(fs.readFileSync(args[1], 'utf8'));
    const { practise, essentials } = await import('./practice.mjs');
    essentials(await practise(person));
    programFor(path.resolve(args[2]), person);
    console.log('Practised, and written.');
  } else if (args.length === 2 || args.length === 3) {
    copyFor(path.resolve(args[0]), JSON.parse(args[1]), args[2] && JSON.parse(fs.readFileSync(args[2], 'utf8')));
    console.log(`The briefing is ready in ${path.resolve(args[0])}. Nothing is published yet.`);
  } else throw new Error('Usage: node setup/new-person.mjs <folder> \'{"name":"…","email":"…","timezone":"…"}\' [release.json]');
}

// Not awaited here: practice.mjs imports this file, and would wait for it for ever.
if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).catch(err => { console.error(`Error: ${err.message}`); process.exitCode = 1; });
