/**
 * The helper that lets a Mac send its owner's messages (setup/mac/), as far as it can be tried
 * without a Mac: with an invented Messages database, and stand-ins for the Mac's own commands.
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MAC = path.join(path.dirname(fileURLToPath(import.meta.url)), 'mac');
const KEY = 'an invented key', COMMIT = 'a'.repeat(40);
const sh = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: 'pipe', ...opts }).toString();
const python = (code, input = '', env = {}) => sh('python3', ['-B', '-c', `import sys, json\nsys.path.insert(0, ${JSON.stringify(MAC)})\nimport texts\n${code}`], { input, env: { ...process.env, ...env }, maxBuffer: 1e8 });

/** As the briefing opens it: src/state-store.mjs. */
function open(buf, key = KEY) {
  assert.equal(buf.subarray(0, 4).toString(), 'BAS1');
  const d = crypto.createDecipheriv('aes-256-gcm', crypto.pbkdf2Sync(key, buf.subarray(4, 20), 250000, 32, 'sha256'), buf.subarray(20, 32));
  d.setAuthTag(buf.subarray(-16));
  return JSON.parse(Buffer.concat([d.update(buf.subarray(32, -16)), d.final()]).toString('utf8'));
}

/** A home folder of an invented Mac with these messages: { chat, handle, mine, text, hours, body, name } */
function mac(messages, { sources = ['texts'], db = true, contacts = true } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'briefing-mac-')), bin = path.join(home, 'bin'), origin = path.join(home, 'origin.git');
  fs.mkdirSync(path.join(home, 'Library/Messages'), { recursive: true });
  fs.mkdirSync(path.join(home, 'Library/Application Support/AddressBook/Sources/one'), { recursive: true });
  fs.mkdirSync(bin);
  if (db) sh('python3', ['-c', `
import json, sqlite3, sys, time
home, messages = sys.argv[1], json.load(sys.stdin)
c = sqlite3.connect(home + '/Library/Messages/chat.db')
c.executescript('''CREATE TABLE message (date INTEGER, is_from_me INTEGER, text TEXT, attributedBody BLOB, handle_id INTEGER);
CREATE TABLE handle (id TEXT); CREATE TABLE chat (chat_identifier TEXT, display_name TEXT); CREATE TABLE chat_message_join (chat_id INTEGER, message_id INTEGER);''')
def row(table, key, value, more=()):
    found = c.execute(f'SELECT ROWID FROM {table} WHERE {key} = ?', (value,)).fetchone()
    return found[0] if found else c.execute(f"INSERT INTO {table} VALUES ({','.join('?' * (1 + len(more)))})", (value, *more)).lastrowid
for m in messages:
    body = bytes.fromhex(m['body']) if m.get('body') else None
    at = int((time.time() - 978307200 - m.get('hours', 1) * 3600) * 1e9)
    mid = c.execute('INSERT INTO message VALUES (?,?,?,?,?)', (at, int(bool(m.get('mine'))), m.get('text'), body, row('handle', 'id', m['handle']) if m.get('handle') else 0)).lastrowid
    c.execute('INSERT INTO chat_message_join VALUES (?,?)', (row('chat', 'chat_identifier', m.get('chat') or m['handle'], (m.get('name', ''),)), mid))
c.commit()
${contacts ? '' : 'sys.exit()'}
a = sqlite3.connect(home + '/Library/Application Support/AddressBook/Sources/one/AddressBook-v22.abcddb')
a.executescript('''CREATE TABLE ZABCDRECORD (Z_PK INTEGER, ZFIRSTNAME TEXT, ZLASTNAME TEXT, ZORGANIZATION TEXT, ZNICKNAME TEXT);
CREATE TABLE ZABCDPHONENUMBER (ZOWNER INTEGER, ZFULLNUMBER TEXT); CREATE TABLE ZABCDEMAILADDRESS (ZOWNER INTEGER, ZADDRESS TEXT);
INSERT INTO ZABCDRECORD VALUES (1, 'Rosa', 'Lind', NULL, NULL), (2, NULL, NULL, 'Fern Nursery', NULL), (3, NULL, NULL, NULL, 'Uncle Bo'), (4, 'Ana', 'One', NULL, NULL), (5, 'Ben', 'Two', NULL, NULL);
INSERT INTO ZABCDPHONENUMBER VALUES (1, '(555) 010-4477'), (2, '+1 555 010 9000'), (2, '555.010.9000'), (3, '0555 0105 555'), (4, '+44 555 010 3333'), (5, '+1 555 010 3333'); INSERT INTO ZABCDEMAILADDRESS VALUES (1, 'Rosa@Example.com');''')
a.commit()`, home], { input: JSON.stringify(messages) });

  sh('git', ['init', '-q', '--bare', '-b', 'main', origin]);
  const work = path.join(home, 'work'), g = (...a) => sh('git', ['-C', work, '-c', 'user.name=a', '-c', 'user.email=a@b.c', ...a]);
  sh('git', ['clone', '-q', origin, work], { stdio: 'pipe' });
  const choose = list => { fs.writeFileSync(path.join(work, 'person.json'), JSON.stringify({ name: 'Maria', sources: list, memoryKey: KEY })); g('add', '.'); g('commit', '-qm', 'x'); g('push', '-q', 'origin', 'HEAD:main'); };
  choose(sources);

  // The Mac's own commands. The app is a script that does what the real one is told to do.
  const command = (name, lines) => fs.writeFileSync(path.join(bin, name), `#!/bin/bash\necho "${name} $*" >> "$HOME/said"\n${lines}\n`, { mode: 0o755 });
  command('uname', 'echo Darwin'); command('xcode-select', 'exit 0'); command('pbcopy', 'cat > "$HOME/clipboard"'); command('open', ''); command('plutil', ''); command('codesign', '');
  command('ssh-keygen', 'while [ "$1" != -f ]; do shift; done; echo secret > "$2"; echo "ssh-ed25519 AAAA Briefing texts" > "$2.pub"');
  command('osacompile', 'mkdir -p "$2/Contents/MacOS"; echo "$4" > "$2/line"; printf \'#!/bin/bash\\n[ -f "$HOME/allowed" ] || { echo "{\\\\"ok\\\\":false,\\\\"why\\\\":\\\\"no-permission\\\\"}" > "$HOME/Library/Application Support/Daily Briefing/last.json"; touch "$HOME/allowed"; exit; }\\npython3 -B "$HOME/Library/Application Support/Daily Briefing/texts.py" send\\n\' > "$2/Contents/MacOS/applet"; chmod +x "$2/Contents/MacOS/applet"');
  command('launchctl', 'case "$1" in kickstart) "$HOME/Applications/Briefing Texts.app/Contents/MacOS/applet" >/dev/null;; esac; exit 0');
  fs.writeFileSync(path.join(home, 'returns'), '\n'.repeat(20));

  const folder = path.join(home, 'Library/Application Support/Daily Briefing');
  const env = { ...process.env, HOME: home, PATH: `${bin}:${process.env.PATH}`, BRIEFING_TTY: path.join(home, 'returns'), BRIEFING_URL: origin, BRIEFING_FROM: `file://${MAC}`, BRIEFING_WAIT: '3', PYTHONDONTWRITEBYTECODE: '1' };
  const has = branch => sh('git', ['ls-remote', origin, `refs/heads/${branch}`]).trim() !== '';
  return {
    home, folder, origin, choose, has,
    install: (...args) => spawnSync('bash', [path.join(MAC, 'install.sh'), ...(args.length ? args : ['friend/daily-briefing-kit', COMMIT, 'maria/daily-briefing'])], { env, cwd: home, encoding: 'utf8' }),
    send: () => JSON.parse(spawnSync('python3', ['-B', path.join(folder, 'texts.py'), 'send'], { env, encoding: 'utf8' }).stdout),
    got: () => open(execFileSync('git', ['-C', origin, 'show', 'texts:texts.enc'], { maxBuffer: 1e8 })),
    commits: () => Number(sh('git', ['-C', origin, 'rev-list', '--count', 'texts'])),
    said: () => fs.readFileSync(path.join(home, 'said'), 'utf8'),
    close: () => fs.rmSync(home, { recursive: true, force: true })
  };
}
const body = words => { const b = Buffer.from(words); return Buffer.concat([Buffer.from('\x04\x0bstreamtyped\x84\x01@\x84\x84\x12NSAttributedString\x00\x84\x84\x08NSObject\x00\x85\x92\x84\x84\x84\x08NSString\x01\x94\x84\x01+', 'latin1'), b.length < 128 ? Buffer.from([b.length]) : Buffer.from([0x81, b.length & 255, b.length >> 8]), b, Buffer.from('\x86\x84\x02iI\x01', 'latin1')]).toString('hex'); };

