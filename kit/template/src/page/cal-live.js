// {{NAME}}'s calendar, for calendar.js: what the last briefing knew, and then the real one,
// read and changed through the Google Calendar that is connected to Claude. Nothing is
// changed unless someone presses for it, and after every change the calendar is read again,
// so that the page shows what Google holds and not what was hoped for.
(function () {
  'use strict';
  var B = window.briefing, C = B.choices, TZ = '{{TIME_ZONE}}', MINUTE = 60000;
  var given = C.given.calendar || { events: [], calendars: [], me: '' };

  // ── days and times, always in {{NAME}}'s own time zone ──────────────────────────
  var asParts = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  function local(ms) {
    var p = {}; asParts.formatToParts(new Date(ms)).forEach(function (x) { p[x.type] = x.value; });
    return { date: p.year + '-' + p.month + '-' + p.day, time: p.hour + ':' + p.minute };
  }
  /** The moment at which it is this date and time there. */
  function moment(date, time) {
    var want = Date.parse(date + 'T' + time + ':00Z'), t = want;
    for (var i = 0; i < 3; i++) { var l = local(t), off = want - Date.parse(l.date + 'T' + l.time + ':00Z'); if (!off) break; t += off; }
    return t;
  }
  function addDays(date, n) { return new Date(Date.parse(date + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10); }
  function daysFrom(a, b) { return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000); }
  function said(date, options) { return new Date(date + 'T12:00:00Z').toLocaleDateString('en-US', Object.assign({ timeZone: 'UTC' }, options)); }
  function clock(time) {
    var h = +time.slice(0, 2), m = time.slice(3);
    return h === 12 && m === '00' ? 'Noon' : (h % 12 || 12) + (m === '00' ? '' : ':' + m) + (h < 12 ? ' AM' : ' PM');
  }
  function hours(e) {
    if (e.allDay) return 'All day';
    if (e.end <= e.start) return clock(e.t0);
    var a = clock(e.t0), b = clock(e.t1);
    if (e.to !== e.from) return a + ' to ' + said(e.to, { weekday: 'short' }) + ' ' + b;
    return /[AP]M$/.test(a) && a.slice(-2) === b.slice(-2) ? a.slice(0, -3) + ' to ' + b : a + ' to ' + b.replace('Noon', 'noon');
  }

  // ── events ──────────────────────────────────────────────────────────────────
  var COLORS = ['#3E6079', '#56663A', '#8A5A12', '#7A4A63', '#2F6B66', '#94472F', '#5A5590', '#6B6257'];
  var text = function (x) { return typeof x === 'string' ? x : ''; };
  var web = function (x) { return /^https:\/\//.test(text(x)) ? x : ''; };
  /** Notes can be written as a web page. Read here as plain words; nothing in them runs. */
  function plain(html) {
    if (!/<[a-z!/]|&[a-z#]/i.test(html)) return html;
    var d = new DOMParser().parseFromString(html.replace(/<br\s*\/?>|<\/(p|div|li)>/gi, '\n'), 'text/html');
    return (d.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
  }
  /** One shape for every event. `from` and `to` are its first and last day; `until` is when it ends, as a form says it. */
  function shape(e, start, end, allDay) {
    if (allDay) {
      e.from = start; e.to = end > start ? addDays(end, -1) : start; e.t0 = '00:00'; e.t1 = '24:00';
      e.start = moment(e.from, '00:00'); e.end = moment(addDays(e.to, 1), '00:00'); e.until = { date: e.to, time: '' };
    } else {
      e.start = Date.parse(start); e.end = Math.max(Date.parse(end) || e.start, e.start);
      var a = local(e.start), z = local(e.end);
      e.from = a.date; e.t0 = a.time; e.to = z.date; e.t1 = z.time; e.until = z;
      // One that ends at midnight belongs to the day before.
      if (z.time === '00:00' && z.date > a.date) { e.to = addDays(z.date, -1); e.t1 = '24:00'; }
    }
    e.allDay = !!allDay;
    return e;
  }
  function known(r) { return shape({ id: '', title: r[0] || '(no title)', place: r[4], cal: r[5], href: web(r[6]), says: r[7], notes: '', guests: [], takes: true, live: false }, r[1], r[2], r[3]); }
  function read(raw, cal) {
    if (!raw || !raw.id || raw.status === 'cancelled' || !raw.start) return null;
    var day = raw.start.date, start = day || raw.start.dateTime, end = raw.end && (raw.end.date || raw.end.dateTime);
    if (!start || isNaN(Date.parse(start))) return null;
    var people = (Array.isArray(raw.attendees) ? raw.attendees : []).filter(function (a) { return a && a.email && !a.resource; });
    var self = people.filter(function (a) { return a.self; })[0], host = raw.organizer || {};
    var kind = text(raw.eventType).toLowerCase().replace(/_/g, '');
    var e = {
      id: raw.id, cal: cal.id, title: text(raw.summary) || '(no title)', place: text(raw.location), rawNotes: text(raw.description), notes: plain(text(raw.description)),
      href: web(raw.htmlLink), join: web(raw.hangoutLink) || (text(raw.location).match(/https:\/\/[^\s<>"]+/) || [''])[0],
      guests: people.filter(function (a) { return !a.self; }).map(function (a) { return { name: text(a.displayName) || a.email, says: text(a.responseStatus) }; }),
      says: self && !(self.organizer || host.self) ? text(self.responseStatus) : '', host: text(host.displayName) || text(host.email),
      repeats: !!(raw.recurringEventId || (raw.recurrence && raw.recurrence.length) || /_\d{8}(T\d{6}Z)?$/.test(raw.id)), takes: raw.transparency !== 'transparent' && !/FREE$/.test(text(raw.availability)), live: true
    };
    var own = !raw.organizer || host.self || host.email === cal.id || (raw.guestsCanModify || (raw.guestPermissions || {}).guestsCanModify);
    e.why = !cal.write ? 'You can look at this calendar, but not change it.'
      : kind && kind !== 'default' ? 'Google made this entry itself, so it can only be changed there.'
      : !own ? (e.host || 'Someone else') + ' set this up, so only they can change it.' : '';
    return shape(e, start, end || start, !!day);
  }

  // ── what is shown ───────────────────────────────────────────────────────────
  var held = {}, seen = {}, era = 0, listeners = [], mcp = null, server = 'Google Calendar', going = null;
  var K = B.calendar = {
    state: 'morning', // then "asking", "live" or "off" (with the reason in `trouble`)
    trouble: null, readAt: 0, busy: 0, me: given.me,
    google: given.google !== false, // without it nothing here can be live
    calendars: given.calendars.map(function (c, i) { return { id: c[0], name: c[1], color: COLORS[i % COLORS.length], write: !c[2], look: !!c[2] }; }),
    local: local, moment: moment, addDays: addDays, daysFrom: daysFrom, said: said, clock: clock, hours: hours,
    today: function () { return local(Date.now()).date; },
    watch: function (fn) { listeners.push(fn); },
    calendar: function (id) { return K.calendars.filter(function (c) { return c.id === id; })[0] || { id: id, name: '', color: COLORS[7], write: false }; },
    isOn: function (id) { return !(C.get('page').hide || {})[id]; },
    show: function (id, on) { return C.change('page', function (d) { d.hide = Object.assign({}, d.hide); if (on) delete d.hide[id]; else d.hide[id] = true; return d; }); },
    /** Everything on these days, in order. The same thing in two calendars is shown once. */
    between: function (from, to) {
      var out = [], once = {};
      Object.keys(held).forEach(function (cal) {
        if (!K.isOn(cal)) return;
        Object.keys(held[cal]).forEach(function (k) { var e = held[cal][k]; if (e.from <= to && e.to >= from) out.push(e); });
      });
      out.sort(function (a, b) { return b.allDay - a.allDay || a.start - b.start || (b.end - b.start) - (a.end - a.start) || !!a.why - !!b.why || a.title.localeCompare(b.title); });
      return out.filter(function (e) { var k = e.title + '|' + e.start + '|' + e.end; return once[k] ? false : (once[k] = true); });
    },
    on: function (date) { return K.between(date, date); }
  };
  function tell() { listeners.forEach(function (fn) { fn(); }); }
  given.events.forEach(function (r, i) { var e = known(r); if (e.from && !isNaN(e.start)) (held[e.cal] = held[e.cal] || {})['known' + i] = e; });
  K.calendars.forEach(function (c) { if (c.look) Object.keys(held[c.id] || {}).forEach(function (k) { held[c.id][k].why = 'This is from another account, as it was when the briefing was written. You change it there.'; }); });
  var alone = K.google && !K.calendars.some(function (c) { return !c.look; });
  if (alone) K.calendars = [{ id: given.me || 'primary', name: 'My calendar', color: COLORS[7], write: true }].concat(K.calendars);

  // ── what can go wrong, in words ─────────────────────────────────────────────
  var CONNECT = { href: 'https://claude.ai/customize/connectors', label: 'Open the connections' };
  function words(err) {
    var code = err && err.code, m = text(err && err.message);
    switch (code) {
      case 'needs_reauth': return { say: 'Google Calendar has to be connected again. Press “Connect” beside it there, then come back.', link: CONNECT };
      case 'server_not_connected': case 'server_not_found': return { say: 'Google Calendar is not connected to your Claude. Connect it there, then come back.', link: CONNECT };
      case 'selection_required': return { say: 'You have more than one Google Calendar connected. Try again, and choose the one to use when Claude asks.' };
      case 'not_in_manifest': case 'consent_required': return { say: 'This page may not use your calendar yet. Try again, and choose “Allow” when Claude asks. If it does not ask, open claude.ai/code, choose “daily-briefing” and write: “My calendar page does not work.”' };
      case 'approval_required': return { say: 'Claude needs your OK for this. Try again, and choose “Allow”.' };
      case 'blocked_by_policy': return { say: 'Your Claude does not let this page do that. You can do it in Google Calendar itself.' };
      case 'rate_limited': return { say: 'That was a lot at once. Wait a minute, then try again.' };
      case 'tool_error': return { say: /forbidden|permission|403|not allowed|writer/i.test(m) ? 'Google does not let you change this calendar.' : /not ?found|404|410|deleted/i.test(m) ? 'This is no longer in your calendar. It may have been deleted somewhere else.' : 'Google Calendar did not accept that. Nothing was changed.' };
      case 'held_export': return { say: m || 'Your calendar cannot be shown live here.' };
      case 'not_granted': case 'capability_disabled': case 'capability_removed': return { say: 'Your calendar cannot be reached from this page yet. Open claude.ai/code, choose “daily-briefing” and write: “My calendar page does not work.”' };
      default: return { say: 'Google Calendar does not answer just now. Try again in a minute.' };
    }
  }
  /** After these nobody knows whether a change was made, so it is never sent again by itself. */
  function unsure(err) { return !(err && err.code) || /^(server_unavailable|upstream_error|cancelled|response_too_large)$/.test(err.code); }

  // ── reading ─────────────────────────────────────────────────────────────────
  var pause = function (ms) { return new Promise(function (go) { setTimeout(go, ms); }); };
  async function ask(tool, input, fresh) {
    var options = { cache: { staleTime: MINUTE / 2, gcTime: 10 * MINUTE, refresh: !!fresh } };
    try { return (await mcp.callTool(server, tool, input, options)).payload || {}; }
    catch (err) {
      if (!err || err.retryable !== true) throw err;
      await pause(Math.min(err.retryAfterMs || 1500, 20000) + Math.random() * 500);
      return (await mcp.callTool(server, tool, input, options)).payload || {};
    }
  }
  /** Every page of an answer. Google sometimes sends an empty one with more behind it. */
  async function pages(tool, input, take, fresh) {
    var token = '';
    for (var i = 0; i < 12; i++) {
      var got = await ask(tool, token ? Object.assign({}, input, { pageToken: token }) : input, fresh);
      take(got);
      token = text(got.nextPageToken); if (!token) return;
    }
  }
  async function calendars() {
    var list = [], main = given.me;
    try {
      await pages('list_calendars', { pageSize: 100 }, function (got) {
        (got.calendars || got.items || []).forEach(function (c) { var id = c && text(c.id || c.calendarId); if (id) list.push({ id: id, name: text(c.summaryOverride) || text(c.summary) || text(c.name) || id, write: /^(owner|writer)$/i.test(c.accessRole || 'owner') }); });
      });
    } catch (err) { if (!err || err.code !== 'tool_error') throw err; }
    // The main one first, by a name that says so, then those the briefing reads, then the rest.
    var place = function (id) { var at = given.calendars.map(function (c) { return c[0]; }).indexOf(id); return id === main ? -1 : at < 0 ? 99 : at; };
    K.calendars.forEach(function (c) { if (!list.some(function (x) { return x.id === c.id; }) && c.id !== 'primary') list.push(c); });
    if (!list.length) list = K.calendars;
    list.sort(function (a, b) { return place(a.id) - place(b.id) || /#holiday@/.test(a.id) - /#holiday@/.test(b.id) || a.name.localeCompare(b.name); });
    K.calendars = list.slice(0, 40).map(function (c, i) { return { id: c.id, name: c.id === main && !c.look ? 'My calendar' : c.name, color: COLORS[i % COLORS.length], write: c.write, look: !!c.look }; });
  }
  async function load(cal, from, to, fresh) {
    if (cal.look) return; // not in this Google account: only the briefing can read it
    var key = cal.id + '|' + from + '|' + to;
    if (!fresh && Date.now() - (seen[key] || 0) < MINUTE) return;
    var began = era, found = {}, input = { calendarId: cal.id, startTime: from + 'T00:00:00', endTime: addDays(to, 1) + 'T00:00:00', timeZone: TZ, pageSize: 250, orderBy: 'startTime' };
    var take = function (got) {
      if (got.accessRole) cal.write = /^(owner|writer)$/i.test(got.accessRole);
      (Array.isArray(got.events) ? got.events : []).forEach(function (raw) { var e = null; try { e = read(raw, cal); } catch (x) { /* one that cannot be read does not hide the rest */ } if (e) found[e.id] = e; });
    };
    try { await pages('list_events', input, take, fresh); }
    catch (err) { if (!err || err.code !== 'response_too_large') throw err; found = {}; input.pageSize = 40; await pages('list_events', input, take, fresh); }
    if (began !== era) return; // something was changed meanwhile, and is read again after that
    var was = held[cal.id] || {}, now = {};
    // What was there before is replaced for these days, and kept for all others.
    Object.keys(was).forEach(function (k) { var e = was[k]; if (e.live && (e.to < from || e.from > to)) now[k] = e; });
    held[cal.id] = Object.assign(now, found); seen[key] = Date.now();
  }
  /** Read these days from every calendar that is on. */
  K.read = async function (from, to, fresh) {
    if (K.state !== 'live') return;
    K.busy++; tell();
    var waiting = K.calendars.filter(function (c) { return K.isOn(c.id) && !c.look; }), failed = null, worked = 0;
    var lane = async function () {
      for (var c; (c = waiting.shift());) try { await load(c, from, to, fresh); worked++; } catch (err) { failed = failed || err; }
    };
    await Promise.all([lane(), lane(), lane(), lane()]);
    // What the morning knew has no ids, so it makes way for the real thing.
    Object.keys(held).forEach(function (id) { if (worked && !K.calendars.some(function (c) { return c.id === id; })) delete held[id]; });
    K.busy--;
    K.trouble = failed ? words(failed) : null;
    if (worked) K.readAt = Date.now();
    if (failed && !worked) { K.state = 'off'; going = null; }
    tell();
  };
  /** Ask Claude for the calendar. The first time, Claude asks the person whether this page may. */
  K.connect = function () {
    if (!K.google) return Promise.reject({ code: 'not_google' });
    if (going) return going;
    K.state = 'asking'; K.trouble = null; tell();
    going = (async function () {
      mcp = window.claude && window.claude.use ? await window.claude.use('mcp') : null;
      if (!mcp) throw { code: 'not_granted' };
      try {
        var has = (await mcp.listTools()).servers.filter(function (s) { return s.kind !== 'artifact' && (s.tools || []).some(function (t) { return t.name === 'list_events'; }); })[0];
        if (has) server = has.server;
      } catch (err) { if (err && err.code === 'held_export') throw err; }
      await calendars();
      K.state = 'live'; tell();
      if (!C.get('page').live) C.change('page', function (d) { d.live = true; return d; }).catch(function () {});
    })();
    going.catch(function (err) { K.state = 'off'; K.trouble = words(err); going = null; tell(); });
    return going;
  };

  // ── changing ────────────────────────────────────────────────────────────────
  /** One change, sent once. Resolves to { ok, unsure, say, link, id }. */
  async function change(tool, input) {
    try {
      await K.connect();
      var got = (await mcp.callTool(server, tool, input)).payload || {};
      seen = {}; era++;
      return { ok: true, id: text(got.id) || text(got.event && got.event.id) || text(input.eventId) };
    } catch (err) {
      seen = {}; era++;
      if (K.state === 'live' && unsure(err)) return { unsure: true, say: 'Google Calendar did not confirm this, so it is not certain that it was saved. Look at the calendar before you try again.' };
      return words(err);
    }
  }
  function span(d) {
    return d.allDay ? { startTime: d.from + 'T00:00:00', endTime: addDays(d.to, 1) + 'T00:00:00', allDay: true, timeZone: TZ }
      : { startTime: d.from + 'T' + d.t0 + ':00', endTime: d.to + 'T' + d.t1 + ':00', timeZone: TZ };
  }
  var RULE = { day: 'RRULE:FREQ=DAILY', week: 'RRULE:FREQ=WEEKLY', two: 'RRULE:FREQ=WEEKLY;INTERVAL=2', month: 'RRULE:FREQ=MONTHLY', year: 'RRULE:FREQ=YEARLY' };
  K.add = function (d) {
    var input = Object.assign({ summary: d.title }, span(d));
    if (d.cal && d.cal !== 'primary') input.calendarId = d.cal;
    if (d.place) input.location = d.place;
    if (d.notes) input.description = d.notes;
    if (RULE[d.repeat]) input.recurrenceData = [RULE[d.repeat]];
    return change('create_event', input);
  };
  /** Sends only what is different, so nothing else about the event is touched. */
  K.edit = function (e, d) {
    var input = { eventId: e.id, calendarId: e.cal }, size = 2;
    if (d.title !== e.title) input.summary = d.title;
    if (d.place !== e.place) input.location = d.place;
    if (d.notes !== e.notes) input.description = d.notes;
    if (d.allDay !== e.allDay || d.from !== e.from || d.to !== e.until.date || (!d.allDay && (d.t0 !== e.t0 || d.t1 !== e.until.time))) {
      Object.assign(input, span(d));
      if (!d.allDay && e.allDay) input.allDay = false;
    }
    return Object.keys(input).length === size ? Promise.resolve({ ok: true, same: true, id: e.id }) : change('update_event', input);
  };
  K.remove = function (e) { return change('delete_event', { eventId: e.id, calendarId: e.cal }); };
  K.answer = function (e, says) { return change('respond_to_event', { eventId: e.id, calendarId: e.cal, responseStatus: says }); };
  K.find = function (id) { for (var c in held) if (held[c][id]) return held[c][id]; return null; };

  // Once it was allowed, it is live from the start. Before that nobody is asked anything.
  K.wasLive = function () { return !!C.get('page').live; };
})();
