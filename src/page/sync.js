// Keeps what Ben ticks the same on every device, and where the briefing can read it.
//
// The page is a file with no server behind it, so each browser only ever knew its own
// ticks. Once he sets this up they are also kept, encrypted with the briefing's
// password, in the text of one GitHub issue: any device can read that without signing
// in, and the runs read it before they write (ticks.mjs).
//
// Writing takes a key that can edit issues of this one repository and nothing else. It has
// no end date. He pastes it once. It is stored in the same encrypted text, so his other devices find it
// there, and it is never kept in the open.
//
// Two devices can change things at the same time or without a connection. Every change
// therefore carries its moment, the later one wins, and a device sends again whatever
// it finds missing.
function makeTickSync(env) {
  'use strict';
  var API = 'https://api.github.com/repos/' + env.repo + '/issues';
  var OWNER = env.repo.split('/')[0].toLowerCase();
  var LOG = 'briefing.sync.log.v1', WHERE = 'briefing.sync.issue.v1';
  // What is shared, under the names the pages have always kept it by in the browser.
  var STORES = {
    done: 'briefing.tasks.done.v1', undone: 'briefing.tasks.undone.v1', auto: 'briefing.tasks.auto.v1',
    aside: 'briefing.tasks.aside.v1', steps: 'briefing.kit.steps.v1', dropped: 'briefing.proposals.dismissed.v1',
    projects: 'briefing.projects.v1', own: 'briefing.tasks.own.v1', later: 'briefing.tasks.later.v1',
    parts: 'briefing.projects.parts.v1', files: 'briefing.files.v1'
  };
  var KEEP = 45 * 86400000; // as long as an open task lives
  var ROOM = 60000; // an issue holds 65,536 characters
  var json = JSON.stringify;

  function get(name) { try { return JSON.parse(env.storage.getItem(name)) || {}; } catch (e) { return {}; } }
  function put(name, value) { try { env.storage.setItem(name, json(value)); } catch (e) {} }

  // ── the log: for each entry its value (null once taken away) and its moment ──
  /** When an entry was made, as far as it says so itself. */
  function madeAt(value) {
    if (typeof value === 'number') return value;
    return (typeof value === 'string' ? Date.parse(value) : 'aside' in value ? Date.parse(value.at) : value.on) || env.now();
  }
  /** Too old to keep. What he put off for months counts from the day it comes back. */
  function past(entry, now) { return Math.max(entry[1], Date.parse((entry[0] || {}).until) || 0) < now - KEEP; }
  /**
   * Compare the stores with the log and write down what has changed since. When he sets this
   * up, the briefing has never heard of his tasks and projects here, however old they are.
   */
  function note(first) {
    var log = get(LOG), now = env.now(), changed = false;
    Object.keys(STORES).forEach(function (s) {
      var is = get(STORES[s]), was = log[s] = log[s] || {};
      Object.keys(is).forEach(function (id) {
        var old = was[id];
        if (old && json(old[0]) === json(is[id])) return;
        // Ticks from before there was a log keep their own time. A change is always
        // later than what it changes, even where the other device's clock runs ahead.
        var at = old ? Math.max(now, old[1] + 1) : madeAt(is[id]);
        if (past([is[id], at], now)) {
          if (!first || ['own', 'projects', 'parts'].indexOf(s) < 0 || is[id].gone) return;
          at = now;
        }
        was[id] = [is[id], at];
        changed = true;
      });
      Object.keys(was).forEach(function (id) {
        if (past(was[id], now)) delete was[id];
        else if (was[id][0] !== null && !(id in is)) { was[id] = [null, Math.max(now, was[id][1] + 1)]; changed = true; }
      });
    });
    put(LOG, log);
    return changed;
  }
  /** Take over whatever is newer there. True if anything here is different now. */
  function merge(theirs) {
    var log = get(LOG), now = env.now(), fresh = false;
    Object.keys(STORES).forEach(function (s) {
      var mine = log[s] = log[s] || {}, is = get(STORES[s]), touched = false;
      Object.keys((theirs || {})[s] || {}).forEach(function (id) {
        var them = theirs[s][id], me = mine[id];
        if (!Array.isArray(them) || past(them, now)) return;
        if (me && (me[1] > them[1] || (me[1] === them[1] && json(me[0]) >= json(them[0])))) return;
        mine[id] = them;
        if (json(id in is ? is[id] : null) === json(them[0])) return;
        if (them[0] === null) delete is[id]; else is[id] = them[0];
        touched = true;
      });
      if (touched) { put(STORES[s], is); fresh = true; }
    });
    put(LOG, log);
    return fresh;
  }
  /** True if the log here holds something theirs does not. `from` is where theirs was cut off for room. */
  function missing(theirs, from) {
    var log = get(LOG);
    return Object.keys(STORES).some(function (s) {
      var there = (theirs || {})[s] || {};
      return Object.keys(log[s] || {}).some(function (id) { return log[s][id][1] >= (from || 0) && !(there[id] && there[id][1] >= log[s][id][1]); });
    });
  }

  // ── the encrypted text ──────────────────────────────────────────────────────
  // The container the other files use: "BAS1" | salt(16) | iv(12) | ciphertext | tag(16).
  var salt = env.crypto.getRandomValues(new Uint8Array(16)), keys = {};
  function keyFor(password, s) {
    var name = password + '|' + s;
    return keys[name] || (keys[name] = env.crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']).then(function (material) {
      return env.crypto.subtle.deriveKey({ name: 'PBKDF2', salt: s, iterations: 250000, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    }));
  }
  async function through(bytes, stream) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer()); }
  async function seal(plain) {
    var iv = env.crypto.getRandomValues(new Uint8Array(12));
    var box = new Uint8Array(await env.crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, await keyFor(env.password(), salt), plain));
    var all = new Uint8Array(32 + box.length), text = '';
    all.set([66, 65, 83, 49]); all.set(salt, 4); all.set(iv, 20); all.set(box, 32);
    for (var i = 0; i < all.length; i += 8192) text += String.fromCharCode.apply(null, all.subarray(i, i + 8192));
    return btoa(text);
  }
  /** The bytes in a text, or null if it holds none or this password does not open them. */
  async function unseal(body) {
    var found = String(body || '').match(/QkFTM[A-Za-z0-9+\/]{60,}=*/);
    if (!found) return null;
    var all = Uint8Array.from(atob(found[0]), function (c) { return c.charCodeAt(0); });
    try {
      return new Uint8Array(await env.crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(20, 32) }, await keyFor(env.password(), all.slice(4, 20)), all.slice(32)));
    } catch (e) { return null; }
  }
  async function sealLog(payload) {
    var plain = new TextEncoder().encode(json(payload));
    if (typeof CompressionStream !== 'undefined') plain = await through(plain, new CompressionStream('gzip'));
    return seal(plain);
  }
  async function unsealLog(body) {
    var plain = await unseal(body);
    if (!plain) return null;
    if (plain[0] === 31 && plain[1] === 139) plain = await through(plain, new DecompressionStream('gzip'));
    return JSON.parse(new TextDecoder().decode(plain));
  }
  /** The text to store. Over the limit, the oldest entries stay behind on this device. */
  async function pack(key) {
    var log = get(LOG), from = 0, text;
    for (;;) {
      text = await sealLog({ v: 1, key: key, from: from, log: log });
      if (text.length <= ROOM) return text;
      var times = [];
      Object.keys(log).forEach(function (s) { Object.keys(log[s]).forEach(function (id) { times.push(log[s][id][1]); }); });
      times.sort(function (a, b) { return a - b; });
      from = Math.max(times[Math.ceil(times.length / 4)] || 0, times[0] + 1); // always drops something
      Object.keys(log).forEach(function (s) { Object.keys(log[s]).forEach(function (id) { if (log[s][id][1] < from) delete log[s][id]; }); });
    }
  }

  // ── the issue ───────────────────────────────────────────────────────────────
  async function call(path, key, method, body) {
    var headers = { Accept: 'application/vnd.github+json' };
    if (key) headers.Authorization = 'Bearer ' + key;
    if (body) headers['Content-Type'] = 'application/json';
    var res = await env.fetch(API + path, { method: method || 'GET', headers: headers, body: body && json(body), cache: 'no-store' });
    if (res.ok) return res.status === 204 ? null : res.json();
    var err = new Error('GitHub answered ' + res.status);
    // A 403 also means "too many requests for now", which says nothing about the key.
    err.refused = res.status === 401 || res.status === 404 || (res.status === 403 && res.headers.get('x-ratelimit-remaining') !== '0');
    err.status = res.status;
    throw err;
  }
  // Anyone can open an issue on a public page, so only one of his own counts.
  function isOurs(i) { return i && i.title === env.title && !i.pull_request && String((i.user || {}).login).toLowerCase() === OWNER; }
  async function find(key) {
    var known = get(WHERE).number;
    if (known) {
      try { var same = await call('/' + known, key); if (isOurs(same)) return same; } catch (e) { if (e.status !== 404 && e.status !== 410) throw e; }
    }
    var list = await call('?state=open&creator=' + OWNER + '&sort=created&direction=asc&per_page=100', key);
    var ours = (Array.isArray(list) ? list : []).filter(isOurs).sort(function (a, b) { return a.number - b.number; })[0];
    if (ours) put(WHERE, { number: ours.number });
    return ours || null;
  }
  function bodyOf(text) {
    return 'The boxes ticked in the daily briefing are kept here, so that every device shows the same ones and the next briefing knows about them. ' +
      'They are encrypted: only the briefing can read them. Please do not edit, close or delete this.\n\n```\n' + text + '\n```\n';
  }

  var key = '', dead = '';
  /** One look at the issue, both ways. `pasted` is a new key being tried out. */
  async function round(pasted) {
    note(!!pasted);
    if (!env.password()) return 'locked';
    var issue;
    try { issue = await find(pasted || key); } catch (e) {
      if (pasted || !key || e.status !== 401) throw e;
      dead = key; key = ''; // GitHub no longer takes it; reading needs none
      issue = await find('');
    }
    var there = issue && await unsealLog(issue.body);
    // No issue yet, or one closed with an earlier password: he has to set this up.
    if (!there && !pasted) return 'off';
    note(); // he may have ticked something meanwhile
    if (there && merge(there.log)) env.changed();
    note(); // and the page may have set something right
    // The key in the issue is the newest: he may have pasted one on another device.
    if (!pasted) {
      if (there.key === dead) return 'expired';
      key = there.key;
      if (!missing(there.log, there.from)) return 'on';
    }
    env.tell('saving');
    try {
      var text = bodyOf(await pack(pasted || key));
      if (issue) await call('/' + issue.number, pasted || key, 'PATCH', { body: text, state: 'open' });
      else {
        issue = await call('', pasted, 'POST', { title: env.title, body: text });
        put(WHERE, { number: issue.number });
        // Locked, so nobody can write under it. It works just as well unlocked.
        await call('/' + issue.number + '/lock', pasted, 'PUT').catch(function () {});
      }
    } catch (e) {
      if (pasted || !e.refused) throw e;
      dead = key; key = '';
      return 'expired';
    }
    key = pasted || key;
    return 'on';
  }

  // One at a time, and never more than one waiting.
  var line = Promise.resolve(), waiting = null, state = '', timer = 0, looked = 0;
  function tell(s) { state = s; env.tell(s); }
  function sync() {
    clearTimeout(timer); timer = 0;
    if (waiting) return waiting;
    waiting = line = line.then(function () { waiting = null; looked = env.now(); return round(''); })
      // Without a connection there is no telling whether it was ever set up here.
      .then(tell, function () { tell(get(WHERE).number ? 'failed' : ''); });
    return waiting;
  }
  /** Try a pasted key. Answers '' if it works, or what is wrong with it. */
  function setUp(pasted) {
    pasted = String(pasted || '').trim();
    if (!/^github_pat_\w{20,}$/.test(pasted)) {
      return Promise.resolve(/^gh[a-z]_/.test(pasted) ? 'That is a different kind of key, one that can do too much. Use the button in step 1 to make the right kind.' : 'That does not look like the key. It is one long line that starts with github_pat_');
    }
    var tried = line.then(function () { return round(pasted); });
    line = tried.then(function () {}, function () {});
    return tried.then(function (s) { tell(s); return s === 'on' ? '' : 'Reload the page, type your password, and try again.'; }, function (e) {
      tell(dead ? 'expired' : key ? 'on' : 'off');
      if (e.status === 401) return 'GitHub does not know that key. Copy the whole line and paste it again.';
      if (e.refused) return 'That key works, but not for the briefing. In step 2, choose “Only select repositories” and pick ' + env.repo.split('/')[1] + '.';
      return 'GitHub could not be reached just now. Try again in a minute.';
    });
  }
  // ── the files he attaches ────────────────────────────────────────────────────
  // Encrypted the same way and kept as comments under the issue, cut into pieces because
  // one comment holds no more than the issue itself. Where the pieces are is shared like
  // the ticks (`files`), so his other devices find them.
  /** Answers with the numbers of the comments. If it stops halfway, nothing is left behind. */
  async function sendFile(bytes) {
    var number = get(WHERE).number, text = await seal(new Uint8Array(bytes)), sent = [];
    if (!key || !number) throw new Error('not set up');
    try {
      for (var i = 0; i < text.length; i += ROOM) {
        var said = await call('/' + number + '/comments', key, 'POST', { body: 'Part of a file attached in the daily briefing, encrypted.\n\n```\n' + text.slice(i, i + ROOM) + '\n```\n' });
        sent.push(said.id);
      }
    } catch (e) { await dropPieces(sent); throw e; }
    return sent;
  }
  /** The bytes again, or null if they are gone. */
  async function fetchFile(parts) {
    var texts = await Promise.all(parts.map(function (id) { return call('/comments/' + id, key); }));
    return unseal(texts.map(function (c) { return (String(c.body).match(/```\s*([A-Za-z0-9+\/=]+)\s*```/) || [])[1] || ''; }).join(''));
  }
  /** Answers with the pieces that are gone now. */
  async function dropPieces(parts) {
    var gone = [];
    for (var i = 0; i < parts.length; i++) {
      try { await call('/comments/' + parts[i], key, 'DELETE'); gone.push(parts[i]); } catch (e) { if (e.status === 404) gone.push(parts[i]); else if (e.status) break; }
    }
    return gone;
  }
  /** Something may have been ticked: write it down now, and send it once he pauses. */
  function touched() {
    if (!note() || state === 'off' || state === 'locked') return;
    clearTimeout(timer);
    timer = setTimeout(sync, 900);
  }
  return {
    sync: sync, setUp: setUp, touched: touched,
    sendFile: sendFile, fetchFile: fetchFile, dropPieces: dropPieces,
    /** Whether files can be sent just now. */
    ready: function () { return state === 'on' && !!key; },
    /** On leaving the page: do not wait for the pause. */
    hurry: function () { if (timer) sync(); },
    stale: function (ms) { return env.now() - looked > ms; }
  };
}