test('what the Mac scrambles is what the briefing can open', () => {
  const jobs = [0, 1, 15, 16, 17, 100, 70001].map(n => ({ key: crypto.randomBytes(32), iv: crypto.randomBytes(12), plain: crypto.randomBytes(n) }));
  const out = JSON.parse(python('print(json.dumps([texts.gcm(*[bytes.fromhex(x) for x in j]).hex() for j in json.load(sys.stdin)]))', JSON.stringify(jobs.map(j => [j.key, j.iv, j.plain].map(x => x.toString('hex'))))));
  jobs.forEach((j, i) => {
    const c = crypto.createCipheriv('aes-256-gcm', j.key, j.iv);
    assert.equal(out[i], Buffer.concat([c.update(j.plain), c.final(), c.getAuthTag()]).toString('hex'), `${j.plain.length} bytes`);
  });
});

test('codes and short numbers stay on the Mac, ordinary messages do not', () => {
  const ask = list => JSON.parse(python('print(json.dumps([texts.stays_here(h, t) for h, t in json.load(sys.stdin)]))', JSON.stringify(list)));
  const stay = [['+15550104477', 'Your code is 482913'], ['+15550104477', 'G-482913 is your Google verification code.'], ['+15550104477', 'Use 482 913 to sign in'], ['+15550104477', 'Dein Code lautet: 48291'], ['+15550104477', 'Your PIN: 4829.'],
    ['+15550104477', 'code: 482913, do not share'], ['72000', 'Your balance is low'], ['AMAZON', 'Your parcel is here'], ['urn:biz:0a1b2c3d-1111-2222', 'Hello'], ['+4917612345', 'Ihr Bestätigungscode: 123456']];
  const go = [['+15550104477', 'Can you bring 40 chairs at 1500?'], ['+15550104477', 'The code of conduct is ready'], ['rosa@example.com', 'See you at 7'], ['+15550104477', 'Call me at 555-010-4477 about the sign-in sheet'], ['+15550104477', 'The fence is $1250, log in when you can'], ['', 'Yes, I will'], ['+4915112345678', 'Bis 2027!']];
  assert.deepEqual(ask(stay).map((x, i) => x || stay[i]), stay.map(() => true));
  assert.deepEqual(ask(go).map((x, i) => (x ? go[i] : false)), go.map(() => false));
});

