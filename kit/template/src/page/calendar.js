// The calendar page at #calendar: month, week and list, to look at and to change. What is
// changed here is changed in Google Calendar (cal-live.js), and so on every phone and
// computer that shows it. The week at the top of the briefing follows along.
(function () {
  'use strict';
  var B = window.briefing, K = B.calendar, C = B.choices, given = C.given.calendar || { week: [] };
  var byId = function (id) { return document.getElementById(id); };
  var all = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var el = function (tag, cls, text) { var x = document.createElement(tag); if (cls) x.className = cls; if (text != null) x.textContent = text; return x; };
  var button = function (cls, text, fn) { var x = el('button', cls, text); x.type = 'button'; if (fn) x.addEventListener('click', fn); return x; };
  var out = function (href, text) { var a = el('a', 'link', text); a.href = href; a.target = '_blank'; a.rel = 'noopener'; return a; };
  var page = byId('calendar-page'), sheet = byId('event-page'), view = byId('cal-view');
  var LOOK = 'briefing.calendar.view.v1', HOUR = 46, wide = window.matchMedia('(min-width: 760px)');
  var mode = 'month', at = K.today(), picked = K.today(), scrolled = null;
  try { mode = ['month', 'week', 'list'].indexOf(localStorage.getItem(LOOK)) >= 0 ? localStorage.getItem(LOOK) : mode; } catch (e) {}
  var firstDay = 0;
  try { var l = new Intl.Locale(navigator.language), w = l.getWeekInfo ? l.getWeekInfo() : l.weekInfo; firstDay = w && w.firstDay ? w.firstDay % 7 : 0; } catch (e) {}
  var weekdayOf = function (date) { return new Date(date + 'T12:00:00Z').getUTCDay(); };
  var startOfWeek = function (date) { return K.addDays(date, -((weekdayOf(date) - firstDay + 7) % 7)); };
  var minutes = function (time) { return +time.slice(0, 2) * 60 + +time.slice(3); };
  var asTime = function (n) { n = Math.max(0, Math.min(1439, n)); return ('0' + Math.floor(n / 60)).slice(-2) + ':' + ('0' + n % 60).slice(-2); };
  var long = function (date) { return K.said(date, { weekday: 'long', month: 'long', day: 'numeric' }); };
  var short = function (date) { return K.said(date, { month: 'short', day: 'numeric' }); };

  /** The days the page shows, and so the days to read. */
  function span() {
    if (mode === 'week') return [startOfWeek(at), K.addDays(startOfWeek(at), 6)];
    if (mode === 'list') return [at, K.addDays(at, 29)];
    var from = startOfWeek(at.slice(0, 8) + '01'), next = K.addDays(at.slice(0, 8) + '28', 7).slice(0, 8) + '01';
    return [from, K.addDays(from, Math.ceil(K.daysFrom(from, next) / 7) * 7 - 1)];
  }
  function name() {
    var s = span();
    if (mode === 'month') return K.said(at, { month: 'long', year: 'numeric' });
    return short(s[0]) + ' to ' + (s[0].slice(0, 7) === s[1].slice(0, 7) ? +s[1].slice(8) : short(s[1])) + (s[0].slice(0, 4) !== K.today().slice(0, 4) ? ', ' + s[1].slice(0, 4) : '');
  }
  function move(by) {
    if (mode === 'month') { var m = new Date(at.slice(0, 8) + '01T12:00:00Z'); m.setUTCMonth(m.getUTCMonth() + by); at = m.toISOString().slice(0, 10); picked = at.slice(0, 7) === K.today().slice(0, 7) ? K.today() : at; }
    else { at = K.addDays(at, by * (mode === 'week' ? 7 : 30)); picked = at; }
    go();
  }
  /** Draw what is known, then read what may be newer. */
  function go() { draw(); if (K.state === 'live') { var s = span(); K.read(s[0], s[1]); } }

  // ── one event, small and in a row ───────────────────────────────────────────
  var colour = function (e) { return K.calendar(e.cal).color; };
  var no = function (e) { return e.says === 'declined'; };
  function chip(e, date) {
    var x = button('cal-ev' + (e.allDay || e.to !== e.from ? ' full' : '') + (no(e) ? ' no' : '') + (e.says === 'needsAction' ? ' ask' : ''), '', function (ev) { ev.stopPropagation(); open(e); });
    x.style.setProperty('--c', colour(e));
    if (!e.allDay && e.from === date) x.appendChild(el('b', '', K.clock(e.t0).replace(' AM', 'a').replace(' PM', 'p') + ' '));
    x.appendChild(document.createTextNode(e.title));
    x.title = e.title + ', ' + K.hours(e); x.setAttribute('data-f', 'e' + e.id + e.start + date);
    drag(x, e, date);
    return x;
  }
  function row(e, date) {
    var x = button('cal-row' + (no(e) ? ' no' : ''), '', function () { open(e); });
    x.style.setProperty('--c', colour(e)); x.setAttribute('data-f', 'r' + e.id + e.start + date);
    x.appendChild(el('span', 'when', e.allDay || (e.from < date && e.to > date) ? 'All day' : e.from < date ? 'Until ' + K.clock(e.t1 === '24:00' ? '00:00' : e.t1) : K.hours(e)));
    var what = el('span', 'what'); what.appendChild(el('b', '', e.title));
    var more = [e.says === 'needsAction' ? 'Not answered yet' : e.says === 'declined' ? 'You said no' : '', e.place.replace(/https?:\/\/\S+/g, 'Online').replace(/\s*\n\s*/g, ', '), K.calendars.length > 1 ? K.calendar(e.cal).name : ''].filter(Boolean).join(' · ');
    if (more) what.appendChild(el('span', 'small', more));
    x.appendChild(what);
    return x;
  }
  function dayList(date, heading, bare) {
    var box = el('section', 'cal-list'), list = K.on(date), h = el('h3', date === K.today() ? 'today' : '', (date === K.today() ? 'Today, ' : '') + heading);
    box.appendChild(h);
    list.forEach(function (e) { box.appendChild(row(e, date)); });
    if (!list.length && !bare) box.appendChild(el('p', 'small', 'Nothing here.'));
    return box;
  }

  // ── the three ways to look at it ────────────────────────────────────────────
  function month() {
    var s = span(), grid = el('div', 'cal-month'), today = K.today();
    for (var i = 0; i < 7; i++) grid.appendChild(el('span', 'cal-wd', K.said(K.addDays(s[0], i), { weekday: 'short' })));
    for (var d = s[0]; d <= s[1]; d = K.addDays(d, 1)) grid.appendChild(cell(d, today));
    view.appendChild(grid);
    var day = dayList(picked, long(picked)), add = button('link-btn', 'Add an event on this day', function () { fresh(picked); });
    day.id = 'cal-picked'; add.setAttribute('data-f', 'add'); day.appendChild(add); view.appendChild(day);
  }
  function cell(date, today) {
    var list = K.on(date), box = el('div', 'cal-cell' + (date.slice(0, 7) !== at.slice(0, 7) ? ' other' : '') + (date === picked ? ' picked' : '') + (date === today ? ' today' : '')); box.setAttribute('data-date', date);
    var pick = function () { picked = date; draw(); if (!wide.matches) byId('cal-picked').scrollIntoView({ block: 'nearest' }); };
    var n = button('cal-n', String(+date.slice(8)), pick);
    n.setAttribute('aria-label', long(date) + (list.length ? ', ' + list.length + (list.length === 1 ? ' event' : ' events') : '')); n.setAttribute('aria-pressed', String(date === picked)); n.setAttribute('data-f', 'n' + date);
    box.appendChild(n);
    var dots = el('span', 'cal-dots'); dots.setAttribute('aria-hidden', 'true');
    list.slice(0, 4).forEach(function (e) { var o = el('i'); o.style.background = colour(e); dots.appendChild(o); });
    box.appendChild(dots);
    var room = list.length > 4 ? 3 : 4;
    list.slice(0, room).forEach(function (e) { box.appendChild(chip(e, date)); });
    if (list.length > room) box.appendChild(button('cal-more', 'and ' + (list.length - room) + ' more', pick));
    box.addEventListener('click', function (ev) { if (ev.target === box || ev.target === dots) pick(); });
    onDrop(box, function (e) { return { date: date }; });
    return box;
  }
  /** Events that overlap stand side by side. */
  function lanes(list, date) {
    var parts = list.map(function (e) { return { e: e, a: e.from < date ? 0 : minutes(e.t0), z: e.to > date ? 1440 : e.t1 === '24:00' ? 1440 : minutes(e.t1) }; });
    var group = [], ends = [], until = 0;
    var close = function () { group.forEach(function (p) { p.of = ends.length; }); group = []; ends = []; };
    parts.sort(function (x, y) { return x.a - y.a || y.z - x.z; }).forEach(function (p) {
      p.z = Math.max(p.z, p.a + 26);
      if (p.a >= until) { close(); until = 0; }
      for (p.lane = 0; ends[p.lane] > p.a; p.lane++);
      ends[p.lane] = p.z; group.push(p); until = Math.max(until, p.z);
    });
    close();
    return parts;
  }
  function week() {
    var s = span(), days = [], today = K.today();
    for (var d = s[0]; d <= s[1]; d = K.addDays(d, 1)) days.push(d);
    if (!wide.matches) { days.forEach(function (x) { view.appendChild(dayList(x, long(x))); }); return; }
    var box = el('div', 'cal-week'), head = el('div', 'cal-week-head'), body = el('div', 'cal-week-body');
    box.tabIndex = 0; box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'The week by the hour');
    head.appendChild(el('span', 'cal-hour', 'All day'));
    days.forEach(function (date) {
      var c = el('div', 'cal-top' + (date === today ? ' today' : '')), h = button('cal-n', K.said(date, { weekday: 'short' }) + ' ' + +date.slice(8), function () { fresh(date); });
      h.setAttribute('aria-label', 'Add an event on ' + long(date)); h.setAttribute('data-f', 'h' + date); c.appendChild(h);
      K.on(date).filter(function (e) { return e.allDay; }).forEach(function (e) { c.appendChild(chip(e, date)); });
      onDrop(c, function (e) { return e.allDay ? { date: date } : null; });
      head.appendChild(c);
    });
    var scale = el('div', 'cal-scale'); scale.style.height = 24 * HOUR + 'px';
    for (var h = 1; h < 24; h++) { var mark = el('span', '', K.clock(('0' + h).slice(-2) + ':00')); mark.style.top = h * HOUR + 'px'; scale.appendChild(mark); }
    body.appendChild(scale);
    days.forEach(function (date) {
      var col = el('div', 'cal-col' + (date === today ? ' today' : '')); col.style.height = 24 * HOUR + 'px'; col.style.setProperty('--hour', HOUR + 'px');
      lanes(K.on(date).filter(function (e) { return !e.allDay; }), date).forEach(function (p) {
        var x = chip(p.e, date); x.classList.remove('full'); x.style.top = p.a / 60 * HOUR + 'px'; x.style.height = Math.max((p.z - p.a) / 60 * HOUR - 2, 18) + 'px';
        x.style.left = p.lane / p.of * 100 + '%'; x.style.width = 'calc(' + 100 / p.of + '% - 3px)'; col.appendChild(x);
      });
      if (date === today) { var now = el('i', 'cal-now'); now.style.top = minutes(K.local(Date.now()).time) / 60 * HOUR + 'px'; col.appendChild(now); }
      var where = function (ev) { return Math.floor((ev.clientY - col.getBoundingClientRect().top) / HOUR * 4) * 15; };
      col.addEventListener('click', function (ev) { if (ev.target === col) fresh(date, asTime(Math.floor(where(ev) / 30) * 30)); });
      onDrop(col, function (e, ev) { return e.allDay ? null : { date: date, time: asTime(where(ev) - Math.round((held.grab || 0) / HOUR * 4) * 15) }; });
      body.appendChild(col);
    });
    box.appendChild(head); box.appendChild(body); view.appendChild(box);
    box.scrollTop = scrolled === null ? 6.75 * HOUR : scrolled;
    box.addEventListener('scroll', function () { scrolled = box.scrollTop; });
  }
  function list() {
    var s = span(), any = false;
    for (var d = s[0]; d <= s[1]; d = K.addDays(d, 1)) if (K.on(d).length) { any = true; view.appendChild(dayList(d, long(d), true)); }
    if (!any) view.appendChild(el('p', 'cal-none', 'Nothing in these 30 days.'));
  }

  function draw() {
    strip();
    if (!page.open) return;
    var on = page.contains(document.activeElement) && document.activeElement.getAttribute('data-f'), s = span();
    byId('cal-name').textContent = name();
    all('[data-look]', page).forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-look') === mode)); });
    state(); which();
    view.textContent = ''; ({ month: month, week: week, list: list })[mode]();
    var again = on && all('[data-f]', page).filter(function (x) { return x.getAttribute('data-f') === on; })[0];
    if (again && !sheet.open) again.focus({ preventScroll: true });
  }
  /** Says whether this is live, and what to do if it is not. */
  function state() {
    var box = byId('cal-state'), when = Date.parse(document.body.getAttribute('data-written')), now = JSON.stringify([K.state, K.busy > 0, K.readAt, K.trouble]);
    if (box.getAttribute('data-now') === now) return;
    box.setAttribute('data-now', now); box.textContent = ''; box.className = 'cal-state' + (K.state === 'live' && !K.trouble ? ' live' : '');
    var text = el('span'); box.appendChild(text);
    if (K.trouble) {
      text.textContent = K.trouble.say;
      if (K.trouble.link) box.appendChild(out(K.trouble.link.href, K.trouble.link.label));
      box.appendChild(button('plain', 'Try again', function () { look(true); }));
    } else if (K.state === 'live') {
      text.textContent = K.busy ? 'Reading your Google Calendar…' : 'Live from your Google Calendar' + (K.readAt ? ', ' + B.timeWords(K.readAt) : '') + '.';
      if (!K.busy) box.appendChild(button('link-btn', 'Look again', function () { look(true); }));
    } else if (K.state === 'asking') text.textContent = 'Connecting to your Google Calendar. If Claude asks whether this page may use it, choose “Allow”.';
    else {
      var day = B.dayWords(when);
      text.textContent = 'This is how your calendar was ' + (day === 'Today' ? 'at ' + B.timeWords(when) : day === 'Yesterday' ? 'yesterday' : 'on ' + day) + ', for the 30 days after that.';
      if (K.google) box.appendChild(button('kit-btn', 'Show it live and change it here', function () { look(true); }));
    }
  }
  /** Which calendars are shown. */
  function which() {
    var box = byId('cal-which'); box.textContent = '';
    if (K.calendars.length < 2) return;
    K.calendars.forEach(function (c) {
      var x = button('cal-pick', c.name, function () {
        K.show(c.id, !K.isOn(c.id)).catch(function () { B.say('That could not be saved. Check your connection and try again.'); });
        go();
      });
      x.style.setProperty('--c', c.color); x.setAttribute('aria-pressed', String(K.isOn(c.id))); x.setAttribute('data-f', 'c' + c.id); box.appendChild(x);
    });
  }
  /** Connect if that is still to do, and read what is on the page and in the week at the top. */
  async function look(anew) {
    try { await K.connect(); } catch (e) { return false; }
    var s = span(), w = given.week || [];
    if (page.open) await K.read(s[0], s[1], anew);
    if (w.length && !(page.open && s[0] <= w[0].date && s[1] >= w[w.length - 1].date)) await K.read(w[0].date, w[w.length - 1].date, anew);
    return K.state === 'live';
  }

  // ── moving with the mouse ───────────────────────────────────────────────────
  var held = {};
  function drag(x, e, date) {
    if (!e.live || e.why || !wide.matches) return;
    x.draggable = true;
    x.addEventListener('dragstart', function (ev) {
      held = { e: e, date: date, grab: x.parentNode.classList.contains('cal-col') && e.from === date ? ev.clientY - x.getBoundingClientRect().top : 0 };
      ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', e.title);
    });
    x.addEventListener('dragend', function () { held = {}; all('.over', page).forEach(function (o) { o.classList.remove('over'); }); });
  }
  function onDrop(box, where) {
    box.addEventListener('dragover', function (ev) { if (held.e && where(held.e, ev)) { ev.preventDefault(); box.classList.add('over'); } });
    box.addEventListener('dragleave', function () { box.classList.remove('over'); });
    box.addEventListener('drop', function (ev) {
      ev.preventDefault(); box.classList.remove('over');
      var e = held.e, to = e && where(e, ev); if (!to) return;
      // Taken hold of on its second day, it moves by as many days as it was carried.
      shift(e, K.addDays(e.from, K.daysFrom(held.date, to.date)), to.time || e.t0);
    });
  }
  function fields(e) { return { title: e.title, allDay: e.allDay, from: e.from, t0: e.allDay ? '09:00' : e.t0, to: e.until.date, t1: e.allDay ? '10:00' : e.until.time, place: e.place, notes: e.notes, cal: e.cal }; }
  /** The same, beginning at another time and lasting as long. */
  function later(d, from, t0) {
    var was = K.moment(d.from, d.t0), n = Object.assign({}, d, { from: from, t0: t0 });
    if (d.allDay) { n.to = K.addDays(from, Math.max(0, K.daysFrom(d.from, d.to))); return n; }
    var end = K.local(K.moment(from, t0) + Math.max(0, K.moment(d.to, d.t1) - was)); n.to = end.date; n.t1 = end.time;
    return n;
  }
  async function shift(e, from, t0) {
    var d = fields(e), n = later(d, from, t0);
    if (n.from === d.from && n.t0 === d.t0) return;
    // Others would get a mail about it, or it is one of many: that is decided in the form.
    if (e.guests.length || e.repeats) { open(e, n); return; }
    B.say('Moving “' + clip(e.title) + '”…');
    var r = await K.edit(e, n);
    await after(n);
    B.say(r.ok ? 'Moved to ' + whenWords(n) + '.' : r.say, r.ok ? 'Undo' : '', function () { undo(r.id, d); });
  }
  async function undo(id, d) {
    var e = K.find(id), r = e ? await K.edit(e, d) : { say: 'That could not be undone here. Open it and change it back.' };
    await after(d); B.say(r.ok ? 'It is as it was.' : r.say);
  }
  /** After a change: what Google holds now, on the page, at the top and on the event's own days. */
  async function after(d) {
    await look(true);
    var s = span();
    if (d && K.state === 'live' && !(page.open && s[0] <= d.from && s[1] >= d.from)) await K.read(d.from, d.to > d.from ? d.to : d.from, true);
  }
  var clip = function (t) { return t.length > 40 ? t.slice(0, 40).trim() + '…' : t; };
  function whenWords(d) { return K.said(d.from, { weekday: 'long', month: 'short', day: 'numeric' }) + (d.allDay ? '' : ', ' + K.clock(d.t0)); }

  // ── one event, to see and to change ─────────────────────────────────────────
  var F = {}; ['title', 'allday', 'from', 't0', 'to', 't1', 'cal', 'repeat', 'place', 'notes'].forEach(function (k) { F[k] = byId('event-' + k); });
  var here = { e: null, d: null }, saidBox = byId('event-said'), save = byId('event-save'), drop = byId('event-delete'), busy = false;
  function told(text, link) { saidBox.textContent = text || ''; if (link) { saidBox.appendChild(document.createTextNode(' ')); saidBox.appendChild(out(link.href, link.label)); } }
  function hold(on, text) { busy = on; [save, drop].concat(all('#event-about button', sheet)).forEach(function (b) { b.disabled = on; }); byId('event-fields').disabled = on; told(text); }
  function fill(d) {
    F.title.value = d.title; F.allday.checked = d.allDay; F.from.value = d.from; F.t0.value = d.t0; F.to.value = d.to; F.t1.value = d.t1; F.place.value = d.place || ''; F.notes.value = d.notes || '';
    times();
  }
  function times() { [F.t0, F.t1].forEach(function (x) { x.hidden = F.allday.checked; }); }
  function typed() { return { title: F.title.value.trim(), allDay: F.allday.checked, from: F.from.value, t0: F.t0.value, to: F.to.value, t1: F.t1.value, place: F.place.value.trim(), notes: F.notes.value.trim(), cal: here.e ? here.e.cal : F.cal.value, repeat: here.e ? '' : F.repeat.value }; }
  var same = function (a, b) { return ['title', 'allDay', 'from', 'to', 'place', 'notes'].concat(a.allDay ? [] : ['t0', 't1']).every(function (k) { return (a[k] || '') === (b[k] || ''); }); };

  /** Show an event. `d` is what the form should hold if that is not what the event says. */
  function open(e, d) {
    here = { e: e, d: fields(e) };
    var change = e.live && !e.why, about = byId('event-about');
    byId('event-name').textContent = change ? 'Change this event' : e.title;
    byId('event-fields').hidden = !change; save.hidden = !change; drop.hidden = !change;
    byId('event-new-only').hidden = true;
    drop.textContent = 'Delete'; byId('event-close').textContent = change ? 'Cancel' : 'Close';
    about.textContent = ''; hold(false, '');
    var p = function (text, cls) { if (text) about.appendChild(el('p', cls || '', text)); };
    if (change) fill(d || here.d);
    else {
      p(K.said(e.from, { weekday: 'long', month: 'long', day: 'numeric' }) + (e.to !== e.from ? ' to ' + K.said(e.to, { weekday: 'long', month: 'long', day: 'numeric' }) : '') + ', ' + K.hours(e).replace(/^All/, 'all'), 'event-when');
      p(e.place); p(e.notes, 'event-notes');
    }
    if (e.guests.length) {
      p('With ' + e.guests.slice(0, 8).map(function (g) { return g.name + ({ accepted: ' (yes)', declined: ' (no)', tentative: ' (maybe)' }[g.says] || ''); }).join(', ') + (e.guests.length > 8 ? ' and ' + (e.guests.length - 8) + ' more' : '') + '.', 'small');
      if (change) p((e.guests.length === 1 ? e.guests[0].name + ' gets' : 'All ' + e.guests.length + ' guests get') + ' an email from Google when you save a change or delete this.', 'kept-here');
    }
    if (change && e.repeats) p('This one repeats. What you do here changes only this day. To change all of them, open it in Google Calendar.', 'kept-here');
    if (e.live && e.says) answers(e, about);
    if (e.live && e.why) p(e.why, 'small');
    if (!e.live) {
      p('To change it here, show your calendar live first.', 'small');
      about.appendChild(button('plain', 'Show it live', async function () {
        hold(true, 'Connecting. If Claude asks whether this page may use your calendar, choose “Allow”.');
        var worked = await look(true), found = worked && K.on(e.from).filter(function (x) { return x.live && x.title === e.title && x.start === e.start; })[0];
        if (!sheet.open || here.e !== e) return;
        if (found) open(found); else { hold(false); told(worked ? 'This is no longer in your calendar as it was. Close this to see what is there now.' : (K.trouble || {}).say, worked ? null : (K.trouble || {}).link); }
      }));
    }
    var links = el('p', 'links');
    if (e.join) links.appendChild(out(e.join, 'Join online'));
    if (e.href) links.appendChild(out(e.href, /google\.com/.test(e.href) ? 'Open in Google Calendar' : 'Open in Outlook'));
    if (links.children.length) about.appendChild(links);
    if (!sheet.open) sheet.showModal();
    sheet.scrollTop = 0; (d ? save : byId('event-name')).focus();
    if (d && !same(d, here.d)) told('Press Save to move it to ' + whenWords(d) + '.');
  }
  function answers(e, about) {
    var box = el('div', 'pick'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Your answer');
    about.appendChild(el('p', 'small', (e.says === 'needsAction' ? 'You have not answered this invitation.' : 'Your answer to this invitation:') + (e.repeats ? ' This is for this day only.' : '')));
    [['accepted', 'Yes'], ['tentative', 'Maybe'], ['declined', 'No']].forEach(function (a) {
      var x = button('', a[1], async function () {
        hold(true, 'Sending your answer…');
        var r = await K.answer(e, a[0]);
        await after(here.d);
        if (r.ok) { sheet.close(); B.say('Answered: ' + a[1].toLowerCase() + '.'); } else { hold(false); told(r.say, r.link); }
      });
      x.setAttribute('aria-pressed', String(e.says === a[0])); box.appendChild(x);
    });
    about.appendChild(box);
  }
  /** A new event on this day. `d` holds whatever is known about it already. */
  function fresh(date, time, d) {
    var now = K.local(Date.now()), t = time || (date === now.date ? asTime(Math.min(Math.floor(minutes(now.time) / 60) * 60 + 60, 23 * 60)) : '09:00');
    var end = K.local(K.moment(date, t) + 3600000);
    here = { e: null, d: Object.assign({ title: '', allDay: false, from: date, t0: t, to: end.date, t1: end.time, place: '', notes: '' }, d) };
    byId('event-name').textContent = 'New event'; byId('event-about').textContent = '';
    byId('event-fields').hidden = false; byId('event-new-only').hidden = false; save.hidden = false; drop.hidden = true; byId('event-close').textContent = 'Cancel';
    F.cal.textContent = '';
    K.calendars.filter(function (c) { return c.write; }).forEach(function (c) { var o = el('option', '', c.name); o.value = c.id; F.cal.appendChild(o); });
    F.cal.parentNode.hidden = F.cal.options.length < 2; F.repeat.value = '';
    hold(false, K.state === 'live' ? '' : 'When you press Save, Claude may ask if this page may use your calendar. Choose “Allow”.');
    fill(here.d);
    if (!sheet.open) sheet.showModal();
    sheet.scrollTop = 0; F.title.focus();
  }

  F.allday.addEventListener('change', times);
  // Moving the start moves the end along, so it lasts as long as before.
  var last = {};
  [F.from, F.t0].forEach(function (x) {
    x.addEventListener('focus', function () { last = typed(); });
    x.addEventListener('change', function () {
      var d = typed(); if (!d.from || !d.t0 || !last.from || !last.to || !last.t0 || !last.t1) return;
      var n = later(last, d.from, d.t0); F.to.value = n.to; F.t1.value = n.t1; last = typed();
    });
  });
  byId('event-form').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    if (busy || save.hidden) return;
    var d = typed(), e = here.e, was = here.d;
    if (!d.title) { told('Give it a title first.'); F.title.focus(); return; }
    if (!d.from || !d.to || (!d.allDay && (!d.t0 || !d.t1))) { told('A day or a time is missing.'); return; }
    if (d.to < d.from || (!d.allDay && d.to === d.from && d.t1 < d.t0)) { told('It ends before it begins. Check the days and times.'); F.to.focus(); return; }
    hold(true, 'Saving…');
    var r = e ? await K.edit(e, d) : await K.add(d);
    if (!r.ok) { if (r.unsure) await after(d); hold(false); told(r.say, r.link); return; }
    if (r.same) { sheet.close(); return; }
    if (page.open) { var s = span(); picked = d.from; if (mode === 'month' ? at.slice(0, 7) !== d.from.slice(0, 7) : d.from < s[0] || d.from > s[1]) at = d.from; }
    await after(d); sheet.close();
    var now = K.find(r.id), other = now && (now.from !== d.from || now.allDay !== d.allDay || (!d.allDay && now.t0 !== d.t0));
    if (other) B.say('Saved, but your calendar shows it on ' + whenWords(now) + '. Look at it once more.', 'Open it', function () { open(now); });
    else if (e) B.say('Saved in your Google Calendar.', e.guests.length || !now ? '' : 'Undo', function () { undo(r.id, was); });
    else B.say(now || d.repeat ? 'Added to your Google Calendar: ' + whenWords(d) + '.' : 'Added. It can take a moment before it shows here.');
  });
  drop.addEventListener('click', async function () {
    var e = here.e; if (!e || busy) return;
    if (drop.textContent === 'Delete') {
      drop.textContent = 'Yes, delete it';
      told('Delete “' + clip(e.title) + '”' + (e.repeats ? ' on this day' : '') + '?' + (e.guests.length ? ' The guests get an email about it.' : ''));
      return;
    }
    hold(true, 'Deleting…');
    var r = await K.remove(e);
    await after(here.d);
    if (r.ok) { sheet.close(); B.say('Deleted. Google keeps it in its Trash for about 30 days.'); }
    else { drop.textContent = 'Delete'; hold(false); told(r.say, r.link); }
  });
  byId('event-close').addEventListener('click', function () { sheet.close(); });
  sheet.addEventListener('cancel', function (ev) {
    if (busy) { ev.preventDefault(); return; }
    if (!save.hidden && !same(typed(), here.d) && !sheet.getAttribute('data-asked')) { ev.preventDefault(); sheet.setAttribute('data-asked', '1'); told('This is not saved yet. Press Save to keep it, or Cancel to drop it.'); }
  });
  sheet.addEventListener('close', function () { sheet.removeAttribute('data-asked'); });

  // ── the week at the top of the briefing ─────────────────────────────────────
  var drawn = '';
  function strip() {
    var days = given.week || [];
    if (K.state !== 'live' || !K.readAt || !days.length) return;
    var lists = days.map(function (day) { return entries(day); }), now = JSON.stringify(lists.map(function (l) { return l.map(function (x) { return [x.text, x.hours, x.about, x.waiting, x.clash]; }); }));
    if (now === drawn) return;
    drawn = now;
    days.forEach(function (day, i) {
      var list = lists[i], b = all('.day').filter(function (x) { return x.getAttribute('data-day') === day.date; })[0], p = all('.day-panel').filter(function (x) { return x.getAttribute('data-day') === day.date; })[0];
      if (!b || !p) return;
      b.textContent = ''; b.appendChild(el('b', '', day.name));
      list.slice(0, 4).forEach(function (x) { var s = el('span'); if (x.time) { s.appendChild(el('b', '', x.time)); s.appendChild(document.createTextNode(' ')); } s.appendChild(document.createTextNode(x.text.length > 60 ? x.text.slice(0, 60).trim() + '…' : x.text)); b.appendChild(s); });
      if (!list.length) b.appendChild(el('span', '', 'Nothing set'));
      if (list.length > 4) b.appendChild(el('span', '', 'and ' + (list.length - 4) + ' more'));
      var tools = p.querySelector('.day-do'), box = el('div', 'events'); p.textContent = ''; p.appendChild(el('h2', '', day.title));
      list.forEach(function (x) {
        var v = el('div', 'event'), add = function (tag, cls, text) { if (text) v.appendChild(el(tag, cls, text)); };
        add('p', 'hours', x.hours); add('h3', '', x.title); add('p', 'small', x.about); if (x.waiting) add('p', 'small', 'You have not answered this invite.');
        [['Clash:', (x.clash || []).length ? 'same time as ' + x.clash.join(' and ') + '.' : ''], ['Before this:', (x.before || []).length ? x.before.join('. ') + '.' : ''], ['', x.note]].forEach(function (k) { if (k[1]) { var q = el('p', 'know'); if (k[0]) { q.appendChild(el('b', '', k[0])); q.appendChild(document.createTextNode(' ')); } q.appendChild(document.createTextNode(k[1])); v.appendChild(q); } });
        if (x.e) v.appendChild(button('link-btn', x.waiting ? 'Answer' : x.e.why ? 'Open' : 'Open or change', function () { open(x.e); }));
        else if (x.href) v.appendChild(out(x.href, x.link));
        box.appendChild(v);
      });
      p.appendChild(list.length ? box : el('p', '', 'Nothing on your calendar.'));
      var refused = K.on(day.date).filter(no); if (refused.length) p.appendChild(el('p', 'small', 'You said no to: ' + refused.map(function (e) { return e.title; }).join(', ') + '.'));
      if (tools) p.appendChild(tools);
    });
  }
  /** The live events of a day, with what the briefing wrote about them, and the deadlines that are only in mail. */
  function entries(day) {
    var was = {}, out_ = [], events = K.on(day.date).filter(function (e) { return !no(e); }), timed = events.filter(function (e) { return !e.allDay && e.takes; });
    (day.entries || []).forEach(function (x) { if (x.key) was[x.key] = x; else out_.push(x); });
    events.forEach(function (e) {
      var x = was[e.title + '|' + (e.allDay ? e.from : e.start)] || {}, wait = e.says === 'needsAction'; x.used = true;
      var clash = timed.indexOf(e) < 0 ? [] : timed.filter(function (o) { return o !== e && o.start < e.end && e.start < o.end; });
      var first = clash.length && (wait || clash.every(function (o) { return o.says !== 'needsAction' && o.start <= e.start; }));
      var people = e.guests.map(function (g) { return g.name; }), place = /zoom\.us/i.test(e.place) ? 'on Zoom' : /meet\.google/i.test(e.place) ? 'on Google Meet' : /teams\./i.test(e.place) ? 'on Teams' : /^https?:/i.test(e.place) ? '' : e.place.replace(/\s*\n\s*/g, ', ').slice(0, 70);
      out_.push({ sort: e.allDay || e.from < day.date ? '' : e.t0, time: e.allDay ? 'All day' : e.from < day.date ? '' : K.clock(e.t0), text: (first ? 'Clash: ' : '') + e.title, hours: K.hours(e), title: e.title,
        about: [people.length > 3 ? people.slice(0, 3).join(', ') + ' and ' + (people.length - 3) + ' others' : people.join(' and '), place].filter(Boolean).join(', '), waiting: wait, clash: clash.map(function (o) { return o.title; }), before: x.before || [], note: x.note || '', e: e });
    });
    // What was due before an event that has moved is still due.
    Object.keys(was).forEach(function (k) { var x = was[k]; if (!x.used && (x.before || []).length) out_.push({ sort: x.sort, time: x.time, text: 'Due: ' + x.before[0], hours: 'By ' + x.time, title: 'Due: ' + x.before.join('. '), about: 'Not on your calendar.', before: [], clash: [] }); delete x.used; });
    return out_.sort(function (a, b) { return (a.sort || '').localeCompare(b.sort || ''); });
  }

  // ── buttons and links ───────────────────────────────────────────────────────
  byId('cal-back').addEventListener('click', function () { move(-1); });
  byId('cal-next').addEventListener('click', function () { move(1); });
  byId('cal-now').addEventListener('click', function () { at = picked = K.today(); scrolled = null; go(); });
  byId('cal-new').addEventListener('click', function () { fresh(mode === 'month' ? picked : at > K.today() ? at : K.today()); });
  all('[data-look]', page).forEach(function (b) { b.addEventListener('click', function () { mode = b.getAttribute('data-look'); at = picked; try { localStorage.setItem(LOOK, mode); } catch (e) {} go(); }); });
  wide.addEventListener('change', draw);
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('.day-do button'), a = ev.target.closest && ev.target.closest('a[href^="https://calendar.google.com/calendar/render"], a[href*="calendar%2Frender%3Faction%3DTEMPLATE"]');
    if (b) { var date = b.closest('.day-panel').getAttribute('data-day'); if (b.classList.contains('open-event')) fresh(date); else { at = picked = date; B.open('calendar'); } return; }
    // "Add to calendar" fills in the form here, once the calendar is live. Before that it opens Google's.
    if (!a || K.state !== 'live' || ev.button || ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
    var d = fromLink(a.href); if (d) { ev.preventDefault(); ev.stopPropagation(); fresh(d.from, d.t0, d); }
  }, true);
  function fromLink(href) {
    try {
      var u = new URL(href); if (u.searchParams.get('continue')) u = new URL(u.searchParams.get('continue'));
      var m = (u.searchParams.get('dates') || '').match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)\d\d)?\/(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)\d\d)?$/); if (u.searchParams.get('action') !== 'TEMPLATE') return null;
      var d = { title: u.searchParams.get('text') || '', notes: u.searchParams.get('details') || '', place: u.searchParams.get('location') || '' };
      if (!m) return Object.assign(d, { from: K.today() });
      d.from = m[1] + '-' + m[2] + '-' + m[3]; d.to = m[6] + '-' + m[7] + '-' + m[8]; d.allDay = !m[4];
      if (d.allDay) { d.to = d.to > d.from ? K.addDays(d.to, -1) : d.from; d.t0 = '09:00'; d.t1 = '10:00'; }
      else { d.t0 = m[4] + ':' + m[5]; d.t1 = m[9] + ':' + m[10]; if (d.to === d.from && d.t1 <= d.t0) { var z = K.local(K.moment(d.from, d.t0) + 1800000); d.to = z.date; d.t1 = z.time; } }
      return d;
    } catch (e) { return null; }
  }

  B.page('calendar', page, function () { byId('cal-state').removeAttribute('data-now'); draw(); if (K.state === 'live' || (K.wasLive() && K.state === 'morning')) look(false); });
  page.addEventListener('close', function () { if (sheet.open && !busy) sheet.close(); });
  K.watch(draw); C.watch(function () { draw(); if (C.state !== 'waiting' && K.wasLive() && K.state === 'morning') look(false); });
  // Something added on the phone shows up here when the page is looked at again.
  var again = function (after) { return function () { if (!document.hidden && K.state === 'live' && !sheet.open && !K.busy && Date.now() - K.readAt > after) look(true); }; };
  document.addEventListener('visibilitychange', again(60000)); setInterval(again(600000), 60000);
})();
