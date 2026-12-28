/**
 * An invented Google Calendar, for trying the calendar page out: it answers as the connector
 * does and keeps everything in the page itself. The scan and the demo put it in place of the
 * real one. It runs in a browser, so it uses nothing from outside (practiceCalendar.toString()).
 *
 * @param calendars [{ id, summary, role, events: [as the connector gives them] }], the main one first
 * @param fail      { tool: error code } to see what the page makes of a refusal
 */
export function practiceCalendar({ calendars, zone, fail = {}, slow = 0 }) {
  const log = [], refuse = (code, message = code) => { throw Object.assign({ code, message }); };
  const wall = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const local = ms => { const p = Object.fromEntries(wall.formatToParts(new Date(ms)).map(x => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00`; };
  const moment = text => { const want = Date.parse(`${text}Z`); let t = want; for (let i = 0; i < 3; i++) t += want - Date.parse(`${local(t)}Z`); return t; };
  const days = (date, n) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
  const whole = e => e.start?.date || e.start?.dateTime; // an odd entry is sent along as it is
  const begin = e => (!whole(e) ? 0 : e.start.date ? moment(`${e.start.date}T00:00:00`) : Date.parse(e.start.dateTime)), end = e => (!whole(e) ? 0 : e.end?.date ? moment(`${e.end.date}T00:00:00`) : Date.parse((e.end || e.start).dateTime));
  const of = id => calendars.find(c => c.id === (id || calendars[0].id)) || refuse('tool_error', 'Not Found');
  const mine = id => { const c = of(id); return /owner|writer/.test(c.role || 'owner') ? c : refuse('tool_error', 'forbidden'); };
  const time = (text, allDay) => (/Z$|[+-]\d\d:\d\d$/.test(text) || !/^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):\d\d:\d\d$/.test(text) ? refuse('tool_error', `Invalid time ${text}`) : allDay ? { date: text.slice(0, 10) } : { dateTime: new Date(moment(text)).toISOString(), timeZone: zone });
  let made = 0;
  const tools = {
    // Google may send an empty page first, and more behind it.
    list_calendars: i => (i.pageToken ? { calendars: calendars.map(({ id, summary }) => ({ id, summary, timeZone: zone })) } : { nextPageToken: 'next' }),
    list_events: i => {
      const c = of(i.calendarId), a = moment(i.startTime), z = moment(i.endTime), from = Number(i.pageToken || 0), size = i.pageSize || 100;
      const hits = c.events.filter(e => !whole(e) || begin(e) < z && (end(e) > a || begin(e) >= a)).sort((x, y) => begin(x) - begin(y));
      return { accessRole: c.role || 'owner', summary: c.summary, timeZone: zone, events: hits.slice(from, from + size), ...(hits.length > from + size ? { nextPageToken: String(from + size) } : {}) };
    },
    create_event: i => {
      const c = mine(i.calendarId), id = `made${++made}`, start = time(i.startTime, i.allDay), stop = time(i.endTime, i.allDay);
      const base = { status: 'confirmed', summary: i.summary, location: i.location, description: i.description, organizer: { email: c.id, self: true }, creator: { email: c.id, self: true }, eventType: 'DEFAULT', htmlLink: 'https://www.google.com/calendar/event?eid=practice' };
      const every = { DAILY: 1, WEEKLY: 7 }[/FREQ=(\w+)/.exec(i.recurrenceData?.[0] || '')?.[1]] * (/INTERVAL=2/.test(i.recurrenceData?.[0]) ? 2 : 1);
      if (!i.recurrenceData) c.events.push({ id, ...base, start, end: stop });
      else for (let n = 0; n < 26; n++) { // months and years are close enough here
        const step = n * (every || (/MONTHLY/.test(i.recurrenceData[0]) ? 30 : 365)), move = x => (x.date ? { date: days(x.date, step) } : { dateTime: new Date(moment(`${days(local(Date.parse(x.dateTime)).slice(0, 10), step)}${local(Date.parse(x.dateTime)).slice(10)}`)).toISOString() });
        const first = move(start); c.events.push({ id: `${id}_${(first.date || first.dateTime).slice(0, 10).replace(/-/g, '')}`, recurringEventId: id, ...base, start: first, end: move(stop) });
      }
      return { id, ...base, start, end: stop };
    },
    update_event: i => {
      const e = mine(i.calendarId).events.find(x => x.id === i.eventId) || refuse('tool_error', 'Not Found');
      if (i.startTime) { const allDay = i.allDay ?? !!e.start.date; e.start = time(i.startTime, allDay); e.end = time(i.endTime, allDay); }
      for (const [a, b] of [['summary', 'summary'], ['location', 'location'], ['description', 'description']]) if (i[a] !== undefined) e[b] = i[a];
      return e;
    },
    delete_event: i => { const c = mine(i.calendarId), n = c.events.findIndex(x => x.id === i.eventId); if (n < 0) refuse('tool_error', 'Not Found'); c.events.splice(n, 1); return {}; },
    respond_to_event: i => { const e = of(i.calendarId).events.find(x => x.id === i.eventId), me = e?.attendees?.find(a => a.self) || refuse('tool_error', 'Not Found'); me.responseStatus = i.responseStatus; return e; }
  };
  return {
    log, fail,
    listTools: async () => ({ servers: [{ server: 'Google Calendar', authStatus: 'connected', tools: Object.keys(tools).map(name => ({ name, description: '' })) }] }),
    callTool: async (server, tool, input = {}) => {
      await new Promise(go => setTimeout(go, slow));
      log.push([tool, JSON.parse(JSON.stringify(input))]);
      if (fail[tool]) refuse(fail[tool]);
      if (server !== 'Google Calendar' || !tools[tool]) refuse('not_in_manifest');
      return { content: [], payload: JSON.parse(JSON.stringify(tools[tool](input))) };
    }
  };
}