test('the whole way: the line in Terminal, the messages, a change of mind, and taking it away', { timeout: 120000 }, () => {
  const m = mac([
    { handle: '+15550104477', text: 'Can you bring the chairs on Friday?', hours: 3 }, { handle: '+15550104477', mine: true, text: 'Yes ', hours: 2 },
    { handle: '5550109000', body: body('The ferns are here 🌿'), hours: 5 }, { handle: 'rosa@example.com', body: body('A long one. '.repeat(40)), hours: 6 },
    { chat: 'chat123', name: 'Choir', handle: '+15550104477', text: 'Rehearsal at 7', hours: 7 }, { chat: 'chat123', name: 'Choir', mine: true, text: 'Good', hours: 6.5 },
    { handle: '+15550104477', text: 'From last week', hours: 60 }, { handle: '+15550107777', text: '\ufffc', hours: 1 },
    { handle: '+15550107777', text: 'Your code is 482913', hours: 1 }, { handle: '72000', text: 'Balance: 12', hours: 1 }, { chat: '72000', mine: true, text: 'STOP', hours: 1 }
  ]);
  try {
    const done = m.install();
    assert.equal(done.status, 0, done.stdout + done.stderr);
    assert.match(done.stdout, /Full Disk Access/, 'it says what to allow');
    assert.match(done.stdout, /7 messages of the last two days/);
    assert.match(done.stdout, /I found names for 3 of the 4 people in them\./);
    assert.doesNotMatch(done.stdout, /One more thing/);
    assert.deepEqual(m.got().names, { people: 4, named: 3, contacts: 'ok' });
    const got = m.got(), by = t => got.messages.find(x => x.text.startsWith(t));
    assert.equal(by('Can you').sender_name, 'Rosa Lind');
    assert.equal(by('The ferns').text, 'The ferns are here 🌿');
    assert.equal(by('The ferns').sender_name, 'Fern Nursery', 'a number written without its country');
    assert.equal(by('A long').text.length, 479);
    assert.equal(by('A long').sender_name, 'Rosa Lind');
    assert.deepEqual([by('Rehearsal').chat_id, by('Rehearsal').chat_name, by('Good').is_from_me], ['chat123', 'Choir', true]);
    assert.ok(Date.now() - Date.parse(got.exportedAt) < 60000);
    assert.doesNotMatch(JSON.stringify(got), /482913|Balance|STOP|last week/);
    assert.equal(fs.statSync(path.join(m.folder, 'key')).mode & 0o77, 0, 'only the owner can read the key');
    assert.match(fs.readFileSync(path.join(m.home, 'Library/LaunchAgents/daily-briefing.texts.plist'), 'utf8'), /Briefing Texts\.app\/Contents\/MacOS\/applet/);
    for (const f of [path.join(m.folder, 'last.json')]) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /chairs|Rosa/, 'no words are left lying about');

    for (let i = 0; i < 3; i++) assert.equal(m.send().ok, true);
    assert.equal(m.commits(), 1, 'earlier messages do not pile up');

    // The line may be used again. What works is not asked for twice.
    fs.writeFileSync(path.join(m.home, 'said'), '');
    assert.equal(m.install().status, 0);
    assert.doesNotMatch(m.said(), /osacompile|ssh-keygen|pbcopy/);

    m.choose(['mail']);
    assert.equal(m.send().why, 'not-chosen');
    assert.equal(m.has('texts'), false, 'the messages go when they are no longer wanted');

    m.choose(['mail', 'texts']);
    assert.equal(m.send().ok, true);
    assert.equal(m.install('--remove').status, 0);
    assert.equal(m.has('texts'), false);
    assert.equal(fs.existsSync(m.folder) || fs.existsSync(path.join(m.home, 'Applications/Briefing Texts.app')) || fs.existsSync(path.join(m.home, 'Library/LaunchAgents/daily-briefing.texts.plist')), false, 'nothing stays behind');
  } finally { m.close(); }
});

