import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { getAccessToken } from './google-auth.mjs';

const CALENDAR = 'https://www.googleapis.com/calendar/v3';

export async function listTomorrowEventsForAccount({ account, clientId, clientSecret, timeMinISO, timeMaxISO }) {
  const refreshToken = process.env[account.refreshTokenEnv];
  const accessToken = await getAccessToken({ clientId, clientSecret, refreshToken });
  const calendars = await listCalendars({ accessToken });
  const events = [];

  for (const calendar of calendars) {
    const calendarEvents = await listEvents({
      accessToken,
      calendarId: calendar.id,
      timeMinISO,
      timeMaxISO
    });

    for (const event of calendarEvents) {
      events.push({
        account: account.email,
        calendarName: calendar.summary || calendar.id,
        calendarId: calendar.id,
        color: calendar.backgroundColor || '',
        title: event.summary || '(no title)',
        start: event.start?.dateTime || event.start?.date || null,
        end: event.end?.dateTime || event.end?.date || null,
        allDay: Boolean(event.start?.date),
        location: event.location || '',
        htmlLink: event.htmlLink || '',
        attendees: (event.attendees || []).map(a => a.email).filter(Boolean)
      });
    }
  }

  events.sort((a, b) => String(a.start || '').localeCompare(String(b.start || '')));
  return { calendars, events };
}

export async function listCalendars({ accessToken }) {
  const res = await fetch(`${CALENDAR}/users/me/calendarList`, {
    headers: { authorization: `Bearer ${accessToken}` }
  });

  if (!res.ok) throw new Error(`Calendar list failed: ${res.status} ${await res.text()}`);
  return (await res.json()).items || [];
}

export async function listEvents({ accessToken, calendarId, timeMinISO, timeMaxISO }) {
  const url = new URL(`${CALENDAR}/calendars/${encodeURIComponent(calendarId)}/events`);
  url.searchParams.set('timeMin', timeMinISO);
  url.searchParams.set('timeMax', timeMaxISO);
  url.searchParams.set('singleEvents', 'true');
  url.searchParams.set('orderBy', 'startTime');
  url.searchParams.set('timeZone', '{{TIME_ZONE}}');

  const res = await fetch(url, { headers: { authorization: `Bearer ${accessToken}` } });
  if (!res.ok) throw new Error(`Calendar events failed: ${res.status} ${await res.text()}`);
  return (await res.json()).items || [];
}

/**
 * What {{NAME}} told the organiser. He is often invited at two addresses and answers
 * at one, so a yes anywhere is a yes, and only a no with no yes is a no.
 */
export function benResponseTo(ev, benEmails) {
  const mine = (ev.attendees || []).filter(a => benEmails.includes(String(a.email).toLowerCase())).map(a => a.responseStatus);
  return ['accepted', 'tentative', 'declined', 'needsAction'].find(r => mine.includes(r)) || '';
}

/**
 * The next 30 days on every calendar these accounts can see, in the little detail
 * proof.mjs needs. `read` names the calendars that answered, so one that failed is
 * never mistaken for one the event has left.
 */
export async function readUpcoming({ accounts, clientId, clientSecret, benEmails, now = new Date() }) {
  const events = [], read = new Set();
  for (const account of accounts) {
    try {
      const accessToken = await getAccessToken({ clientId, clientSecret, refreshToken: process.env[account.refreshTokenEnv] });
      for (const cal of await listCalendars({ accessToken })) {
        if (read.has(cal.id)) continue;
        try {
          const found = await listEvents({ accessToken, calendarId: cal.id, timeMinISO: now.toISOString(), timeMaxISO: new Date(now.getTime() + 30 * 86400000).toISOString() });
          read.add(cal.id);
          events.push(...found.map(ev => ({
            title: ev.summary || '(no title)', start: ev.start?.dateTime || ev.start?.date || '', end: ev.end?.dateTime || ev.end?.date || '',
            location: ev.location || '', calendarId: cal.id, benResponse: benResponseTo(ev, benEmails)
          })));
        } catch (err) {
          console.warn(`Calendar "${cal.summary || cal.id}" not read: ${err.message.slice(0, 120)}`);
        }
      }
    } catch (err) {
      console.warn(`Calendars of ${account.email} not read: ${err.message.slice(0, 120)}`);
    }
  }
  return { events, calendars: [...read] };
}

/**
 * Calendars the agent read through the Calendar connector, saved exactly as it
 * returned them: { summary, events: [...] }, one or more .json files in a folder.
 * The connector gives events in the same shape as the API above. `more` holds calendars that
 * came another way (mailboxes.mjs). With `readOnly` they can only be looked at on the page.
 */
export function loadConnectorEvents(path = process.env.CONNECTOR_EVENTS_FILE || '/tmp/connector-calendar', more = []) {
  const files = !existsSync(path) ? [] : statSync(path).isDirectory() ? readdirSync(path).filter(n => n.endsWith('.json')).sort().map(n => join(path, n)) : [path];
  return [...files, ...more].flatMap(file => {
    try {
      const raw = typeof file === 'string' ? JSON.parse(readFileSync(file, 'utf8')) : file;
      const id = raw.calendarId || raw.summary || 'personal';
      const calendar = { id, summary: raw.summary || id, ...(raw.readOnly && { readOnly: true }) };
      return (raw.events || []).filter(e => e.status !== 'cancelled' && (e.start?.dateTime || e.start?.date)).map(event => ({ event, calendar }));
    } catch (err) {
      console.warn(`WARN calendar file ${file} could not be read: ${err.message}`);
      return [];
    }
  });
}
