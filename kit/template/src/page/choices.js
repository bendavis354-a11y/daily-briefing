// What {{NAME}} chooses on this page: the buckets, what was moved by hand, what matters, who has which number.
// It is kept in the page's own private store, where the next briefing reads it. Until the
// store answers, what the last briefing knew is shown.
(function () {
  'use strict';
  var NAMES = ['buckets', 'moves', 'wishes', 'page', 'names'], LOCAL = 'briefing.choices.v1';
  var copy = function (x) { return JSON.parse(JSON.stringify(x || {})); };
  var given = JSON.parse(document.getElementById('briefing-data').textContent);
  var docs = copy(given.choices), known = copy(given.choices), listeners = [], db = null, queue = Promise.resolve();
  var choices = window.briefing.choices = {
    given: given,
    state: 'waiting', // then "ready", or "here": kept in this browser only
    get: function (name) { return docs[name] || {}; },
    /** Calls fn now and after every change. */
    watch: function (fn) { listeners.push(fn); fn(); },
    /** Change one part. `edit` gets a copy and returns the new one. Resolves once it is kept. */
    change: function (name, edit) {
      var before = docs[name];
      docs[name] = edit(copy(before)); tell();
      var done = queue.then(function () { return keep(name, edit); });
      queue = done.catch(function () {});
      return done.catch(function (err) { docs[name] = before; tell(); throw err; });
    }
  };
  function tell() { listeners.forEach(function (fn) { fn(); }); }
  function local() { try { return JSON.parse(localStorage.getItem(LOCAL)) || {}; } catch (e) { return {}; } }
  var pause = function (ms) { return new Promise(function (go) { setTimeout(go, ms); }); };

  async function keep(name, edit) {
    await connected;
    if (!db) {
      var all = local(); all[name] = docs[name];
      localStorage.setItem(LOCAL, JSON.stringify(all)); // a browser that keeps nothing throws, and the page says so
      return;
    }
    // Changed on what the store holds now, not on what this page showed: a phone may have saved since.
    var ref = db.doc('choices/' + name), now = await ref.get();
    if (now.metadata && now.metadata.fromCache) { await pause(1500); now = await ref.get(); }
    if (now.metadata && now.metadata.fromCache) throw new Error('offline');
    var next = edit(copy(now.exists ? now.data() : known[name]));
    await ref.set(next);
    docs[name] = next; tell();
  }

  var connected = (async function () {
    try { db = window.claude && window.claude.use ? await window.claude.use('db') : null; } catch (e) { db = null; }
    if (!db) {
      var mine = local();
      NAMES.forEach(function (n) { if (mine[n]) docs[n] = mine[n]; });
      choices.state = 'here'; tell();
      return;
    }
    var left = NAMES.length;
    NAMES.forEach(function (name) {
      db.doc('choices/' + name).onSnapshot(function (snap) {
        if (snap.exists) docs[name] = copy(snap.data());
        if (left && !(snap.metadata && snap.metadata.fromCache)) { left--; if (!left) choices.state = 'ready'; }
        tell();
      }, function () { /* what is shown stays; a change says whether it was kept */ });
    });
  })();
})();