const noServer = ['/usr/sbin/sshd', '/usr/bin/ssh', '/usr/bin/ssh-keygen'].some(f => !fs.existsSync(f)) && 'there is no ssh server here';
test('the key opens a real connection, from a folder with a space in its name', { skip: noServer, timeout: 60000 }, async () => {
  // The first version passed every test with a folder in place of GitHub, and got no Mac past step 2.
  const m = mac([{ handle: '+15550104477', text: 'Hello' }]), at = fs.mkdtempSync('/tmp/briefing-ssh-'), file = f => path.join(at, f), port = 20000 + process.pid % 20000;
  let server;
  try {
    assert.equal(m.install().status, 0);
    for (const f of [path.join(m.folder, 'key'), path.join(m.folder, 'key.pub')]) fs.rmSync(f);
    for (const f of [file('host'), path.join(m.folder, 'key')]) sh('/usr/bin/ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', f]);
    fs.copyFileSync(path.join(m.folder, 'key.pub'), file('allowed'));
    fs.writeFileSync(file('conf'), `Port ${port}\nListenAddress 127.0.0.1\nHostKey ${file('host')}\nAuthorizedKeysFile ${file('allowed')}\nStrictModes no\nUsePAM no\nPidFile none\nPermitRootLogin yes\n`);
    fs.mkdirSync('/run/sshd', { recursive: true });
    server = spawn('/usr/sbin/sshd', ['-D', '-f', file('conf'), '-E', file('log')]);
    const git = (...a) => spawnSync('git', ['-C', path.join(m.folder, 'repo.git'), ...a], { encoding: 'utf8' }), own = path.join(m.folder, 'known_hosts');
    git('config', 'remote.origin.url', `ssh://${os.userInfo().username}@127.0.0.1:${port}${m.origin}`);
    fs.writeFileSync(own, `[127.0.0.1]:${port} ${fs.readFileSync(file('host.pub'), 'utf8')}`);
    for (let i = 0; i < 50 && !fs.readFileSync(file('log'), { encoding: 'utf8', flag: 'a+' }).includes('listening'); i++) await new Promise(r => setTimeout(r, 100));
    const there = git('ls-remote', '-q', 'origin', 'HEAD');
    assert.equal(there.status, 0, there.stderr);
    fs.writeFileSync(own, `[127.0.0.1]:${port} ${fs.readFileSync(path.join(m.folder, 'key.pub'), 'utf8')}`);
    assert.notEqual(git('ls-remote', '-q', 'origin', 'HEAD').status, 0, 'nobody else is taken for GitHub');
  } finally { server?.kill(); fs.rmSync(at, { recursive: true, force: true }); m.close(); }
});

