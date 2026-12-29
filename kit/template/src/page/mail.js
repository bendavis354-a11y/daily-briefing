// The mail page at #mail: every message of the last week in {{NAME}}'s buckets, to filter,
// search, open and move. Closed, each shows one line about where it stands. Moving one here changes nothing in Gmail; the next briefing learns from it.
(function () {
  'use strict';
  var B = window.briefing, C = B.choices, given = C.given, REST = 'rest', MORE = 60;
  var byId = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, text) { var x = document.createElement(tag); if (cls) x.className = cls; if (text != null) x.textContent = text; return x; };
  var rows = given.rows.map(function (r) { return { k: r[0], t: r[1], n: r[2], e: r[3], s: r[4], at: r[5], w: r[6], b: r[7], g: r[8] || '', p: r[9] || [], a: r[10] || '', l: r[11] || '', o: r[12] }; });
  // Mail that a story or a task is about and that is not in the list.
  var older = (given.older || []).map(function (r) { return { k: r[0], t: r[1], e: r[2], b: r[3] }; });
  var bucket = '', main = '', shown = MORE, offer = null, opened = {};
  var find = byId('mail-find'), since = byId('mail-since'), only = byId('mail-only');

  function buckets() { return (C.get('buckets').list || []).concat([{ id: REST, name: 'Everything else', from: [] }]); }
  /** Who a bucket always takes: one address, or everyone at "@seed.example". */
  function takes(rule, who) { return rule.charAt(0) === '@' ? who.slice(-rule.length) === rule || who.slice(-rule.length) === '.' + rule.slice(1) : rule === who; }
  function rank(rule) { return rule.charAt(0) === '@' ? 0 : 1; }
  /** What was moved by hand, without anything that cannot be used. */
  function moved() {
    var map = C.get('moves').map || {}, out = {};
    Object.keys(map).forEach(function (k) { if (map[k] && map[k].to && Date.parse(map[k].at)) out[k] = map[k]; });
    return out;
  }
  function placeOf(row, list, moves) {
    var has = function (id) { return list.some(function (b) { return b.id === id; }); };
    var by = moves[row.t || row.k];
    if (by && has(by.to)) return by.to;
    var best = null;
    list.forEach(function (b) { (b.from || []).forEach(function (rule) {
      if (takes(rule, row.e) && (!best || rank(rule) > rank(best.rule) || (rank(rule) === rank(best.rule) && rule.length > best.rule.length))) best = { rule: rule, id: b.id };
    }); });
    return best ? best.id : has(row.b) ? row.b : REST;
  }
  var isNew = function (r) { return r.at > given.since; };

  function draw() {
    var list = buckets(), moves = moved(), fresh = {}, n = {};
    rows.forEach(function (r) { r.in = placeOf(r, list, moves); });
    if (bucket && !list.some(function (b) { return b.id === bucket; })) bucket = '';
    var words = find.value.toLowerCase().split(/\s+/).filter(Boolean);
    var here = rows.filter(function (r) {
      var says = r.says = r.says || [r.n, r.e, r.s, r.g, r.a].concat(r.p.map(function (m) { return (m[0] || '') + ' ' + m[2]; })).join(' ').toLowerCase();
      return (since.value === 'week' || isNew(r)) && (!only.checked || r.w) && words.every(function (w) { return says.indexOf(w) >= 0; });
    });
    here.forEach(function (r) { n[r.in] = (n[r.in] || 0) + 1; });
    rows.filter(isNew).forEach(function (r) { fresh[r.in] = (fresh[r.in] || 0) + 1; });

    // The short list on the briefing itself: the buckets, or what is new in the one chosen there.
    var total = main ? fresh[main] || 0 : rows.filter(isNew).length;
    Array.prototype.forEach.call(document.querySelectorAll('.mail-count'), function (x) { x.textContent = total; });
    byId('mail-new').textContent = rows.filter(isNew).length || '';
    var side = byId('mail-side'); side.textContent = '';
    byId('mail-hint').textContent = main ? (total ? 'What wants an answer comes first. Press one to read it.' : 'Nothing new here since the last briefing.') : total ? 'Sorted into your buckets. Press one to see its mail.' : 'Nothing new since the last briefing.';
    if (main) rows.filter(function (r) { return isNew(r) && r.in === main; }).sort(function (a, b) { return b.w - a.w || b.at - a.at; }).slice(0, 5).forEach(function (r) {
      var go = el('button', 'mail-line'); go.type = 'button';
      go.appendChild(el('b', '', r.n || r.e)); go.appendChild(el('span', '', ' ' + (r.g || r.s)));
      go.addEventListener('click', function () {
        bucket = main; since.value = 'new'; only.checked = false; find.value = ''; opened = {}; opened[r.k] = 1; B.open('mail');
        var at = byId('mail-' + r.k); if (at) at.parentNode.scrollIntoView({ block: 'center' });
      });
      side.appendChild(el('li')).appendChild(go);
    });
    else list.forEach(function (b) {
      if (!fresh[b.id]) return;
      var li = el('li'), go = el('button', 'bucket-line'); go.type = 'button';
      go.appendChild(el('span', '', b.name)); go.appendChild(el('b', '', fresh[b.id]));
      go.addEventListener('click', function () { bucket = b.id; since.value = 'new'; only.checked = false; find.value = ''; B.open('mail'); });
      li.appendChild(go); side.appendChild(li);
    });

    if (!byId('mail-page').open) return;
    var chips = byId('mail-chips'), focused = document.activeElement && document.activeElement.getAttribute('data-bucket'); chips.textContent = '';
    [{ id: '', name: 'All' }].concat(list).forEach(function (b) {
      var x = el('button', '', b.name); x.type = 'button'; x.setAttribute('data-bucket', b.id || 'all'); x.setAttribute('aria-pressed', String(bucket === b.id));
      x.appendChild(el('span', 'n', b.id ? n[b.id] || 0 : here.length));
      x.addEventListener('click', function () { bucket = b.id; shown = MORE; draw(); });
      chips.appendChild(x);
      if (focused === (b.id || 'all')) x.focus();
    });
    var about = list.filter(function (b) { return b.id === bucket; })[0];
    byId('mail-about').textContent = (about && about.about) || '';

    var out = byId('mail-list'), day = ''; out.textContent = '';
    var mine = here.filter(function (r) { return !bucket || r.in === bucket; });
    mine.slice(0, shown).forEach(function (r) {
      var d = B.dayWords(r.at);
      if (d !== day) { day = d; out.appendChild(el('li', 'head')).appendChild(el('h3', '', d)); }
      out.appendChild(line(r, list));
    });
    byId('mail-more').hidden = mine.length <= shown;
    var none = byId('mail-none');
    none.hidden = mine.length > 0;
    none.textContent = words.length || only.checked ? 'No mail matches this.' : since.value === 'new' ? 'Nothing new here since the last briefing.' : 'Nothing here this week.';
  }

  function line(r, list) {
    var li = el('li', 'mail-row' + (r.w ? ' wants' : '')), main = el('div'), top = el('p', 'mail-from');
    top.appendChild(el('b', '', r.n || r.e));
    top.appendChild(el('span', 'small', B.timeWords(r.at)));
    if (r.a) top.appendChild(el('span', 'small mail-in', r.a));
    if (r.w) top.appendChild(el('span', 'turn waits', 'Wants an answer'));
    main.appendChild(top);
    // Closed: the subject and what it comes down to. Open: the last messages themselves.
    var is = !!opened[r.k], id = 'mail-' + r.k, go = el('button', 'mail-line'); go.type = 'button';
    go.setAttribute('aria-expanded', String(is)); go.setAttribute('aria-controls', id);
    go.appendChild(el('b', '', r.s)); if (r.g) go.appendChild(el('span', '', ' ' + r.g));
    main.appendChild(go); li.appendChild(main);
    var body = el('div', 'mail-open'); body.id = id; body.hidden = !is;
    var fill = function () {
      if (body.firstChild) return;
      r.p.forEach(function (m) {
        var p = el('div', 'mail-said' + (m[0] ? '' : ' me')), by = el('p', 'small'); by.appendChild(el('b', '', m[0] || 'You'));
        if (m[1]) by.appendChild(document.createTextNode(', ' + B.dayWords(m[1]) + ' ' + B.timeWords(m[1])));
        p.appendChild(by); p.appendChild(el('p', '', m[2])); body.appendChild(p);
      });
      var where = r.l || (r.t && !r.o ? given.thread.replace('THREAD', encodeURIComponent(r.t)) : '');
      if (where) { var a = el('a', 'link', 'Open in ' + (r.o ? 'Outlook' : 'Gmail') + (r.p.length ? ' to read all of it or answer' : '')); a.href = where; a.target = '_blank'; a.rel = 'noopener'; body.appendChild(a); }
      else if (!r.p.length) body.appendChild(el('p', 'small', 'There is nothing more here.'));
    };
    if (is) { fill(); li.classList.add('is-open'); }
    go.addEventListener('click', function () {
      is = !is; if (is) opened[r.k] = 1; else delete opened[r.k];
      fill(); body.hidden = !is; go.setAttribute('aria-expanded', String(is)); li.classList.toggle('is-open', is);
    });

    var label = el('label', 'mail-to'), pick = el('select'); label.appendChild(el('span', 'hush', 'Bucket for “' + r.s + '”')); label.appendChild(pick);
    list.forEach(function (b) { var o = el('option', '', b.name); o.value = b.id; o.selected = b.id === r.in; pick.appendChild(o); });
    pick.addEventListener('change', function () { move(r, pick.value); });
    li.appendChild(label); li.appendChild(body);

    if (offer && offer.k === r.k) {
      var bar = el('div', 'mail-offer'); bar.setAttribute('role', 'status');
      bar.appendChild(el('span', '', offer.said));
      (offer.buttons || []).forEach(function (b) { var x = el('button', 'link-btn', b[0]); x.type = 'button'; x.addEventListener('click', b[1]); bar.appendChild(x); });
      li.appendChild(bar);
    }
    return li;
  }

  var lost = function () { offer = null; draw(); B.say('That could not be saved. Check your connection and try again.'); };
  function setMove(r, to) {
    return C.change('moves', function (d) {
      var map = {}, key = r.t || r.k;
      Object.keys(d.map || {}).forEach(function (k) { var m = d.map[k]; if (m && Date.parse(m.at)) map[k] = m; });
      if (to) map[key] = { to: to, at: new Date().toISOString(), from: r.e }; else delete map[key];
      Object.keys(map).sort(function (a, b) { return map[b].at.localeCompare(map[a].at); }).slice(300).forEach(function (k) { delete map[k]; });
      return { map: map };
    });
  }
  function move(r, to) {
    var was = r.in, name = buckets().filter(function (b) { return b.id === to; })[0].name;
    offer = { k: r.k, said: 'Moved to ' + name + '.', buttons: [] };
    if (to !== REST && r.e) offer.buttons.push(['Always put ' + r.e + ' here', function () { always(r, to, name); }]);
    offer.buttons.push(['Undo', function () { offer = null; setMove(r, was === r.b ? '' : was).catch(lost); }]);
    setMove(r, to).catch(lost);
    // It has left the bucket being looked at, so the offer cannot stand beside it.
    if (bucket && bucket !== to) B.say('Moved to ' + name + '.', offer.buttons[0][0], offer.buttons[0][1]);
  }
  function always(r, to, name) {
    offer = { k: r.k, said: 'From now on, mail from ' + r.e + ' goes to ' + name + '.' };
    C.change('buckets', function (d) {
      (d.list || []).forEach(function (b) {
        b.from = (b.from || []).filter(function (f) { return f !== r.e; });
        if (b.id === to) b.from.push(r.e);
      });
      return { list: d.list, at: new Date().toISOString() };
    }).then(function () { if (bucket && bucket !== to) B.say(offer.said); }).catch(lost);
  }

  /** For the briefing: the buckets, which of them some mail is in now, and one chosen for all of it. */
  B.mail = {
    buckets: buckets,
    places: function () {
      var list = buckets(), moves = moved(), of = {};
      older.concat(rows).forEach(function (r) { of[r.k] = placeOf(r, list, moves); });
      return of;
    },
    choose: function (id) { main = bucket = id; shown = MORE; draw(); }
  };

  // Who looks for a word means the whole week, and the choice beside it says so.
  find.addEventListener('input', function () { if (find.value.trim()) since.value = 'week'; });
  [find, since, only].forEach(function (x) { x.addEventListener('input', function () { shown = MORE; offer = null; draw(); }); });
  byId('mail-more').addEventListener('click', function () { shown += MORE * 2; draw(); });
  B.page('mail', byId('mail-page'), function () { shown = MORE; draw(); });
  C.watch(draw);
})();
