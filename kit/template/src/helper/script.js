// The key for your briefing's folder. Put it between the two quotation marks:
var KEY = 'PASTE THE KEY HERE';

/*
 * This script belongs to __EMAIL__ and sends what stands below to its owner's own briefing.
 * To begin, press Run at the top. After that it works by itself, once an hour.
 *
 * What it does, in this order, and nothing else:
 *   1. It looks in the private GitHub folder __REPOSITORY__ whether this account is still to be
 *      read. If not, it takes away what it sent before, switches itself off and stops.
 *   2. It reads __WHAT__.
 *   3. It scrambles that with the briefing's own key and puts it in that folder, in place of what
 *      was there before.
 * It talks to that one folder and to nobody else. It never sends, changes or deletes a mail.
 */
var ACCOUNT = '__EMAIL__', FOLDER = '__REPOSITORY__', PLACE = '__BRANCH__', FILE = 'account.enc';

function start() {
  if (!/^(github_pat_|gh[a-z]_)\w{20,}$/.test(KEY.trim())) stopWith('The key is still missing. Copy it from GitHub and put it in the second line, between the two quotation marks.');
  var here = Session.getEffectiveUser().getEmail().toLowerCase();
  if (here && here !== ACCOUNT) stopWith('This is the account ' + here + '. Please open this page again in the account ' + ACCOUNT + '.');
  var sent = send();
  if (sent === false) stopWith('The briefing does not want to read ' + ACCOUNT + ' at the moment. Tell Claude so.');
  clearClock('send');
  ScriptApp.newTrigger('send').timeBased().everyHours(1).create();
  console.log('DONE. ' + (sent ? sent + ' messages were' : 'Everything was') + ' sent to your briefing. It goes on by itself every hour, and you can close this page.');
}

/** Once an hour. Returns how many messages were sent, or false if this account is not wanted. */
function send() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return 1; // the one before is still at work
  try {
    var briefing = JSON.parse(github('get', '/contents/person.json', null, true));
    var mine = (briefing.accounts || []).filter(function (a) { return a.email.toLowerCase() === ACCOUNT && a.through === 'helper' && (a.reads || ['mail']).length; })[0];
    if (!mine) { stop(); return false; }
    var began = Date.now(), wants = (mine.reads || ['mail']).filter(function (w) { return briefing.sources.indexOf(w) >= 0; }), before = lastTime(briefing.memoryKey);
    var data = { version: 1, email: ACCOUNT, exportedAt: new Date(began).toISOString(), complete: true, threads: [] };
    //#mail
    if (wants.indexOf('mail') >= 0) readMail(data, before, began);
    //#end
    //#calendar
    if (wants.indexOf('calendar') >= 0) data.events = readCalendar(began);
    //#end
    //#drive
    if (wants.indexOf('drive') >= 0) data.files = readFiles(began);
    //#end
    put(seal(JSON.stringify(data), briefing.memoryKey));
    // A full mailbox takes longer than Google allows at once, so it goes on in a minute.
    clearClock('goOn');
    if (!data.complete) ScriptApp.newTrigger('goOn').timeBased().after(60000).create();
    return data.threads.reduce(function (n, t) { return n + t.messages.length; }, 0);
  } finally { lock.releaseLock(); }
}
function goOn() { send(); }

/** Takes away what was sent, and switches this off. You can also choose "stop" at the top and press Run. */
function stop() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  github('delete', '/git/refs/heads/' + PLACE);
  console.log('Switched off. What was sent before is gone from the briefing.');
}
function clearClock(name) { ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === name) ScriptApp.deleteTrigger(t); }); }
function stopWith(words) { throw new Error(words); }

// ── reading ──────────────────────────────────────────────────────────────────
//#mail
function search(query, most) {
  var out = [];
  for (var at = 0; at < most; at += 100) {
    var some = GmailApp.search(query, at, 100);
    out = out.concat(some);
    if (some.length < 100) break;
  }
  return out;
}