test('the messages are read before the first git', () => {
  // Otherwise macOS takes the program for git, which may not read them.
  const order = JSON.parse(python(`did = []
texts.messages = lambda: (did.append('read'), ([], 0, {}))[1]
texts.git = lambda *a, **k: (did.append('git'), b'{"sources": ["texts"], "memoryKey": "k"}')[1]
texts.send()
print(json.dumps(did))`, ''));
  assert.equal(order[0], 'read'); assert.ok(order.includes('git'));
});

test('it says what is wrong instead of going on', { timeout: 120000 }, () => {
  const m = mac([{ handle: '+15550104477', text: 'Hello' }], { sources: ['mail'] });
  try {
    assert.match(m.install('friend/kit', 'main', 'maria/daily-briefing').stderr, /not complete/);
    assert.match(m.install('friend/kit', COMMIT).stderr, /not complete/);
    assert.match(m.install('friend/kit', COMMIT, 'maria/x; rm -rf y').stderr, /not complete/);
    const off = m.install();
    assert.notEqual(off.status, 0);
    assert.match(off.stderr, /not switched on/);
    m.choose(['texts']);
    fs.writeFileSync(path.join(m.home, 'Library/Messages/chat.db'), 'not a database');
    assert.equal(m.send().why, 'no-permission');
    fs.rmSync(path.join(m.home, 'Library/Messages'), { recursive: true });
    assert.equal(m.send().why, 'no-messages');
  } finally { m.close(); }
});

test('without contacts on the Mac it says so, and shows with pictures what to do', { timeout: 120000 }, () => {
  const m = mac([{ handle: '+15550104477', text: 'Hello' }, { handle: '+15550102222', text: 'Hello too' }, { mine: true, handle: '+15550102222', text: 'Hi' }], { contacts: false });
  try {
    const done = m.install();
    assert.equal(done.status, 0, done.stdout + done.stderr);
    assert.match(done.stdout, /One more thing\. I found names for 0 of the 2 people/);
    assert.match(m.said(), /open contacts\.html/);
    assert.match(fs.readFileSync(path.join(m.folder, 'contacts.html'), 'utf8'), /Internet Accounts/);
    assert.match(done.stdout, /Step 4 of 4 is done: 3 messages/);
    assert.deepEqual(m.got().names, { people: 2, named: 0, contacts: 'empty' });
    assert.equal(m.got().messages[0].sender_name, '+15550104477', 'the number stands in for the name');
    fs.mkdirSync(path.join(m.home, 'Library/Application Support/AddressBook/Sources/one'), { recursive: true });
    fs.writeFileSync(path.join(m.home, 'Library/Application Support/AddressBook/Sources/one/AddressBook-v22.abcddb'), 'not a database at all, but long enough to look like one');
    assert.equal(m.send().names.contacts, 'closed');
  } finally { m.close(); }
});

test('a number finds its name however it is written', () => {
  const m = mac([]);
  try {
    const ask = handles => JSON.parse(python('b = texts.contacts()\nprint(json.dumps([texts.name_of(h, b) for h in json.load(sys.stdin)]))', JSON.stringify(handles), { HOME: m.home }));
    assert.deepEqual(ask(['+15550109000', '5550109000', '+495550105555', 'ROSA@example.com', '+15550103333', '+445550103333', '+495550103333', '+15550100000']),
      ['Fern Nursery', 'Fern Nursery', 'Uncle Bo', 'Rosa Lind', 'Ben Two', 'Ana One', '+495550103333', '+15550100000']);
  } finally { m.close(); }
});
