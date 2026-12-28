/** Loaded before the real scripts: fixes the clock and answers Google's addresses with the made-up day. */
import fs from 'node:fs';
import { NOW, calendars, laterCalendars, mail as firstDay } from './day.mjs';

const RealDate = Date;
const mail = [...firstDay, ...(process.env.LATER_MAIL_FILE ? JSON.parse(fs.readFileSync(process.env.LATER_MAIL_FILE, 'utf8')) : [])];
const start = process.env.REHEARSAL_NOW || NOW;
const shift = RealDate.parse(start) - RealDate.now();
globalThis.Date = class extends RealDate {
  constructor(...a) { super(...(a.length ? a : [RealDate.now() + shift])); }
  static now() { return RealDate.now() + shift; }
};

const b64 = s => Buffer.from(s).toString('base64url');
const api = m => ({
  id: m.id, threadId: m.threadId, labelIds: m.labels, snippet: m.body.slice(0, 150), internalDate: String(m.at),
  payload: {
    headers: Object.entries({ 'Message-ID': `<${m.id}@mail.example>`, From: m.from, To: m.to, Subject: m.subject, Date: new RealDate(m.at).toUTCString(),
      ...(m.replyTo ? { 'In-Reply-To': `<${m.replyTo}@mail.example>`, References: `<${m.threadId}-1@mail.example>` } : {}) }).map(([name, value]) => ({ name, value })),
    parts: [{ mimeType: 'text/plain', body: { data: b64(m.body) } }, ...(m.html ? [{ mimeType: 'text/html', body: { data: b64(m.html) } }] : []), ...(m.attached || []).map((filename, i) => ({ mimeType: 'application/pdf', filename, body: { attachmentId: `${m.id}-${i}` } }))]
  }
});
const json = data => new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });

globalThis.fetch = async (input, options = {}) => {
  const url = new URL(input);
  const box = String(options.headers?.authorization || '').replace('Bearer ', '');
  if (url.hostname === 'oauth2.googleapis.com') return json({ access_token: options.body.get('refresh_token') });
  const mine = mail.filter(m => m.box === box && m.at <= Date.now());
  const id = url.pathname.split('/').at(-1);
  if (url.pathname.endsWith('/messages')) return json({ messages: (url.searchParams.get('q').startsWith('rfc822') ? [] : mine).map(m => ({ id: m.id, threadId: m.threadId })) });
  if (url.pathname.includes('/threads/')) return json({ messages: mine.filter(m => m.threadId === id).map(api) });
  if (url.pathname.endsWith('/calendarList')) return json({ items: [{ id: box, summary: box }] });
  if (url.pathname.endsWith('/events')) {
    const from = RealDate.parse(url.searchParams.get('timeMin')), to = RealDate.parse(url.searchParams.get('timeMax'));
    return json({ items: ((start === NOW ? calendars : laterCalendars)[box] || []).filter(e => RealDate.parse(e.end.dateTime || e.end.date) > from && RealDate.parse(e.start.dateTime || e.start.date) < to) });
  }
  throw new Error(`The rehearsal has no stand-in for ${url.hostname}${url.pathname}`);
};
