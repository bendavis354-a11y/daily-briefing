// The mail page at #mail: every message of the last week in {{NAME}}'s buckets, to filter,
// search and move. Moving one here changes nothing in Gmail; the next briefing learns from it.
(function () {
  'use strict';
  var B = window.briefing, C = B.choices, given = C.given, REST = 'rest', MORE = 60;
  var byId = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, text) { var x = document.createElement(tag); if (cls) x.className = cls; if (text != null) x.textContent = text; return x; };
  var rows = given.rows.map(function (r) { return { k: r[0], t: r[1], n: r[2], e: r[3], s: r[4], at: r[5], w: r[6], b: r[7] }; });
  var bucket = '', shown = MORE, offer = null;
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
      var says = (r.n + ' ' + r.e + ' ' + r.s).toLowerCase();
      return (since.value === 'week' || isNew(r)) && (!only.checked || r.w) && words.every(function (w) { return says.indexOf(w) >= 0; });
    });
    here.forEach(function (r) { n[r.in] = (n[r.in] || 0) + 1; });
    rows.filter(isNew).forEach(function (r) { fresh[r.in] = (fresh[r.in] || 0) + 1; });

    // The short list on the briefing itself.
    var total = rows.filter(isNew).length;
    Array.prototype.forEach.call(document.querySelectorAll('.mail-count'), function (x) { x.textContent = total; });
    var side = byId('mail-side'); side.textContent = '';
    list.forEach(function (b) {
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
    var li = el('li', 'mail-row'), main = el('div'), top = el('p', 'mail-from');
    top.appendChild(el('b', '', r.n || r.e));
    top.appendChild(el('span', 'small', B.timeWords(r.at)));
    if (r.w) top.appendChild(el('span', 'turn waits', 'Wants an answer'));
    main.appendChild(top);
    if (r.t) {
      var a = el('a', '', r.s); a.href = given.thread.replace('THREAD', encodeURIComponent(r.t)); a.target = '_blank'; a.rel = 'noopener';
      main.appendChild(a);
    } else main.appendChild(el('span', '', r.s));
    li.appendChild(main);

    var label = el('label', 'mail-to'), pick = el('select'); label.appendChild(el('span', 'hush', 'Bucket for “' + r.s + '”')); label.appendChild(pick);
    list.forEach(function (b) { var o = el('option', '', b.name); o.value = b.id; o.selected = b.id === r.in; pick.appendChild(o); });
    pick.addEventListener('change', function () { move(r, pick.value); });
    li.appendChild(label);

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

  [find, since, only].forEach(function (x) { x.addEventListener('input', function () { shown = MORE; offer = null; draw(); }); });
  byId('mail-more').addEventListener('click', function () { shown += MORE * 2; draw(); });
  B.page('mail', byId('mail-page'), function () { shown = MORE; draw(); });
  C.watch(draw);
})();
