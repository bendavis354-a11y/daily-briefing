/**
 * Looks for bugs before people meet them.
 *
 *   npm run scan             about a minute; today's number decides the invented mail
 *   npm run scan -- 1234     the same mail as another time, to repeat what it found
 *   npm run scan -- --keep <folder>     also leaves the pages there, to look at
 *
 * It plays whole mornings with invented mail: busy, empty, odd and broken ones, in several
 * places of the world. It then opens each page in a browser as a phone and a computer would,
 * reads it for nonsense, presses the buttons, and keeps an invented calendar on it. One line for each thing it finds, with
 * the way to repeat it. Without a browser it checks the rest and says so.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { days, inbox, oddDays, oddFiles, oddMail, oddTexts } from './invented.mjs';
import { freshStart, fromMicrosoft, workshop } from './practice.mjs';
import { maker } from './new-person.mjs';
import { tryCalendar } from './try-calendar.mjs';
import { tryTasks } from './try-tasks.mjs';

const args = process.argv.slice(2), keepAt = args.indexOf('--keep'), keep = keepAt >= 0 ? path.resolve(args.splice(keepAt, 2)[1]) : '';
const SELF = fileURLToPath(import.meta.url);
const seed = Number(args.find(a => /^\d+$/.test(a))) || Number(new Date().toISOString().slice(0, 10).replace(/-/g, ''));
const found = [];
const find = (where, what) => { const line = `FOUND  ${where}: ${String(what).replace(/\s+/g, ' ').slice(0, 400)}`; if (!found.includes(line)) { found.push(line); console.log(line); } };

/** Which morning this process plays. Without it, one process for each is started. */
const onlyAt = args.indexOf('--only'), only = onlyAt >= 0 ? Number(args.splice(onlyAt, 2)[1]) : -1;
const maria = { name: 'Maria', email: 'maria@gmail.com', timezone: 'America/Chicago' };
const BUCKETS = [{ id: 'people', name: 'Family & friends', about: 'People I know' }, { id: 'work', name: 'Work', about: 'Colleagues' }, { id: 'money', name: 'Money', about: 'Bills' }, { id: 'orders', name: 'Orders', about: 'Things I bought' }, { id: 'news', name: 'News and offers', about: 'Newsletters' }];
const searches = threads => { const out = []; for (let i = 0; i < Math.max(threads.length, 1); i += 50) out.push({ threads: threads.slice(i, i + 50).map(({ kind, ...t }) => t) }); return out; };
/** One on each side of the page, the second without the line it should have. */
const STORIES = [
  { id: 'fence', title: 'The fence: yes or no', synopsis: 'Joan can start next week. She needs a yes or no by Friday.', status: 'action_required', priority: 5, development: 'Joan can start next week.', background: 'You asked three firms.', action: 'Tell Joan yes or no', memory: 'Waiting.' },
  { id: 'seed', title: 'Clover </script><b>seed', status: 'awaiting_reply', priority: 2, development: 'You asked Tomas for clover', memory: 'Ordered.' }];
const calendar = (me, events) => ({ summary: me, events });

const MORNINGS = [
  { name: 'a busy day, 150 mails', who: maria, mail: () => inbox(maria.email, { seed }), events: () => days(maria.email), maker: { name: 'Ana’s son Robin', support: 'https://ko-fi.com/example', contact: 'robin@example.com' }, choices: { buckets: { list: BUCKETS }, page: { welcomed: '2026-01-05T08:00:00Z' } } },
  { name: 'an empty mailbox', who: { name: 'José', email: 'jose@school.example', timezone: 'Asia/Kolkata' }, mail: () => [], events: () => [], choices: {} },
  { name: 'odd mail, texts and files', texts: oddTexts, files: oddFiles, who: { ...maria, timezone: 'Pacific/Auckland', sources: ['mail', 'calendar', 'drive', 'texts'] }, mail: () => oddMail(maria.email), events: () => oddDays(), choices: { buckets: { list: [{ name: '</script><b>x' }, { name: 'x'.repeat(90), from: ['@example.com', 'nonsense', null] }, null, 'text'] }, moves: { map: { '0dd1': { to: 'gone', at: 'never' }, '0dd4': null } }, wishes: { always: '</script>', never: 7 }, page: null } },
  { name: 'odd mail among ordinary mail', who: { ...maria, timezone: 'America/Los_Angeles' }, mail: () => [...inbox(maria.email, { seed: seed + 1, perDay: 40 }), ...oddMail(maria.email)], events: () => [...days(maria.email), ...oddDays()], choices: null },
  { name: 'choices that make no sense', who: { ...maria, timezone: 'Europe/London' }, mail: () => inbox(maria.email, { seed: seed + 2, perDay: 30 }), events: () => days(maria.email), choices: { buckets: { list: 'none' }, moves: [], wishes: 'x' } },
  { name: 'no buckets at all', who: maria, mail: () => inbox(maria.email, { seed: seed + 3, perDay: 20 }), events: () => days(maria.email), choices: { buckets: { list: [] } } },
  { name: 'only texts and files', texts: oddTexts, files: oddFiles, who: { ...maria, sources: ['drive', 'texts'] }, mail: () => [], events: () => [], choices: {} },
  { name: 'several accounts, one silent', microsoft: true, who: { ...maria, sources: ['mail', 'calendar', 'outlook', 'outlookcal', 'onedrive'], accounts: [{ email: 'maria@outlook.com', kind: 'microsoft' }, { email: 'maria@farm.example', through: 'helper', reads: ['mail', 'calendar'] }] }, mail: () => [...inbox(maria.email, { seed: seed + 4, perDay: 15 }), ...oddMail(maria.email)], events: () => days(maria.email), choices: { buckets: { list: BUCKETS } } }
];
const chose = (m, id) => (m.who.sources || ['mail', 'calendar']).includes(id);

