/**
 * Uses the calendar page as a person would, with the invented calendar in place of Google's:
 * looks, adds, changes, moves, deletes, answers, and is refused. Part of `npm run scan`.
 */
import { practiceCalendar } from './practice-calendar.mjs';

const HOUR = 36e5;
const local = (ms, timeZone) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(ms)).map(x => [x.type, x.value])); return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` }; };

/** Three calendars: one's own with what usually is in one, one that can be written to, one only to look at. */
export function calendarsFor(me, events, zone, now = Date.now()) {
  const [h, m] = local(now, zone).time.split(':').map(Number), start = Math.floor(now / 6e4) * 6e4 - (h * 60 + m - 9 * 60) * 6e4; // nine this morning
  const on = (day, h, long = 1) => ({ start: { dateTime: new Date(start + (day * 24 + h - 9) * HOUR).toISOString() }, end: { dateTime: new Date(start + (day * 24 + h - 9 + long) * HOUR).toISOString() } });
  const all = (day, long = 1) => ({ start: { date: local(start + day * 24 * HOUR, zone).date }, end: { date: local(start + (day + long) * 24 * HOUR, zone).date } });
  const own = { status: 'confirmed', organizer: { email: me, self: true }, htmlLink: 'https://www.google.com/calendar/event?eid=x', eventType: 'DEFAULT' };
  const joan = { email: 'joan@northfield.example', displayName: 'Joan Reyes', responseStatus: 'accepted' };
  return [
    { id: me, summary: me, events: [
      ...events.filter(e => e.start).map((e, i) => ({ ...own, ...e, id: `known${i}` })),
      { id: 'plain', summary: 'Haircut', ...own, ...on(1, 9) },
      { id: 'guests', summary: 'Lunch with Joan', ...own, ...on(1, 12), attendees: [{ email: me, self: true, organizer: true, responseStatus: 'accepted' }, joan], description: 'Bring <b>the plan</b><script>window.HACKED = 1</script>' },
      { id: 'invited', summary: 'Garden club', ...own, ...on(2, 10), organizer: { email: joan.email, displayName: joan.displayName }, attendees: [{ email: me, self: true, responseStatus: 'needsAction' }, { ...joan, organizer: true }] },
      { id: 'long', summary: 'Week at the lake', ...own, ...all(3, 4) },
      { id: 'birthday', summary: 'Birthday of Lena', ...own, eventType: 'BIRTHDAY', ...all(2) },
      { id: 'late', summary: 'Night train', ...own, ...on(2, 22, 5) },
      ...[0, 1, 2].map(w => ({ id: `choir_${w}`, recurringEventId: 'choir', summary: 'Choir', ...own, ...on(1 + 7 * w, 19) })),
      { id: 'odd1' }, { id: 'odd2', summary: null, status: 'confirmed', start: {}, end: {} }, { id: 'odd3', status: 'cancelled', summary: 'Called off', ...on(1, 8) }] },
    { id: 'family@group.calendar.google.com', summary: 'Family', role: 'writer', events: [{ id: 'swim', summary: 'Swimming', status: 'confirmed', organizer: { self: true }, ...on(1, 16) }] },
    { id: 'en.usa#holiday@group.v.calendar.google.com', summary: 'Holidays', role: 'reader', events: [{ id: 'day', summary: 'A holiday', status: 'confirmed', organizer: { self: true }, ...all(1) }] }
  ];
}

export async function tryCalendar({ browser, url, where, find, store, me, events, zone, width }) {
  const ctx = await browser.newContext({ viewport: { width, height: 800 }, timezoneId: zone === 'Asia/Tokyo' ? 'Europe/London' : 'Asia/Tokyo' }), page = await ctx.newPage();
  page.setDefaultTimeout(2500);
  page.on('pageerror', e => find(where, `the page stopped: ${e.stack}`));
  page.on('console', c => { if (c.type() === 'error') find(where, `the browser complains: ${c.text()}`); });
  await page.addInitScript(`window.CALENDAR = (${practiceCalendar})(${JSON.stringify({ calendars: calendarsFor(me, events, zone), zone })});`);
  await page.addInitScript(store, { 'choices/page': { welcomed: '2026-01-05T08:00:00Z', asked: '2099-01-01T00:00:00Z' } });
  await page.goto(url); await page.waitForTimeout(120);

  let told = 0;
  const day = n => local(Date.now() + n * 24 * HOUR, zone).date;
  /** The changes that were asked for since the last time this was looked at. */
  const sent = async () => { const all = (await page.evaluate(() => window.CALENDAR.log)).filter(x => !x[0].startsWith('list_')), more = all.slice(told); told = all.length; return more; };
  const must = (yes, what) => { if (!yes) throw new Error(what); };
  const view = page.locator('#cal-view'), sheet = page.locator('#event-page');
  const said = async words => page.waitForFunction(w => document.body.innerText.includes(w), words).catch(async () => { throw new Error(`it does not say “${words}”`); });
  const open = async title => { await view.getByText(title, { exact: false }).first().click(); await sheet.waitFor(); };
  const press = async (what, fn) => {
    try { await fn(); } catch (err) { find(where, `${what} does not work: ${err.message.split('\n')[0]}`); }
    if (await sheet.evaluate(d => d.open)) await page.locator('#event-close').click({ force: true }).catch(() => {});
    if (await page.evaluate(() => window.HACKED)) find(where, `code from the calendar was run (${what})`);
    const r = await page.evaluate(() => ({ text: ([...document.querySelectorAll('dialog[open]')].at(-1) || document.body).innerText, wide: document.documentElement.scrollWidth - innerWidth }));
    const nonsense = r.text.match(/.{0,40}(?:\bundefined\b|\bNaN\b|\[object |Invalid Date).{0,40}/);
    if (nonsense) find(where, `after ${what} the page shows “${nonsense[0]}”`);
    if (r.wide > 1) find(where, `after ${what} the page scrolls sideways by ${r.wide}`);
  };

  await press('opening the calendar', async () => {
    await page.click('.places [data-place="calendar"]');
    must(!(await page.evaluate(() => window.CALENDAR.log.length)), 'it asks Google before anybody wanted that');
    await page.click('#cal-state .kit-btn'); await said('Live from your Google Calendar');
    must((await page.evaluate(() => window.STORE['choices/page'].live)) === true, 'it does not remember that it may');
  });
  await press('the week, the month and the list', async () => {
    for (const look of ['week', 'month', 'list']) { await page.click(`[data-look="${look}"]`); await page.waitForTimeout(40); must(await page.locator('#cal-view > *').count(), `the ${look} is empty`); }
    for (const title of ['Haircut', 'Garden club', 'Swimming', 'A holiday', 'Week at the lake', 'Night train']) must(await view.getByText(title).count(), `“${title}” is missing`);
    must(!await view.getByText('Called off').count(), 'it shows what was cancelled');
  });
  await press('adding an event', async () => {
    await page.click('#cal-new'); await page.fill('#event-title', 'Water the seedlings');
    await page.fill('#event-from', day(1)); await page.fill('#event-t0', '13:30'); await page.dispatchEvent('#event-t0', 'change'); await page.fill('#event-place', 'Greenhouse');
    await page.click('#event-save'); await said('Added to your Google Calendar');
    const [[tool, i] = [], more] = await sent();
    must(tool === 'create_event' && !more, `it sent ${tool}`);
    must(i.startTime === `${day(1)}T13:30:00` && i.endTime.slice(11, 13) === '14' && i.timeZone === zone && i.location === 'Greenhouse', `it sent ${JSON.stringify(i)}`);
    must(await view.getByText('Water the seedlings').count(), 'it is not shown');
  });
  await press('changing an event', async () => {
    await open('Haircut'); await page.fill('#event-title', 'Haircut and coffee'); await page.click('#event-save'); await said('Saved in your Google Calendar');
    const [[tool, i] = []] = await sent();
    must(tool === 'update_event' && JSON.stringify(Object.keys(i).sort()) === '["calendarId","eventId","summary"]', `it sent more than what changed: ${JSON.stringify(i)}`);
    await page.locator('#toast button, .toast button, [role="status"] button').filter({ hasText: 'Undo' }).first().click(); await said('It is as it was');
    const [[, back] = []] = await sent(); must(back?.summary === 'Haircut', 'Undo did not bring the title back');
  });
  await press('saving without a change', async () => { await open('Haircut'); await page.click('#event-save'); await page.waitForTimeout(80); must(!(await sent()).length, 'it sends something although nothing changed'); });
  await press('an event that ends before it begins', async () => { await open('Haircut'); await page.fill('#event-to', day(-3)); await page.click('#event-save'); await said('It ends before it begins'); must(!(await sent()).length, 'it was sent'); });
  await press('an event with guests', async () => { await open('Lunch with Joan'); await said('gets an email from Google'); must((await page.inputValue('#event-notes')).startsWith('Bring the plan'), 'the notes are not plain words'); });
  await press('one day of a series', async () => {
    await open('Choir'); await said('changes only this day'); await page.fill('#event-place', 'Church'); await page.click('#event-save'); await said('Saved in your Google Calendar');
    const [[, i] = []] = await sent(); must(i?.eventId === 'choir_0', `it changed ${i?.eventId}`);
  });
  await press('answering an invitation', async () => {
    await open('Garden club'); must(await page.locator('#event-save').isHidden(), 'it lets me change what somebody else set up');
    await sheet.getByRole('button', { name: 'Maybe' }).click(); await said('Answered: maybe');
    const [[tool, i] = []] = await sent(); must(tool === 'respond_to_event' && i.responseStatus === 'tentative' && i.eventId === 'invited', `it sent ${tool} ${JSON.stringify(i)}`);
  });
  await press('what can only be looked at', async () => { for (const title of ['A holiday', 'Birthday of Lena']) { await open(title); must(await page.locator('#event-save').isHidden() && await page.locator('#event-delete').isHidden(), `“${title}” can be changed`); await page.click('#event-close'); } });
  await press('deleting an event', async () => {
    await open('Swimming'); await page.click('#event-delete'); must(!(await sent()).length, 'it deletes at the first press'); await said('Delete “Swimming”?');
    await page.click('#event-delete'); await said('Deleted.');
    const [[tool, i] = []] = await sent(); must(tool === 'delete_event' && i.eventId === 'swim' && i.calendarId.startsWith('family@'), `it sent ${tool}`);
    must(!await view.getByText('Swimming').count(), 'it is still shown');
  });
  await press('hiding a calendar', async () => {
    const pick = page.locator('.cal-pick', { hasText: 'Holidays' }); await pick.click(); await page.waitForTimeout(80); must(!await view.getByText('A holiday').count(), 'it is still shown'); await pick.click(); await page.waitForTimeout(80); must(await view.getByText('A holiday').count(), 'it does not come back');
  });
  if (width > 900) await press('carrying an event to another day', async () => {
    await page.click('[data-look="month"]'); await page.click('#cal-now');
    const box = view.locator(`[data-day="${day(1)}"], [data-date="${day(1)}"]`).first(), from = view.getByText('Haircut').first();
    if (!await from.count()) return; // a day so full that the month shows only the first few
    const to = view.locator(`[data-day="${day(2)}"], [data-date="${day(2)}"]`).first();
    must(await box.count() && await to.count(), 'the days cannot be found'); await from.dragTo(to); await said('Moved to');
    const [[tool, i] = []] = await sent(); must(tool === 'update_event' && i.startTime === `${day(2)}T09:00:00` && i.endTime === `${day(2)}T10:00:00` && !i.summary, `it sent ${JSON.stringify(i)}`);
    await view.getByText('Lunch with Joan').first().dragTo(to); await sheet.waitFor(); await said('Press Save to move it'); must(!(await sent()).length, 'it moves an event with guests without asking');
  });
  await press('a refusal', async () => {
    await page.click('[data-look="list"]');
    for (const [code, words] of [['tool_error', 'did not accept that'], ['needs_reauth', 'connected again'], ['server_unavailable', 'did not confirm this'], ['something_new', 'does not answer just now']]) {
      await page.evaluate(c => { window.CALENDAR.fail.update_event = c; }, code);
      await open('Haircut'); await page.fill('#event-title', 'Changed'); await page.click('#event-save'); await said(words);
      must((await sent()).length === 1, `after ${code} it tried again by itself`); must(await page.inputValue('#event-title') === 'Changed', 'what was typed is lost');
      await page.click('#event-close');
    }
    await page.evaluate(() => { delete window.CALENDAR.fail.update_event; });
  });
  await press('the week at the top', async () => {
    await page.click('.places [data-place="briefing"]'); await page.waitForTimeout(100);
    must(await page.locator('#calendar-page').isHidden(), 'the calendar does not close');
    must((await page.locator(`.day-panel[data-day="${day(1)}"]`).textContent()).includes('Water the seedlings'), 'it does not show what was added');
  });
  await press('the connection failing', async () => {
    await page.evaluate(() => { window.CALENDAR.fail.list_events = 'needs_reauth'; window.CALENDAR.fail.list_calendars = 'needs_reauth'; });
    await page.click('.places [data-place="calendar"]'); await page.click('#cal-state button'); await said('has to be connected again');
    must(await page.locator('#cal-state a').count(), 'there is no link to connect it');
  });
  await ctx.close();
}