function readMail(data, before, began) {
  var kinds = {}, threads = {}, old = {};
  [['CATEGORY_PROMOTIONS', 'promotions'], ['CATEGORY_SOCIAL', 'social'], ['CATEGORY_UPDATES', 'updates'], ['CATEGORY_FORUMS', 'forums']].forEach(function (k) {
    search('category:' + k[1] + ' newer_than:14d', 500).forEach(function (t) { kinds[t.getId()] = k[0]; });
  });
  // The same as the briefing reads elsewhere: the last days, what you sent, and what still lies in the inbox.
  ['newer_than:3d', 'in:sent newer_than:14d', 'in:inbox newer_than:14d -category:promotions -category:social -category:updates'].forEach(function (q) {
    search(q, 500).forEach(function (t) { threads[t.getId()] = t; });
  });
  ((before && before.threads) || []).forEach(function (t) { old[t.id] = t; });
  var me = [ACCOUNT].concat(GmailApp.getAliases().map(function (a) { return a.toLowerCase(); }));
  var list = Object.keys(threads).map(function (id) { return { id: id, thread: threads[id], last: threads[id].getLastMessageDate().getTime(), count: threads[id].getMessageCount() }; });
  list.sort(function (a, b) { return b.last - a.last; });
  list.forEach(function (x) {
    var had = old[x.id];
    if (had && had.last === x.last && had.count === x.count) { data.threads.push(had); return; } // nothing new in it
    if (Date.now() - began > 210000) { data.complete = false; return; }
    data.threads.push({
      id: x.id, last: x.last, count: x.count,
      messages: x.thread.getMessages().slice(-25).filter(function (m) { return !m.isDraft() && !m.isInTrash(); }).map(function (m) { return one(m, x.id, me, kinds[x.id]); })
    });
  });
}

function one(m, thread, me, kind) {
  var from = m.getFrom(), address = (from.match(/<([^<>]+)>\s*$/) || [0, from])[1].trim().toLowerCase(), words = String(m.getPlainBody() || '');
  var labels = [me.indexOf(address) >= 0 ? 'SENT' : 'INBOX'];
  if (kind) labels.push(kind);
  return {
    id: m.getId(), threadId: thread, from: from, to: m.getTo(), cc: m.getCc(), replyTo: m.getReplyTo(), subject: m.getSubject(), date: m.getDate().toISOString(),
    messageId: header(m, 'Message-ID') || header(m, 'Message-Id'), inReplyTo: header(m, 'In-Reply-To'), references: header(m, 'References'),
    snippet: words.replace(/\s+/g, ' ').trim().slice(0, 200), body: words.slice(0, 8000), labelIds: labels,
    attachments: m.getAttachments({ includeInlineImages: false, includeAttachments: true }).map(function (a) { return { filename: a.getName() }; })
  };
}
function header(m, name) { try { return String(m.getHeader(name) || ''); } catch (e) { return ''; } }
//#end
//#calendar