/** The stories, each about one of the invented conversations if there is one: the first unanswered, the second answered. */
function about(shop, mail) {
  const links = JSON.parse(shop.read('thread-links.json')), nameOf = t => t && links.find(l => l.threadIds.includes(t.id))?.names[0];
  const talks = mail.filter(t => ['people', 'work'].includes(t.kind)), keys = [talks.find(t => t.messages.length === 1), talks.find(t => t.messages.length === 2)].map(nameOf);
  return STORIES.map((s, i) => ({ ...s, conversationKeys: keys[i] ? [keys[i]] : [] }));
}

/** One morning from the first script to the page, then the next run on top of it. */
function play(m) {
  const shop = workshop(m.who, { maker: m.maker }), pages = [], told = new Set();
  const step = (name, fn) => { try { return fn(); } catch (err) { find(m.name, `${name} stopped: ${String(err.stderr || err.message).split('\n').filter(l => /Error|at .*\.mjs|NOTED|not |must/i.test(l)).slice(0, 4).join(' | ')}`); throw Object.assign(new Error('stopped'), { told: true }); } };
  try {
    const mail = m.mail(), events = m.events(), outlook = m.microsoft ? fromMicrosoft() : [];
    for (const update of [false, true]) {
      if (update) freshStart(shop);
      if (m.texts) shop.sendTexts(m.texts());
      shop.received([...searches(mail), calendar(m.who.email, events), ...(m.files ? [{ asked: "modifiedTime > 'x'", files: m.files() }, { asked: "followUp = 'actionitems'", files: m.files().slice(0, 3) }, { asked: 'nothing' }] : []), ...outlook], m.choices);
      step('saving what was read', () => shop.node('save-connector-results', '--fresh'));
      const log = step('gathering', () => shop.node('run-full-briefing', ...(update ? ['--update'] : [])));
      const bad = log.match(/^.*(?:\bNaN\b|undefined|\[object Object\]|Invalid Date).*$/m);
      if (bad) find(m.name, `the gathering says: ${bad[0]}`);
      const sort = shop.read('sort.md'), toSort = [...sort.matchAll(/^(s\w+) \| /gm)].map(x => x[1]);
      if (update && toSort.length) find(m.name, `${toSort.length} messages had to be sorted a second time`);
      const toTell = [...sort.matchAll(/^## (s\w+) /gm)].map(x => x[1]);
      const twice = toTell.filter(k => told.has(k)); toTell.forEach(k => told.add(k));
      if (twice.length) find(m.name, `${twice.length} conversations needed their line a second time`);
      if (toSort.length || toTell.length) {
        // Sorted as the mail was invented where the buckets are the usual ones, else into the first.
        const ids = [...sort.matchAll(/^- ([\w-]+): /gm)].map(x => x[1]), kindOf = new Map(mail.map(t => [t.messages[0]?.subject, t.kind])), answer = {};
        for (const l of sort.split('\n')) { const x = l.match(/^(s\w+) \| .*? \| (.*?) \| /), kind = x && kindOf.get(x[2]); if (x) (answer[ids.includes(kind) ? kind : ids[0]] ||= []).push(x[1]); }
        answer.lines = Object.fromEntries(toTell.map((k, i) => [k, `Line for <b>${'conversation '.repeat(i % 9 + 1)}</b>`]));
        fs.writeFileSync(path.join(shop.tmp, 'sorted.json'), JSON.stringify(answer));
        const took = step('sorting', () => shop.node('sort-mail', path.join(shop.tmp, 'sorted.json')));
        if (/^PROBLEM|\bcorrect\b/m.test(took)) find(m.name, `the sorting refused: ${took}`);
      }
      fs.writeFileSync(path.join(shop.tmp, 'brief.json'), JSON.stringify(update ? {} : { bottomLine: 'A practice day.', keyPoints: [], items: about(shop, mail), otherDevelopments: [] }));
      step('taking in the brief', () => shop.node('merge-narrative', path.join(shop.tmp, 'brief.json')));
      step('building the page', () => shop.run('npm', ['run', '--silent', 'build']));
      pages.push(shop.page());
      const facts = JSON.parse(fs.readFileSync(path.join(shop.work, 'briefing.json'), 'utf8')).sections.mail;
      const known = new Set([...facts.buckets.map(b => b.id), 'rest']);
      const want = new Set(mail.filter(t => t.messages.some(x => !String(x.sender).includes(m.who.email)) && !t.messages.some(x => x.labelIds?.includes('SPAM'))).map(t => t.id));
      const have = new Set(facts.rows.map(r => r.t));
      for (const r of facts.rows) if (!known.has(r.b)) find(m.name, `a message is in a bucket that does not exist: ${r.b}`);
      const lost = [...want].filter(id => !have.has(id));
      if (lost.length) find(m.name, `${lost.length} of ${want.size} conversations are in no bucket, the first is ${lost[0]}`);
      step('writing the memory', () => shop.node('run-state-update'));
      if (!chose(m, 'mail') || Object.keys(JSON.parse(shop.read('next-state.json')).conversations).length) step('saving the memory', () => shop.node('save-memory'));
      else break; // with no mail at all there is nothing to remember
    }
  } catch (err) { if (!err.told) find(m.name, err.stack); } finally { shop.close(); }
  return pages;
}

/** A stand-in for the page's private store. */
const STORE = docs => {
  // The real page asks `use` for each by its name. window.CALENDAR is the invented one, if there is one.
  const heard = {}, snap = p => ({ exists: docs[p] != null, data: () => Object.freeze(JSON.parse(JSON.stringify(docs[p]))), metadata: { fromCache: false } });
  window.STORE = docs;
  window.claude = { use: async name => (name === 'mcp' ? window.CALENDAR || null : { doc: p => ({
    get: async () => snap(p), set: async d => { docs[p] = JSON.parse(JSON.stringify(d)); (heard[p] || []).forEach(f => f(snap(p))); },
    onSnapshot: f => { (heard[p] ||= []).push(f); setTimeout(() => f(snap(p)), 5); return () => {}; }
  }) }) };
};

async function look(browser, m, html, n) {
  const name = m.name;
  const file = path.join(keep || fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'briefing-scan-')), `${name.replace(/\W+/g, '-')}-${n}.html`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);
  try {
    for (const [device, width] of [['phone', 375], ['computer', 1200]]) {
      const where = `${name}, on a ${device}`, ctx = await browser.newContext({ viewport: { width, height: 800 } }), page = await ctx.newPage();
      page.setDefaultTimeout(2500);
      page.on('pageerror', e => find(where, `the page stopped: ${e.stack}`));
      page.on('console', c => { if (c.type() === 'error') find(where, `the browser complains: ${c.text()}`); });
      await page.addInitScript(STORE, {});
      const check = async part => {
        const r = await page.evaluate(() => {
          const top = [...document.querySelectorAll('dialog[open]')].at(-1) || document.body, wide = document.documentElement.scrollWidth - innerWidth;
          const out = [...document.querySelectorAll('body *')].find(x => { const b = x.getBoundingClientRect(); return b.width && b.right > innerWidth + 1 && !x.closest('.week, .cal-week, .filters, .places'); });
          return { text: top.innerText, wide: Math.max(wide, top.scrollWidth - top.clientWidth), out: out && `${out.tagName} ${out.className} “${out.textContent.trim().slice(0, 30)}”`, hacked: window.HACKED };
        });
        const nonsense = r.text.match(/.{0,40}(?:\bundefined\b|\bNaN\b|\[object |Invalid Date|\{\{).{0,40}/);
        if (nonsense && !/\{\{NAME\}\} \$\{x\}/.test(nonsense[0])) find(where, `${part} shows “${nonsense[0]}”`);
        if (r.wide > 1) find(where, `${part} scrolls sideways by ${r.wide} (${r.out})`);
        if (r.hacked) find(where, 'code from a mail was run');
      };
      const press = async (what, fn) => { try { await fn(); await page.waitForTimeout(40); } catch (err) { find(where, `${what} does not work: ${err.message.split('\n')[0]}`); } };
      const open = s => page.locator(s).first(), go = place => page.click(`.places [data-place="${place}"]`);
      await page.goto(`file://${file}`);
      await page.waitForTimeout(150);
      if (await page.locator('#start-page').evaluate(d => d.open)) {
        for (const part of await page.locator('[data-step-tab]').allInnerTexts()) { await check(`the introduction, ${part}`); await press('the introduction', () => page.click('#start-next')); }
        if (!await page.evaluate(() => window.STORE['choices/page']?.welcomed)) find(where, 'the introduction would come again');
      }
      await check('the briefing');
      await press('who makes it, and the button for support', async () => {
        // Unless a morning has its own maker, it is whoever setup/project.json names.
        const own = maker(), by = m.maker || { name: own.MAKER, support: own.SUPPORT }, said = await page.locator('.made-by').allInnerTexts(), link = page.locator('#donate');
        if (!by.name && !by.support) { if (said.length) throw new Error('it names someone where nobody is named'); return; }
        if (!said[0].includes(by.name)) throw new Error('the name is missing');
        if (by.support ? await link.getAttribute('href') !== by.support || !await link.isVisible() : await link.count()) throw new Error('the button is missing');
      });
      await press('opening and closing the stories', async () => {
        const bodies = page.locator('.story .inside:visible'), all = page.locator('#open-all');
        if (await page.locator('.story').count() !== 2) throw new Error('the stories are not there');
        if (await bodies.count()) throw new Error('they are not closed at first');
        if (!(await page.locator('.synopsis').allInnerTexts()).every(t => t.length > 20)) throw new Error('a closed story does not say what it is about');
        await page.locator('.story .line').first().click(); if (await bodies.count() !== 1) throw new Error('it does not open');
        await check('an open story');
        await all.click(); if (await bodies.count() !== 2) throw new Error('not all open');
        if (!await page.evaluate(() => JSON.parse(localStorage.getItem('briefing.stories.all.v1')).on)) throw new Error('all open is not remembered');
        await all.click(); if (await bodies.count()) throw new Error('not all close');
      });
      if (chose(m, 'mail')) await press('one bucket at a time', async () => {
        const seen = () => page.evaluate(() => {
          const shown = x => x.getClientRects().length > 0, of = s => [...document.querySelectorAll(s)];
          return { chosen: document.querySelector('#filters [aria-pressed="true"]')?.dataset.bucket, says: document.querySelector('#filter-says').textContent,
            wrong: of('#view-briefing [data-in]').filter(x => shown(x) && !x.buckets.includes(document.querySelector('#filters [aria-pressed="true"]').dataset.bucket)).length,
            parts: of('#view-briefing [data-in]').filter(shown).length, bare: of('#view-briefing [data-holds]').filter(g => shown(g) && ![...g.querySelectorAll(g.dataset.holds)].some(x => !x.classList.contains('off'))).map(g => g.innerText.slice(0, 60)) };
        });
        if (await page.locator('#filter-box').isHidden()) { if (await page.locator('#filters button').count() > 2) throw new Error('the buttons are not there'); return; }
        const before = await seen(), ids = await page.locator('#filters button').evaluateAll(l => l.map(b => b.dataset.bucket));
        if (before.chosen !== '') throw new Error('it does not start with all of it');
        for (const [i, id] of ids.entries()) {
          await page.locator('#filters button').nth(i).click();
          const now = await seen();
          if (now.chosen !== id) throw new Error('the button does not stay pressed');
          if (id && now.wrong) throw new Error(`${now.wrong} parts of another bucket stay`);
          if (id && now.bare.length) throw new Error(`a heading stands alone: ${now.bare[0]}`);
          if (id && !now.says) throw new Error('it does not say what is shown');
          if (i < 4) await check(`the bucket ${i}`);
        }
        const places = await page.evaluate(() => [...document.querySelectorAll('.story')].map(s => s.buckets));
        if (places.some(p => !p.length) && m.mail().some(t => t.kind === 'work')) throw new Error('a story is in no bucket');
        // Under Tasks a bucket is chosen by itself.
        await go('tasks'); if (device === 'phone') await page.click('#task-more');
        await page.evaluate(() => { window.OPEN = [...document.querySelectorAll('#task-list .row')].filter(r => r.getClientRects().length); });
        for (const id of ids.filter(Boolean)) {
          await page.selectOption('#task-bucket', id);
          const [seen, fit] = await page.evaluate(id => [[...document.querySelectorAll('#task-list .row')].filter(r => r.getClientRects().length).length, window.OPEN.filter(r => r.buckets.includes(id)).length], id);
          if (seen !== fit) throw new Error(`Tasks shows ${seen} of ${fit}`);
        }
        await page.selectOption('#task-bucket', ''); await go('briefing');
        await page.locator('#filters button').first().click();
        const after = await seen();
        if (after.parts !== before.parts || after.says) throw new Error(`not everything comes back: ${after.parts} of ${before.parts}`);
      });
      await press('a story follows its mail to another bucket', async () => {
        const story = page.locator('.story[data-in^="s"]').first(); if (!await story.count()) return;
        const k = (await story.getAttribute('data-in')).split(' ')[0], was = await story.evaluate(s => s.buckets[0]);
        const to = await page.locator('#filters button').evaluateAll((l, was) => l.map(b => b.dataset.bucket).find(id => id && id !== was), was); if (!to) return;
        const t = JSON.parse(html.match(/id="briefing-data">([\s\S]*?)<\/script>/)[1]).rows.find(r => r[0] === k)?.[1]; if (!t) return;
        await page.evaluate(([t, to]) => window.briefing.choices.change('moves', d => ({ map: { ...d.map, [t]: { to, at: new Date().toISOString() } } })), [t, to]);
        if (!await story.evaluate((s, to) => s.buckets.includes(to) && s.querySelector('.in-bucket').textContent, to)) throw new Error('it stays where it was');
        await page.evaluate(t => window.briefing.choices.change('moves', d => { delete d.map[t]; return d; }), t);
      });
      for (const place of ['mail', 'calendar']) if (await page.locator(`.places [data-place="${place}"]`).isVisible() !== chose(m, place)) find(where, `the ${place} page ${chose(m, place) ? 'is missing' : 'shows, though it is not read'}`);
      if (chose(m, 'mail')) {
      await press('the mail page', () => go('mail'));
      await press('the whole week', () => page.selectOption('#mail-since', 'week'));
      await check('the mail page');
      const rows = await page.locator('.mail-row').count();
      if (rows) {
        await press('moving a message', async () => {
          await open('#mail-list .mail-line').click(); // on a phone the buckets show once it is open
          const pick = open('.mail-row select'), other = await pick.evaluate(s => [...s.options].find(o => !o.selected && o.value !== 'rest')?.value);
          if (!other) return;
          await pick.selectOption(other);
          await page.waitForFunction(b => Object.values(window.STORE['choices/moves']?.map || {}).some(m => m.to === b), other);
          await check('the mail page after a move');
          const always = page.locator('.mail-offer button', { hasText: 'Always' });
          if (await always.count()) { await always.click(); await page.waitForFunction(b => window.STORE['choices/buckets']?.list.find(x => x.id === b)?.from.length, other); }
        });
        await press('reading a message', async () => {
          const row = open('.mail-row'), line = row.locator('.mail-line');
          if ((await line.innerText()).length < 4) throw new Error('the closed message says nothing');
          if (await row.locator('.mail-open').isVisible()) await line.click();
          await line.click(); if (!await row.locator('.mail-open').isVisible()) throw new Error('it does not open');
          await check('an open message'); await line.click(); if (await row.locator('.mail-open').isVisible()) throw new Error('it does not close');
        });
        await press('searching', async () => { await page.fill('#mail-find', 'zzzz'); if (await page.locator('.mail-row').count()) throw new Error('it finds what is not there'); await page.fill('#mail-find', ''); });
      }
      await press('the settings from the mail page', () => page.click('#mail-page .open-start'));
      await press('adding a bucket', async () => {
        await page.click('#bucket-new');
        await page.keyboard.type('Garden');
        await page.keyboard.press('Tab');
        await page.waitForFunction(() => window.STORE['choices/buckets']?.list.at(-1)?.name === 'Garden');
      });
      await check('the settings');
      await press('going back twice', async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(80); if (await page.locator('#mail-page').isHidden()) throw new Error('the mail page did not come back'); await page.goBack(); await page.waitForTimeout(80); if (await page.locator('#view-briefing').isHidden()) throw new Error('the briefing did not come back'); });
      }
      if (chose(m, 'calendar'))
      await press('the calendar as the morning knew it', async () => {
        await go('calendar'); await check('the calendar page');
        for (const look of ['week', 'list']) { await page.click(`[data-look="${look}"]`); await check(`the calendar, ${look}`); }
        await page.click('#cal-state .kit-btn'); await page.waitForFunction(() => /cannot be reached from this page yet/.test(document.getElementById('cal-state').innerText)); await check('the calendar without a connection');
      });
      await press('the task page', async () => { await go('tasks'); await check('the task page'); });
      await press('the search', async () => { await go('search'); await page.fill('#find-all', 'fence'); await check('the search'); if (!await page.locator('.hit').count()) throw new Error('it does not find the fence'); });
      await press('feedback', async () => {
        await page.click('.bar .open-talk'); await page.fill('#talk-text', 'It is all green & "strange"');
        const href = await page.getAttribute('#talk-public', 'href');
        if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/new\?title=Problem%3A%20It%20is/.test(href)) throw new Error(`the link is ${href}`);
        await check('the feedback page'); await page.keyboard.press('Escape');
      });
      if (await page.locator('dialog[open]').count()) find(where, 'a page stays open that should have closed');
      await ctx.close();
    }
    // The first page of each morning is enough: the calendar is the same on the second.
    if (n === 1 && chose(m, 'calendar')) for (const [device, width] of [['phone', 375], ['computer', 1200]]) await tryCalendar({ browser, url: `file://${file}`, where: `${name}, the calendar on a ${device}`, find, store: STORE, me: m.who.email, events: m.events(), zone: m.who.timezone, width });
    if (n === 1 && /ordinary/.test(name)) await tryTasks({ browser, url: `file://${file}`, where: `${name}, a computer and a phone`, find });
    // Without the store, and in a browser that keeps nothing, it must still be readable.
    const bare = await (await browser.newContext({ viewport: { width: 375, height: 800 } })).newPage();
    bare.on('pageerror', e => find(`${name}, without a store`, `the page stopped: ${e.stack}`));
    await bare.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('none here'); } }); });
    await bare.goto(`file://${file}`);
    await bare.waitForTimeout(80);
    await bare.context().close();
  } finally { if (!keep) fs.rmSync(path.dirname(file), { recursive: true, force: true }); }
}

