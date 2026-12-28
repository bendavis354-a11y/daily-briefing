// Keeps what {{NAME}} ticks, adds and puts off the same on every device, and where the next
// briefing can read it: in the private store of this page, beside the buckets (choices.js).
//
// The browser keeps its own copy too, so the page works at once and without a connection.
// Two devices can change things at the same time. Every change therefore carries its moment,
// the later one wins, and a device sends again whatever it finds missing.
//
// There is one document for each kind of thing, choices/log-done and so on, as
// { from, list: [{ id, at, value }] }. An entry without a value was taken away again.

/** The browser's own memory, or one that lasts as long as the page where it keeps nothing. */
function makeShelf(find) {
  var held = {};
  return {
    getItem: function (k) { if (k in held) return held[k]; try { return find().getItem(k); } catch (e) { return null; } },
    setItem: function (k, v) { try { find().setItem(k, v); delete held[k]; } catch (e) { held[k] = String(v); } }
  };
}

function makeTickSync(env) {
  'use strict';
  var LOG = 'briefing.sync.log.v1';
  // What is shared, under the names the pages have always kept it by in the browser.
  var STORES = {
    done: 'briefing.tasks.done.v1', undone: 'briefing.tasks.undone.v1', auto: 'briefing.tasks.auto.v1',
    aside: 'briefing.tasks.aside.v1', steps: 'briefing.kit.steps.v1', dropped: 'briefing.proposals.dismissed.v1',
    projects: 'briefing.projects.v1', own: 'briefing.tasks.own.v1', later: 'briefing.tasks.later.v1',
    parts: 'briefing.projects.parts.v1'
  };
  var NAMES = Object.keys(STORES);
  var KEEP = 45 * 86400000; // as long as an open task lives
  var ROOM = env.room || 100000; // characters for one kind; the store itself takes more
  var json = JSON.stringify;

  function get(name) { try { return JSON.parse(env.storage.getItem(name)) || {}; } catch (e) { return {}; } }
  function put(name, value) { env.storage.setItem(name, json(value)); }

  // ── the log: for each entry its value (null once taken away) and its moment ──
  /** When an entry was made, as far as it says so itself. */
  function madeAt(value) {
    if (typeof value === 'number') return value;
    return (typeof value === 'string' ? Date.parse(value) : 'aside' in value ? Date.parse(value.at) : value.on) || env.now();
  }
  /** Too old to keep. What he put off for months counts from the day it comes back. */
  function past(entry, now) { return Math.max(entry[1], Date.parse((entry[0] || {}).until) || 0) < now - KEEP; }
  /**
   * Compare the stores with the log and write down what has changed since. The first time, the
   * briefing has never heard of his tasks and projects here, however old they are.
   */
  function note() {
    var first = env.storage.getItem(LOG) === null, log = get(LOG), now = env.now(), changed = false;
    NAMES.forEach(function (s) {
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
  function merge(s, there) {
    var log = get(LOG), now = env.now(), mine = log[s] = log[s] || {}, is = get(STORES[s]), touched = false;
    Object.keys(there.log).forEach(function (id) {
      var them = there.log[id], me = mine[id];
      if (past(them, now)) return;
      if (me && (me[1] > them[1] || (me[1] === them[1] && json(me[0]) >= json(them[0])))) return;
      mine[id] = them;
      if (json(id in is ? is[id] : null) === json(them[0])) return;
      if (them[0] === null) delete is[id]; else is[id] = them[0];
      touched = true;
    });
    if (touched) put(STORES[s], is);
    put(LOG, log);
    return touched;
  }
  /** True if the log here holds something theirs does not. `from` is where theirs was cut off for room. */
  function missing(s, there) {
    var mine = get(LOG)[s] || {};
    return Object.keys(mine).some(function (id) { return mine[id][1] >= there.from && !(there.log[id] && there.log[id][1] >= mine[id][1]); });
  }
  /** One kind as it is stored. Over the limit, the oldest entries stay behind on this device. */
  function pack(s) {
    var mine = get(LOG)[s] || {}, from = 0;
    var list = Object.keys(mine).map(function (id) { var e = { id: id, at: mine[id][1] }; if (mine[id][0] !== null) e.value = mine[id][0]; return e; }).sort(function (a, b) { return a.at - b.at; });
    while (json(list).length > ROOM) { list = list.slice(Math.ceil(list.length / 4)); from = list.length ? list[0].at : env.now(); }
    return { from: from, list: list };
  }
  function unpack(snap) {
    var doc = snap.exists ? snap.data() : {}, log = {};
    (Array.isArray(doc.list) ? doc.list : []).forEach(function (e) {
      if (e && typeof e.id === 'string' && typeof e.at === 'number') log[e.id] = [e.value == null ? null : JSON.parse(json(e.value)), e.at];
    });
    return { from: Number(doc.from) || 0, log: log };
  }

  // ── the store ───────────────────────────────────────────────────────────────
  var db = null, heard = {}, state = '', timer = 0, line = Promise.resolve(), trouble = '';
  var cached = function (snap) { return !!(snap.metadata && snap.metadata.fromCache); };
  var pause = function (ms) { return new Promise(function (go) { setTimeout(go, ms); }); };
  function tell(s) { if (s !== state) { state = s; env.tell(s); } }
  /** Take in what is there, and what he may have pressed meanwhile. */
  function take(s, there) {
    note();
    if (!merge(s, there)) return;
    env.changed();
    note(); // the page may have set something right
  }
  async function save(s) {
    // Added to what the store holds now, not to what this page saw: a phone may have saved since.
    var ref = db.doc('choices/log-' + s), now = await ref.get();
    if (cached(now)) { await pause(env.wait == null ? 1500 : env.wait); now = await ref.get(); }
    if (cached(now)) throw new Error('offline');
    var there = unpack(now);
    take(s, there);
    var due = missing(s, there);
    // Noted before it is sent: another device may save at the same moment and replace this,
    // and what the store says about that arrives before the answer to this does.
    heard[s] = { from: 0, log: get(LOG)[s] || {} };
    if (due) try { await ref.set(pack(s)); } catch (e) { heard[s] = there; throw e; }
  }
  /** Save every kind of which something is not there yet. One at a time. */
  function send() {
    clearTimeout(timer); timer = 0;
    if (!db) return line;
    line = line.then(async function () {
      var wait = NAMES.filter(function (s) { return heard[s] && missing(s, heard[s]); });
      if (!wait.length) { if (!trouble && Object.keys(heard).length === NAMES.length) tell('on'); return; }
      tell('saving'); trouble = '';
      for (var i = 0; i < wait.length; i++) {
        try { await save(wait[i]); } catch (e) { trouble = e && e.code === 'quota_exceeded' ? 'full' : 'failed'; }
      }
      tell(trouble || 'on');
    });
    return line;
  }
  function soon(ms) { clearTimeout(timer); timer = setTimeout(send, ms); }

  var ready = Promise.resolve(env.db).catch(function () { return null; }).then(function (got) {
    db = got;
    if (!db) { tell('here'); return; }
    note();
    NAMES.forEach(function (s) {
      db.doc('choices/log-' + s).onSnapshot(function (snap) {
        var there = unpack(snap);
        take(s, there);
        // What this browser remembers of the store says nothing about what is in it now.
        if (cached(snap)) return;
        heard[s] = there;
        if (missing(s, there)) soon(900); else if (!timer) send();
      }, function () { trouble = 'failed'; tell('failed'); });
    });
  });

  return {
    ready: ready,
    /** Something may have been ticked: write it down now, and send it once he pauses. */
    touched: function () { if (db && note()) soon(900); },
    /** On leaving the page: do not wait for the pause. */
    hurry: function () { if (timer) return send(); },
    /** Try again what could not be saved. */
    sync: function () { if (trouble) trouble = ''; return send(); },
    /** For tests: when nothing is on its way. */
    idle: function () { return line; }
  };
}