function readCalendar(now) {
  return CalendarApp.getDefaultCalendar().getEvents(new Date(now - 86400000), new Date(now + 31 * 86400000)).slice(0, 500).map(function (e) {
    var day = e.isAllDayEvent(), at = function (d) { return day ? { date: Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd') } : { dateTime: d.toISOString() }; };
    var says = { YES: 'accepted', MAYBE: 'tentative', NO: 'declined', INVITED: 'needsAction' }[String(e.getMyStatus())];
    return {
      summary: e.getTitle(), status: 'confirmed', start: at(day ? e.getAllDayStartDate() : e.getStartTime()), end: at(day ? e.getAllDayEndDate() : e.getEndTime()),
      location: e.getLocation(), description: String(e.getDescription() || '').slice(0, 3000),
      attendees: e.getGuestList().map(function (g) { return { email: g.getEmail(), displayName: g.getName() }; }).concat(says ? [{ email: ACCOUNT, responseStatus: says }] : [])
    };
  });
}
//#end
//#drive

function readFiles(now) {
  var found = DriveApp.searchFiles('modifiedDate > "' + new Date(now - 7 * 86400000).toISOString().slice(0, 19) + '" and trashed = false'), out = [];
  while (found.hasNext() && out.length < 150) { var f = found.next(); out.push({ id: f.getId(), title: f.getName(), mimeType: f.getMimeType(), modifiedTime: f.getLastUpdated().toISOString(), viewUrl: f.getUrl() }); }
  return out;
}
//#end

// ── the folder on GitHub ─────────────────────────────────────────────────────
function github(method, path, body, raw) {
  var options = { method: method, muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + KEY.trim(), Accept: raw === true ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' } };
  if (body) { options.contentType = 'application/json'; options.payload = JSON.stringify(body); }
  for (var i = 0; ; i++) {
    var got = UrlFetchApp.fetch('https://api.github.com/repos/' + FOLDER + path, options), code = got.getResponseCode();
    if (code >= 200 && code < 300) return got.getContentText();
    if (code >= 500 && i < 3) { Utilities.sleep(4000); continue; }
    if (method === 'delete' && (code === 404 || code === 422)) return '';
    if (raw === 'maybe' && code === 404) return null;
    if (code === 401) stopWith('GitHub does not know this key any more. Make a new one and put it in the second line, then press Run.');
    if (code === 403 || code === 404) stopWith('The key does not open ' + FOLDER + '. When you make it, choose that folder under "Only select repositories", and "Read and write" for Contents.');
    stopWith('GitHub did not take it (' + code + '). It is tried again in an hour.');
  }
}

/** One version without a past, so that older mail does not pile up there. */
function put(bytes) {
  var blob = JSON.parse(github('post', '/git/blobs', { content: Utilities.base64Encode(signed(bytes)), encoding: 'base64' })).sha;
  var tree = JSON.parse(github('post', '/git/trees', { tree: [{ path: FILE, mode: '100644', type: 'blob', sha: blob }] })).sha;
  var commit = JSON.parse(github('post', '/git/commits', { message: 'Scrambled', tree: tree, parents: [] })).sha;
  if (github('get', '/git/ref/heads/' + PLACE, null, 'maybe') === null) github('post', '/git/refs', { ref: 'refs/heads/' + PLACE, sha: commit });
  else github('patch', '/git/refs/heads/' + PLACE, { sha: commit, force: true });
}

/** What was sent an hour ago, so that only new mail has to be read. Null if there is nothing or it cannot be opened. */
function lastTime(password) {
  try {
    var tree = github('get', '/git/trees/' + PLACE, null, 'maybe');
    if (tree === null) return null;
    var got = JSON.parse(github('get', '/git/blobs/' + JSON.parse(tree).tree[0].sha));
    return JSON.parse(open(unsigned(Utilities.base64Decode(got.content.replace(/\s/g, ''))), password));
  } catch (e) { return null; }
}

// ── scrambling: AES-256-GCM with a key made by PBKDF2, as the rest of the briefing does it ──
function signed(bytes) { var out = new Array(bytes.length); for (var i = 0; i < bytes.length; i++) out[i] = bytes[i] > 127 ? bytes[i] - 256 : bytes[i]; return out; }
function unsigned(bytes) { var out = new Uint8Array(bytes.length); for (var i = 0; i < bytes.length; i++) out[i] = bytes[i] & 255; return out; }
function join() { var n = 0, i; for (i = 0; i < arguments.length; i++) n += arguments[i].length; var out = new Uint8Array(n); for (n = 0, i = 0; i < arguments.length; i++) { out.set(arguments[i], n); n += arguments[i].length; } return out; }
function letters(s) { return unsigned(Utilities.newBlob(s).getBytes()); }
/** Chance, from Google's own random ids. */
function chance(n) { var s = ''; for (var i = 0; i < 4; i++) s += Utilities.getUuid(); return new MATH.Sha().add(letters(s)).end().slice(0, n); }

function seal(text, password) {
  var salt = chance(16), iv = chance(12), words = unsigned(Utilities.gzip(Utilities.newBlob(text, 'application/json')).getBytes());
  var hidden = MATH.gcm(MATH.pbkdf2(letters(password), salt), iv, words, true);
  return join(letters('BAS1'), salt, iv, hidden.data, hidden.tag);
}
function open(all, password) {
  var end = all.length - 16, out = MATH.gcm(MATH.pbkdf2(letters(password), all.slice(4, 20)), all.slice(20, 32), all.slice(32, end), false);
  for (var i = 0; i < 16; i++) if (out.tag[i] !== all[end + i]) throw new Error('changed on the way');
  return Utilities.ungzip(Utilities.newBlob(signed(out.data), 'application/x-gzip')).getDataAsString();
}

/** The arithmetic of it, the same for everybody. Nothing here reads or sends anything. */
var MATH = (function () {
  var K256 = (function () {
    var out = [], n = 2, prime = function (x) { for (var d = 2; d * d <= x; d++) if (x % d === 0) return false; return true; };
    for (; out.length < 64; n++) if (prime(n)) out.push((Math.pow(n, 1 / 3) % 1) * 4294967296 | 0);
    return new Int32Array(out);
  })();
  var W = new Int32Array(64);
  function Sha() { this.h = new Int32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]); this.rest = new Uint8Array(0); this.size = 0; }
  Sha.prototype.add = function (bytes) {
    var all = join(this.rest, bytes), i = 0;
    for (; i + 64 <= all.length; i += 64) { for (var j = 0; j < 16; j++) W[j] = all[i + 4 * j] << 24 | all[i + 4 * j + 1] << 16 | all[i + 4 * j + 2] << 8 | all[i + 4 * j + 3]; squeeze(this.h); }
    this.rest = all.slice(i); this.size += bytes.length;
    return this;
  };
  Sha.prototype.end = function () {
    var bits = this.size * 8, pad = new Uint8Array((this.rest.length < 56 ? 64 : 128) - this.rest.length);
    pad[0] = 128;
    for (var i = 0; i < 6; i++) pad[pad.length - 1 - i] = Math.floor(bits / Math.pow(256, i)) & 255;
    this.add(pad);
    return spread(this.h);
  };
  function spread(h) { var out = new Uint8Array(32); for (var i = 0; i < 8; i++) { out[4 * i] = h[i] >>> 24; out[4 * i + 1] = h[i] >>> 16; out[4 * i + 2] = h[i] >>> 8; out[4 * i + 3] = h[i]; } return out; }
  /** One round over the sixteen words at the start of W. */
  function squeeze(h) {
    var i, x, y;
    for (i = 16; i < 64; i++) {
      x = W[i - 15]; y = W[i - 2];
      W[i] = W[i - 16] + ((x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ x >>> 3) + W[i - 7] + ((y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ y >>> 10) | 0;
    }
    var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], k = h[7];
    for (i = 0; i < 64; i++) {
      x = k + ((e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7)) + (e & f ^ ~e & g) + K256[i] + W[i] | 0;
      y = ((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + (a & b ^ a & c ^ b & c) | 0;
      k = g; g = f; f = e; e = d + x | 0; d = c; c = b; b = a; a = x + y | 0;
    }
    h[0] = h[0] + a | 0; h[1] = h[1] + b | 0; h[2] = h[2] + c | 0; h[3] = h[3] + d | 0; h[4] = h[4] + e | 0; h[5] = h[5] + f | 0; h[6] = h[6] + g | 0; h[7] = h[7] + k | 0;
  }
  function pbkdf2(password, salt) {
    var key = new Uint8Array(64), i, n;
    key.set(password.length > 64 ? new Sha().add(password).end() : password);
    var inner = new Sha().add(key.map(function (x) { return x ^ 0x36; })), outer = new Sha().add(key.map(function (x) { return x ^ 0x5c; }));
    var u = new Int32Array(8), t = new Int32Array(8), h = new Int32Array(8);
    var digest = new Sha(); digest.h = inner.h.slice(); digest.size = 64;
    var first = digest.add(join(salt, [0, 0, 0, 1])).end(), last = new Sha(); last.h = outer.h.slice(); last.size = 64; last.add(first).end();
    u.set(last.h); t.set(u);
    // Every further round is two short blocks: 32 bytes, their padding, and the length 96 bytes.
    for (n = 1; n < 250000; n++) {
      for (i = 0; i < 8; i++) W[i] = u[i];
      W[8] = 0x80000000 | 0; for (i = 9; i < 15; i++) W[i] = 0; W[15] = 768;
      h.set(inner.h); squeeze(h);
      for (i = 0; i < 8; i++) W[i] = h[i];
      W[8] = 0x80000000 | 0; for (i = 9; i < 15; i++) W[i] = 0; W[15] = 768;
      u.set(outer.h); squeeze(u);
      for (i = 0; i < 8; i++) t[i] ^= u[i];
    }
    return spread(t);
  }

  var BOX = (function () {
    var box = new Uint8Array(256), p = 1, q = 1;
    do {
      p = (p ^ p << 1 ^ (p & 128 ? 0x11b : 0)) & 255;
      q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 255; if (q & 128) q ^= 9;
      box[p] = (q ^ (q << 1 | q >>> 7) ^ (q << 2 | q >>> 6) ^ (q << 3 | q >>> 5) ^ (q << 4 | q >>> 4) ^ 99) & 255;
    } while (p !== 1);
    box[0] = 99;
    return box;
  })();
  var MIX = (function () { var out = new Int32Array(256); for (var i = 0; i < 256; i++) { var s = BOX[i], d = (s << 1 ^ (s & 128 ? 0x11b : 0)) & 255; out[i] = d << 24 | s << 16 | s << 8 | d ^ s; } return out; })();
  function roundKeys(key) {
    var w = new Int32Array(60), i, x, r = 1, sub = function (v) { return BOX[v >>> 24] << 24 | BOX[v >>> 16 & 255] << 16 | BOX[v >>> 8 & 255] << 8 | BOX[v & 255]; };
    for (i = 0; i < 8; i++) w[i] = key[4 * i] << 24 | key[4 * i + 1] << 16 | key[4 * i + 2] << 8 | key[4 * i + 3];
    for (; i < 60; i++) {
      x = w[i - 1];
      if (i % 8 === 0) { x = sub(x << 8 | x >>> 24) ^ r << 24; r = (r << 1 ^ (r & 128 ? 0x11b : 0)) & 255; } else if (i % 8 === 4) x = sub(x);
      w[i] = w[i - 8] ^ x;
    }
    return w;
  }
  function block(w, a, b, c, d, out) {
    var i = 4, x, y, z, v;
    a ^= w[0]; b ^= w[1]; c ^= w[2]; d ^= w[3];
    var turn = function (x, n) { return x >>> n | x << 32 - n; };
    for (var r = 1; r < 14; r++) {
      x = MIX[a >>> 24] ^ turn(MIX[b >>> 16 & 255], 8) ^ turn(MIX[c >>> 8 & 255], 16) ^ turn(MIX[d & 255], 24) ^ w[i++];
      y = MIX[b >>> 24] ^ turn(MIX[c >>> 16 & 255], 8) ^ turn(MIX[d >>> 8 & 255], 16) ^ turn(MIX[a & 255], 24) ^ w[i++];
      z = MIX[c >>> 24] ^ turn(MIX[d >>> 16 & 255], 8) ^ turn(MIX[a >>> 8 & 255], 16) ^ turn(MIX[b & 255], 24) ^ w[i++];
      v = MIX[d >>> 24] ^ turn(MIX[a >>> 16 & 255], 8) ^ turn(MIX[b >>> 8 & 255], 16) ^ turn(MIX[c & 255], 24) ^ w[i++];
      a = x; b = y; c = z; d = v;
    }
    out[0] = (BOX[a >>> 24] << 24 | BOX[b >>> 16 & 255] << 16 | BOX[c >>> 8 & 255] << 8 | BOX[d & 255]) ^ w[i++];
    out[1] = (BOX[b >>> 24] << 24 | BOX[c >>> 16 & 255] << 16 | BOX[d >>> 8 & 255] << 8 | BOX[a & 255]) ^ w[i++];
    out[2] = (BOX[c >>> 24] << 24 | BOX[d >>> 16 & 255] << 16 | BOX[a >>> 8 & 255] << 8 | BOX[b & 255]) ^ w[i++];
    out[3] = (BOX[d >>> 24] << 24 | BOX[a >>> 16 & 255] << 16 | BOX[b >>> 8 & 255] << 8 | BOX[c & 255]) ^ w[i];
  }
  /** The data, scrambled or opened (the same in both directions), and the seal that shows any change to it. */
  function gcm(key, iv, data, closing) {
    var w = roundKeys(key), pad = new Int32Array(4), out = new Uint8Array(data.length), i, j, n;
    var word = function (b, at) { return b[at] << 24 | b[at + 1] << 16 | b[at + 2] << 8 | b[at + 3]; }, a = word(iv, 0), b = word(iv, 4), c = word(iv, 8);
    for (i = 0, n = 2; i < data.length; i += 16, n++) { block(w, a, b, c, n, pad); for (j = 0; j < 16 && i + j < data.length; j++) out[i + j] = data[i + j] ^ pad[j >> 2] >>> 24 - 8 * (j & 3); }
    // The seal: a sum over all blocks, multiplied with a tenth of a table for each half byte.
    block(w, 0, 0, 0, 0, pad);
    var T = [new Int32Array(16), new Int32Array(16), new Int32Array(16), new Int32Array(16)], v = [pad[0], pad[1], pad[2], pad[3]], half = function (v) { var low = v[3] & 1; return [v[0] >>> 1 ^ (low ? 0xe1000000 : 0), v[1] >>> 1 | v[0] << 31, v[2] >>> 1 | v[1] << 31, v[3] >>> 1 | v[2] << 31]; };
    for (i = 8; i > 0; i >>= 1) { for (j = 0; j < 4; j++) T[j][i] = v[j]; v = half(v); }
    for (i = 2; i < 16; i <<= 1) for (n = 1; n < i; n++) for (j = 0; j < 4; j++) T[j][i + n] = T[j][i] ^ T[j][n];
    var R = new Int32Array(16); for (i = 0; i < 16; i++) { v = [0, 0, 0, i]; for (j = 0; j < 4; j++) v = half(v); R[i] = v[0]; }
    var y0 = 0, y1 = 0, y2 = 0, y3 = 0;
    var times = function () {
      var z0 = 0, z1 = 0, z2 = 0, z3 = 0, x = [y3, y2, y1, y0], low, t;
      for (var k = 0; k < 4; k++) for (var s = 0; s < 32; s += 4) {
        low = z3 & 15; z3 = z3 >>> 4 | z2 << 28; z2 = z2 >>> 4 | z1 << 28; z1 = z1 >>> 4 | z0 << 28; z0 = z0 >>> 4 ^ R[low];
        t = x[k] >>> s & 15; z0 ^= T[0][t]; z1 ^= T[1][t]; z2 ^= T[2][t]; z3 ^= T[3][t];
      }
      y0 = z0; y1 = z1; y2 = z2; y3 = z3;
    };
    var hidden = closing ? out : data, last = new Uint8Array(16);
    for (i = 0; i < hidden.length; i += 16) {
      var from = hidden, at = i;
      if (i + 16 > hidden.length) { last.set(hidden.slice(i)); from = last; at = 0; }
      y0 ^= word(from, at); y1 ^= word(from, at + 4); y2 ^= word(from, at + 8); y3 ^= word(from, at + 12); times();
    }
    y2 ^= Math.floor(data.length / 536870912); y3 ^= data.length << 3; times();
    block(w, a, b, c, 1, pad);
    var tag = new Uint8Array(16), y = [y0, y1, y2, y3];
    for (i = 0; i < 16; i++) tag[i] = (y[i >> 2] ^ pad[i >> 2]) >>> 24 - 8 * (i & 3);
    return { data: out, tag: tag };
  }
  return { Sha: Sha, pbkdf2: pbkdf2, gcm: gcm };
})();