if (only >= 0) {
  let browser = null;
  try { browser = await createRequire(import.meta.url)('playwright').chromium.launch(); } catch { console.log('NOTE   No browser here, so the pages are built but not opened.'); }
  const m = MORNINGS[only], pages = play(m);
  for (const [i, html] of pages.entries()) if (browser && found.length < 20) try { await look(browser, m, html, i + 1); } catch (err) { find(m.name, `the look at the page stopped: ${err.stack}`); }
  await browser?.close();
  if (!found.length) console.log(`OK     ${m.name}${pages.length > 1 ? ', and the run after it' : ''}`);
  process.exit(found.length ? 1 : 0);
}

console.log(`Looking for bugs with invented mail number ${seed}.`);
const waiting = MORNINGS.map((_, i) => i), notes = new Set();
let bad = 0;
const lane = async () => {
  for (let i; (i = waiting.shift()) !== undefined;) await new Promise(done => {
    const p = spawn(process.execPath, [SELF, String(seed), '--only', String(i), ...(keep ? ['--keep', keep] : [])], { stdio: ['ignore', 'pipe', 'inherit'] });
    let said = '';
    p.stdout.on('data', d => { said += d; });
    p.on('close', code => {
      const lines = said.trim().split('\n').filter(l => (l.startsWith('NOTE') ? !notes.has(l) && notes.add(l) : l));
      const finds = lines.filter(l => l.startsWith('FOUND')).length;
      bad += finds || (code ? 1 : 0);
      console.log(lines.join('\n') || `FOUND  ${MORNINGS[i].name}: the scan itself stopped`);
      done();
    });
  });
};
await Promise.all(Array.from({ length: Math.min(4, Math.max(1, os.availableParallelism?.() || 2)) }, lane));
console.log(bad ? `\n${bad} found. Repeat with: npm run scan -- ${seed}` : '\nNothing found.');
process.exitCode = bad ? 1 : 0;
