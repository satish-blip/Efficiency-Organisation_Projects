/**
 * Visual and behavioural sweep in a real browser.  node scripts/qa.mjs [shots|flows]
 * QA_FILE=1 runs it on the single offline file. Needs Playwright, local or global.
 */
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';

const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(`${execSync('npm root -g').toString().trim()}/playwright`); }
const ROOT = new URL('..', import.meta.url).pathname, OUT = `${ROOT}qa-output/`;
mkdirSync(OUT, { recursive: true });
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', woff2: 'font/woff2' };
const server = createServer((q, s) => {
  const p = new URL(q.url, 'http://x').pathname.replace(/^\/$/, '/index.html'), f = `${ROOT}dist${p}`;
  if (p.includes('..') || !existsSync(f)) { s.writeHead(404).end(); return; }
  s.writeHead(200, { 'content-type': TYPES[p.split('.').pop()] ?? 'text/plain' }).end(readFileSync(f));
}).listen(0);
const BASE = process.env.QA_FILE ? `file://${ROOT}download/level-pitch-standalone.html` : `http://localhost:${server.address().port}/`;
const SIZES = { desk: { width: 1440, height: 900 }, phone: { width: 390, height: 844 }, small: { width: 360, height: 740 }, tablet: { width: 820, height: 1180 } };
const SK = 'compare/odi/bat/sachin-tendulkar-1973/virat-kohli-1988', MB = 'compare/test/bowl/glenn-mcgrath-1970/jasprit-bumrah-1993';
const AR = 'both/test/imran-khan-1952/ben-stokes-1991';
const FAB = 'card/test+odi+t20i/bat/virat-kohli-1988/steven-smith-1989/joe-root-1990/kane-williamson-1990';
const VIEWS = { cardFab: FAB, cardOne: 'card/test+odi/both/imran-khan-1952?look=day', cardOld: 'card/test/bowl/clarrie-grimmett-1891/hedley-verity-1905/bert-ironmonger-1882/bill-o-reilly-1905', home: '', bat: SK, bowl: MB, both: AR, bothOld: 'both/test/garry-sobers-1936/jacques-kallis-1975', bothThin: 'both/odi/sachin-tendulkar-1973/virat-kohli-1988', bothNone: 'both/t20i/donald-bradman-1908/virat-kohli-1988', eras: 'eras/odi/bat', erasTest: 'eras/test/bowl', boardPeriod: 'board/odi/bowl?country=pakistan&from=1990&to=1999', boardT20: 'board/t20i/bat?by=sr', boardWkts: 'board/test/bowl?by=total', boardMin: 'board/test/bowl?min=400', gap: 'compare/test/bat/donald-bradman-1908/virat-kohli-1988', board: 'board/test/bat', boardT20: 'board/t20i/bowl', method: 'method' };
const problems = [], say = (where, what) => problems.push(`${where}: ${what}`);

async function open(browser, { size = 'desk', mode = 'dark', minimal = false, hash = '', where = '' } = {}) {
  const ctx = await browser.newContext({ viewport: SIZES[size], hasTouch: size !== 'desk', acceptDownloads: true, reducedMotion: 'reduce' });
  await ctx.addInitScript(([m, n]) => { if (location.protocol === 'about:' || sessionStorage.getItem('qa')) return; sessionStorage.setItem('qa', '1'); localStorage.setItem('level-pitch-mode', m); if (n) localStorage.setItem('level-pitch-summary', '1'); }, [mode, minimal]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) say(where, `console ${m.text()}`); });
  page.on('pageerror', (e) => say(where, `exception ${e.message}`));
  page.on('request', (r) => { if (!r.url().startsWith(BASE) && !/^(data|blob):/.test(r.url())) say(where, `network ${r.url()}`); });
  await page.goto(`${BASE}#/${hash}`); await ready(page);
  return { ctx, page };
}
const ready = async (page) => { await page.waitForSelector('h1'); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(250); };

/** Layout and accessibility faults that can be measured rather than eyeballed. */
const audit = (page, minimal) => page.evaluate((min) => {
  const out = [];
  const de = document.documentElement;
  if (de.scrollWidth > innerWidth + 1) {
    const worst = [...document.querySelectorAll('main *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1 && !e.closest('.scroll')).slice(0, 3).map((e) => `${e.tagName}.${e.getAttribute('class')}`);
    out.push(`horizontal overflow ${de.scrollWidth} > ${innerWidth} (${worst.join(', ')})`);
  }
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('.sr'); };
  // text clipped by its SVG, and text on text inside an SVG
  for (const svg of document.querySelectorAll('svg')) {
    const s = svg.getBoundingClientRect();
    const texts = [...svg.querySelectorAll('text')].filter((t) => t.textContent.trim() && vis(t)).map((t) => ({ t: t.textContent, r: t.getBoundingClientRect() }));
    for (const { t, r } of texts) if (getComputedStyle(svg).overflow !== 'visible' && (r.left < s.left - 1 || r.right > s.right + 1 || r.top < s.top - 1 || r.bottom > s.bottom + 1)) out.push(`clipped label "${t}"`);
    for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
      const a = texts[i].r, b = texts[j].r;
      if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3) out.push(`labels collide "${texts[i].t}" / "${texts[j].t}"`);
    }
  }
  const need = min || innerWidth <= 700 ? 43.5 : 24;
  for (const e of document.querySelectorAll('button, a[href], select, summary, input, textarea')) {
    if (!vis(e) || e.closest('[inert]') || e.closest('dialog:not([open])') || e.classList.contains('skip') || (e.matches('.link') && !min) || e.closest('.convert')) continue;
    const r = (e.matches('[type=checkbox],[type=radio]') ? e.closest('label') ?? e : e).getBoundingClientRect();
    if ((r.height < (e.matches('.name') ? 24 : need) || r.width < 24) && !(e.tagName === 'A' && e.closest('p'))) out.push(`small target ${Math.round(r.width)}x${Math.round(r.height)} ${e.tagName} "${(e.textContent || e.getAttribute('aria-label') || e.id).trim().slice(0, 30)}"`);
    if (e.tagName !== 'BUTTON' && e.scrollWidth > e.clientWidth + 2 && e.tagName === 'SELECT') out.push(`cut select "${e.id}"`);
    const named = (e.textContent || '').trim() || e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || e.labels?.length;
    if (!named) out.push(`no accessible name ${e.outerHTML.slice(0, 80)}`);
  }
  // rendered contrast of every text node against its nearest painted background
  const rgb = (c) => { const m = c.match(/[\d.]+/g).map(Number); if (c.startsWith('color(')) for (let i = 0; i < 3; i++) m[i] *= 255; return m.length < 4 ? [...m, 1] : m; };
  const lum = (c) => c.slice(0, 3).map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const seen = new Set();
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const e = walk.currentNode.parentElement;
    if (e.closest('.tile') || !walk.currentNode.textContent.trim() || seen.has(e) || !vis(e) || e.closest('noscript,script,:disabled,mark,option')) continue;
    seen.add(e);
    let b = e; while (b && rgb(getComputedStyle(b).backgroundColor)[3] < 0.99) b = b.parentElement;
    const cs = getComputedStyle(e);
    const fg = lum(rgb(e.closest('svg') ? cs.fill : cs.color)), bg = lum(rgb(getComputedStyle(b ?? document.body).backgroundColor));
    const ratio = (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
    const px = parseFloat(cs.fontSize);
    if (px < 12) out.push(`tiny text ${px}px "${e.textContent.slice(0, 30)}"`);
    if (ratio < (min ? 6.5 : 4.5)) out.push(`contrast ${ratio.toFixed(2)} "${e.textContent.slice(0, 30)}"`);
  }
  for (const b of document.querySelectorAll('.metric b, .who .nm, .who .nm span, .verdict, .lb th span, .metric small, .bio')) if (b.scrollWidth > b.clientWidth + 1) out.push(`cut text "${b.value ?? b.textContent}"`);
  const vb = document.querySelector('.vs'), v = vb && (({ left, right, top, bottom }, w) => ({ left: left + w, right: right - w, top: top + w, bottom: bottom - w }))(vb.getBoundingClientRect(), parseFloat(getComputedStyle(vb).borderTopWidth));
  if (v) for (const e of document.querySelectorAll('.metric b, .metric small, .metric span, .bio')) { const g = document.createRange(); g.selectNodeContents(e); for (const r of g.getClientRects()) if (r.right > v.left + 1 && r.left < v.right - 1 && r.bottom > v.top + 1 && r.top < v.bottom - 1) out.push(`v badge covers "${e.textContent}"`); }
  // nothing drawn or written may leave its card
  const pars = [...document.querySelectorAll('.shift .par')].map((e) => Math.round(e.getBoundingClientRect().left)); if (new Set(pars).size > 1) out.push(`par stands at ${[...new Set(pars)].join(', ')}`);
  for (const card of document.querySelectorAll('.panel, .half')) { const c = card.getBoundingClientRect(); for (const e of card.querySelectorAll('svg:not(.chg svg), table, th, td, dd, .dot, text')) { const r = e.getBoundingClientRect(); if (r.width && (r.right > c.right + 1 || r.left < c.left - 1)) out.push(`leaves its card: ${e.tagName} "${e.textContent.slice(0, 20)}"`); } }
  for (const e of document.querySelectorAll('main :not(dialog *)')) { const o = getComputedStyle(e).overflowY; if ((o === 'auto' || o === 'scroll') && !e.matches('.scrolls') && e.scrollHeight > e.clientHeight + 1) out.push(`nested scroll box ${e.className}`); }
  const end = document.querySelector('.arena .picture')?.closest('.panel'), high = document.documentElement.scrollHeight - (end ? end.offsetHeight + 20 : 0), phone = innerWidth <= 700;
  if (document.querySelector('.v-home') && phone && innerHeight >= 700 && !min && high > innerHeight) out.push(`landing is ${high}px tall`);
  if (document.querySelector('.arena') && (phone || innerWidth > 1000) && high > (phone ? 3200 : 2620) + (document.querySelector('.plane') ? 230 : document.querySelector('.haul') ? 120 : 0)) out.push(`Compare is ${high}px tall`);
  if (phone) for (const e of document.querySelectorAll('.lb tbody tr')) if (e.getBoundingClientRect().height > 56) { out.push('leaderboard row over 56px'); break; }
  const tab = document.querySelector('.hbar [aria-current]')?.textContent, want = { compare: 'Compare', both: 'Compare', card: 'Cards', eras: 'Eras', board: 'All-time', method: 'Method' }[location.hash.split('/')[1]?.split('?')[0]];
  if (tab !== want) out.push(`lit tab is ${tab}, address says ${want}`);
  if (document.querySelectorAll('h1').length !== 1) out.push(`${document.querySelectorAll('h1').length} h1`);
  if (document.querySelectorAll('.metric').length > 4) out.push('more than four headline metrics');
  const ids = [...document.querySelectorAll('[id]')].map((e) => e.id); const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
  if (dup.length) out.push(`duplicate ids ${dup.slice(0, 4)}`);
  return [...new Set(out)];
}, minimal);

const browser = await pw.chromium.launch(process.env.QA_CHROME ? { executablePath: process.env.QA_CHROME } : {});
const want = process.argv[2] ?? 'all', only = process.argv[3]?.split(',');
let shots = 0;
if (want !== 'flows') {
  const runs = Object.keys(SIZES).flatMap((size) => ['dark', 'light'].flatMap((mode) => (size === 'desk' || size === 'phone' ? [false, true] : [false]).map((minimal) => ({ size, mode, minimal }))));
  const work = async () => { for (let r = runs.shift(); r; r = runs.shift()) {
    const name = `${r.size}-${r.mode}${r.minimal ? '-minimal' : ''}`, { ctx, page } = await open(browser, { ...r, where: name });
    for (const [k, h] of Object.entries(VIEWS)) if (!only || only.includes(k)) {
      await page.evaluate((x) => { location.hash = `#/${x}`; }, h); await ready(page);
      for (const x of await audit(page, r.minimal)) say(`${name} ${k}`, x);
      await page.screenshot({ path: `${OUT}${name}--${k}.png`, fullPage: true }); shots++;
    }
    await ctx.close();
  } };
  await Promise.all([work(), work(), work()]);
}
if (want !== 'shots') await flows();
await browser.close(); server.close();

async function flows() {
  const check = (ok, what) => { if (!ok) say('flow', what); };
  const { ctx, page } = await open(browser, { where: 'flow' });
  const text = (s) => page.locator(s).first().innerText(), at = () => page.evaluate(() => location.hash);
  // front stage: step, open
  const first = await text('.tile.on h2'); await page.getByLabel('Next match-up').click(); await page.waitForTimeout(200);
  check(await text('.tile.on h2') !== first, 'next arrow does not move the stage');
  await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(200); check(await text('.tile.on h2') === first, 'left key does not return');
  await page.locator('.tile.on .t-go').click(); await page.waitForTimeout(400); check((await at()).startsWith(`#/${SK}`), `front tile opened ${await at()}`);
  // lever
  const lev = await text('.metric b'); await page.locator('.lever button').first().click(); await page.waitForTimeout(300);
  check(lev === '52.0' && await text('.metric b') === '44.8', `lever ${lev} to ${await text('.metric b')}`);
  await page.locator('.lever button').last().click(); await page.waitForTimeout(200);
  // swap and search
  const who = () => page.locator('.who .nm .lg').first().innerText();
  await page.locator('.vs').click(); await page.waitForTimeout(300); check(await who() === 'Virat Kohli', 'swap');
  await page.locator('.chg').first().click(); await page.waitForTimeout(150);
  const face = await page.locator('.face').boundingBox(), sheet = await page.locator('dialog.sheet').boundingBox(); check(sheet.y >= face.y + face.height, 'the search covers the player cards');
  for (const x of await audit(page, false)) say('flow picker', x);
  await page.keyboard.press('Escape'); await page.waitForTimeout(100); check(await page.locator('dialog[open]').count() === 0, 'Escape leaves the search open');
  await page.locator('.chg').first().click(); await page.keyboard.type('brian lara'); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  check(await who() === 'Brian Lara' && (await at()).includes('brian-lara'), `search gave ${await at()}`);
  // the list leaves out short careers until asked; the choice is the reader's
  await page.locator('.chg').first().click(); await page.waitForTimeout(100); await page.keyboard.type('barry richards'); await page.waitForTimeout(150); const few = await page.locator('.hits li').count(); await page.locator('.who-in button').click(); await page.waitForTimeout(150);
  check(few === 0 && await page.locator('.hits li').count() === 1, `short careers: ${few} before, ${await page.locator('.hits li').count()} after`); await page.locator('.who-in button').click(); await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  // assumptions drawer changes the address, reload restores it, back undoes it
  await page.getByRole('button', { name: /^Assumptions/ }).click(); await page.waitForTimeout(200);
  for (const x of await audit(page, false)) say('flow drawer', x);
  await page.screenshot({ path: `${OUT}flow-drawer.png` });
  await page.locator('.drawer .seg button').filter({ hasText: /10/ }).first().click(); await page.waitForTimeout(400); check((await at()).includes('pool=10'), `drawer gave ${await at()}`);
  await page.keyboard.press('Escape'); await page.waitForTimeout(200); check(await page.locator('dialog[open]').count() === 0, 'Escape leaves the drawer open');
  const before = await page.locator('.metric b').allInnerTexts(); await page.reload(); await ready(page);
  check(String(await page.locator('.metric b').allInnerTexts()) === String(before), 'reload changes the numbers');
  // every info box opens inside the window
  for (const b of await page.locator('.info-btn').all()) {
    await b.scrollIntoViewIfNeeded(); await b.click(); const r = await page.locator('.info-pop').boundingBox();
    check(r && r.x >= 0 && r.x + r.width <= 1440, 'info box leaves the window'); await page.keyboard.press('Escape');
  }
  // tabs: arrow keys move, the address remembers, the working opens in place
  await page.locator('#tab-careers').focus(); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(900); check((await at()).includes('panel=stress') && await page.locator('.stress').isVisible(), 'arrow key does not open the stress test');
  for (const x of await audit(page, false)) say('flow stress', x);
  // stress test row applies, level year moves
  await page.locator('.st-row .mini').first().click(); await page.waitForTimeout(300);
  await page.locator('.dial input').first().focus(); for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(500); check((await at()).includes('level=2021'), `dial gave ${await at()}`);
  // As played stays as played, through scrolling and through a change of view
  await page.locator('.lever button').first().click(); await page.waitForTimeout(200);
  for (const y of [400, 1200, 2400, 0]) { await page.evaluate((v) => scrollTo(0, v), y); await page.waitForTimeout(150); }
  check(await page.locator('.lever button').first().getAttribute('aria-pressed') === 'true', 'scrolling moved the lever');
  await page.getByRole('button', { name: 'Eras', exact: true }).click(); await page.waitForTimeout(200); await page.getByRole('button', { name: 'Compare', exact: true }).click(); await page.waitForTimeout(1200);
  check(await page.locator('.lever button').first().getAttribute('aria-pressed') === 'true', 'changing view moved the lever');
  await page.locator('#tab-working').click(); await page.waitForTimeout(200); check(await page.locator('.yr tbody tr').count() === 6, 'working does not open on six years');
  await page.locator('.more').click(); check(await page.locator('.yr tbody tr').count() > 6, 'show all years');
  for (const x of await audit(page, false)) if (!/tall/.test(x)) say('flow working', x);
  // files
  for (const n of [/Excel/, /CSV/]) { const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: n }).first().click()]); await d.saveAs(`${OUT}${d.suggestedFilename()}`); shots++; }
  // eras converter, leaderboard to comparison
  await page.goto(`${BASE}#/eras/odi/bat`); await ready(page); const o = await text('.convert output'); await page.locator('.convert input').fill('90'); await page.waitForTimeout(200); check(await text('.convert output') !== o, 'converter is stuck');
  await page.goto(`${BASE}#/board/test/bat`); await ready(page); await page.locator('.tickbox').nth(0).click(); await page.locator('.tickbox').nth(5).click(); await page.waitForTimeout(200);
  await page.locator('.tray button.solid').click(); await page.waitForTimeout(500); check((await at()).includes('donald-bradman') && (await at()).includes('/test/bat/'), `tray gave ${await at()}`);
  // thin and missing records, a broken link
  await page.goto(`${BASE}#/board/test/bowl`); await ready(page); { check(/200 wickets/.test(await text('.lead')) && /628 of 800/.test(await text('.lb')), 'minimum or both wicket counts missing'); const n = await text('.lead'); await page.locator('.filters select').nth(2).selectOption('100'); await page.waitForTimeout(300); check(/min=100/.test(await at()) && n !== await text('.lead'), 'minimum does nothing'); await page.getByRole('button', { name: 'Wickets', exact: true }).click(); await page.waitForTimeout(300); check(/by=total/.test(await at()) && /Muralidaran/.test(await text('.lb tbody tr')), `total wickets gave ${await text('.lb tbody tr')}`); await page.getByRole('button', { name: 'ODI' }).click(); await page.waitForTimeout(300); check(!/min=/.test(await at()), 'minimum carried into another format'); }
  await page.goto(`${BASE}#/board/test/bat`); await ready(page); { const pick = page.locator('.filters select'); await pick.nth(1).selectOption('1990'); await page.waitForTimeout(300); check(/from=1990&to=1999/.test(await at()) && /1990 to 1999/.test(await text('.lead')), `period filter gave ${await at()}`);
    await page.locator('button.ld').nth(1).click(); await page.waitForTimeout(300); check(/country=/.test(await at()) && await page.locator('button.ld.sel').count() === 1, 'country row does not filter'); const h = await at(); await page.reload(); await ready(page); check(await at() === h, 'filters lost on reload'); await page.getByRole('button', { name: 'Clear' }).click(); await page.waitForTimeout(200); check(!/from=|country=/.test(await at()), 'filters do not clear'); }
  await page.goto(`${BASE}#/${SK}`); await ready(page); { const d0 = await text('.verdict'), n0 = await text('.parnote'), tick = () => page.locator('.shift text.tick').first().textContent(), l0 = await tick(); await page.getByRole('button', { name: 'Par: all years' }).click(); await page.waitForTimeout(300); check(l0 !== await tick() && n0 !== await text('.parnote'), 'par choice changes nothing'); check(d0 === await text('.verdict'), 'par choice moved the verdict'); check(/parYears=all/.test(await at()), 'par choice not in the address'); check(/1989 to 20/.test(n0), `par note says ${n0}`); await page.getByRole('button', { name: 'Par: their years' }).click(); }
  await page.goto(`${BASE}#/compare/t20i/bat/donald-bradman-1908/virat-kohli-1988`); await ready(page); check(/no T20I batting/.test(await text('.verdict')), 'missing record not explained');
  await page.goto(`${BASE}#/compare/odi/bat/nobody/nothing?level=abc&pool=zzz`); await page.reload(); await ready(page); check(await page.locator('.metric').count() === 4, 'broken link does not recover');
  // cards: a tapped name opens one, up to four players join it, and it leaves as a full-size picture
  const drawn = (p = page) => p.waitForSelector('canvas[data-done]', { timeout: 9000 }).then(() => true, () => false), size = async (d) => { const b = readFileSync(await d.path()); return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`; };
  await page.goto(`${BASE}#/board/test/bowl`); await ready(page); await page.locator('.lb .name').first().click(); await page.waitForTimeout(300); check(/^#\/card\/[a-z0-9+]+\/bowl\/malcolm-marshall-\d+$/.test(await at()) && await drawn(), `a name opened ${await at()}`);
  await page.locator('.ghost.add').click(); await page.keyboard.type('muralitharan'); await page.keyboard.press('Enter'); await page.waitForTimeout(300); check(await page.locator('.squad li').count() === 2 && /muthiah-muralidaran/.test(await at()), `adding gave ${await at()}`);
  for (let i = 0; i < 2; i++) { await page.locator('.adds > .ghost').first().click(); await page.waitForTimeout(150); } check(await page.locator('.squad li').count() === 4 && await page.locator('.ghost.add').count() === 0, 'four players do not close the list');
  await page.locator('.squad .x').first().click(); await page.waitForTimeout(150); check(await page.locator('.squad li').count() === 3, 'remove does nothing');
  await page.locator('.multi button').nth(2).click(); await page.waitForTimeout(150); check((await at()).split('/')[2].includes('t20i'), `format switch gave ${await at()}`); await page.locator('.make').getByRole('button', { name: 'Both', exact: true }).click(); await page.waitForTimeout(200);
  { const h = await at(); await page.reload(); await ready(page); check(await at() === h && /\/both\//.test(h) && await drawn(), 'card lost on reload'); }
  { const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save image' }).click()]); check(await size(d) === '2160x2700' && /^level-pitch-.*\.png$/.test(d.suggestedFilename()), `saved ${d.suggestedFilename()} at ${await size(d)}`); await d.saveAs(`${OUT}${d.suggestedFilename()}`); shots++; }
  { const got = []; const on = (d) => got.push(d.suggestedFilename()); page.on('download', on); const b = page.getByRole('button', { name: /^Save as \d slides$/ }), n = Number((await b.innerText()).match(/\d/)[0]); await b.click(); await page.waitForTimeout(3500); page.off('download', on); check(got.length === n && got.every((f, i) => f.endsWith(`-${i + 1}-of-${n}.png`)), `slides gave ${got}`); }
  await page.locator('.astext summary').click(); check(await page.locator('.astext tbody tr').count() > 8, 'the card has no text version'); for (const x of await audit(page, false)) say('flow card', x);
  await page.locator('.four').first().click(); await page.waitForTimeout(400); check((await at()).includes('joe-root') && await drawn(), `ready-made four gave ${await at()}`);
  await page.goto(`${BASE}#/${SK}`); await ready(page); await page.locator('.picture').scrollIntoViewIfNeeded(); check(await drawn(), 'no card at the end of a comparison'); await page.getByRole('button', { name: 'Add players or formats' }).click(); await page.waitForTimeout(300); check(/^#\/card\/.*sachin-tendulkar-1973\/virat-kohli-1988$/.test(await at()), `end card opened ${await at()}`);
  await page.goBack(); await page.waitForTimeout(300); check((await at()).startsWith(`#/${SK}`), 'back from the card');
  await page.goto(`${BASE}#/method`); await ready(page); await page.locator('.credits summary').click(); await page.locator('.find input').fill('muralidaran'); await page.waitForTimeout(150); check(await page.locator('.credits tbody tr').count() === 1, 'photo credits cannot be searched');
  // Minimalistic Mode
  await page.goto(`${BASE}#/`); await page.reload(); await ready(page); await page.locator('.own button').first().click(); await page.waitForTimeout(400); check((await at()).startsWith(`#/${AR}`), `front page button opened ${await at()}`);
  check(await page.locator('.metric b').count() === 4 && await page.locator('.plane .dot').count() === 2, 'all-round page is incomplete');
  await page.getByRole('button', { name: 'Full bowling view' }).click(); await page.waitForTimeout(300); check(/^#\/compare\/test\/bowl\/imran-khan/.test(await at()), `full bowling view went to ${await at()}`); await page.goBack(); await page.waitForTimeout(300); check((await at()).startsWith(`#/${AR}`), 'back to all-round');
  await page.goto(`${BASE}#/method`); await ready(page); check(/1\.189/.test(await text('.example')), 'worked example missing'); await page.locator('.example button[aria-expanded]').click(); await page.waitForTimeout(100); check(await page.locator('.example .yrs').first().locator('tbody tr').count() === 24, 'example years do not open'); await page.locator('.ex.end a').click(); await page.waitForTimeout(400); check(/^#\/compare\/odi\/bat\/sachin.*panel=working/.test(await at()), `example link went to ${await at()}`);
  for (const [w, h] of [[1440, 900], [390, 844]]) { const c = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: 'dark' }), g = await c.newPage(); await g.addInitScript(() => localStorage.setItem('eo-minimal', '1')); await g.goto(BASE); await ready(g); check(await g.evaluate(() => document.documentElement.dataset.mode === 'light' && !document.documentElement.hasAttribute('data-minimal')) && await g.locator('.tile').count() === 5, `first visit at ${w} is not Day in full`); await c.close(); }
  await page.keyboard.press('Alt+m'); await page.waitForTimeout(200); check(await page.evaluate(() => document.documentElement.hasAttribute('data-minimal') && !!localStorage.getItem('level-pitch-summary')), 'Alt+M'); await page.keyboard.press('Alt+m');
  await ctx.close();
  // the light tab follows the address, however it changes
  { const n = await open(browser, { where: 'flow nav', hash: 'method' }); const lit = () => n.page.locator('.hbar [aria-current]').innerText();
    for (const [h, t] of [['eras/odi/bat', 'Eras'], ['board/test/bowl', 'All-time'], [SK, 'Compare'], ['method', 'Method'], [AR, 'Compare'], [FAB, 'Cards']]) for (const how of ['hash', 'push']) { await n.page.evaluate(([x, k]) => { if (k === 'hash') location.hash = `#/${x}`; else history.pushState(null, '', `#/${x}`); }, [h, how]); await n.page.waitForTimeout(150); check(await lit() === t, `${how} to ${h} lights ${await lit()}`); }
    await n.ctx.close(); }
  // Real motion: the opening runs once and a choice of As played, even by script, is never undone
  { const c = await browser.newContext({ viewport: SIZES.desk }), g = await c.newPage(); g.on('console', (m) => say('flow motion', m.text())); g.on('pageerror', (e) => say('flow motion', e.message)); await g.goto(`${BASE}#/${SK}`); await g.waitForSelector('.lever');
    await g.evaluate(() => document.querySelector('.lever button').click()); await g.waitForTimeout(3500); await g.mouse.wheel(0, 900); await g.waitForTimeout(500);
    check(await g.locator('.lever button').first().getAttribute('aria-pressed') === 'true', 'the opening overrode As played'); check(await g.locator('.dock.pinned').count() === 1, 'dock not pinned after scrolling');
    // resizing from desktop to phone and back must not strand a wide chart or raise an observer error
    for (const w of [390, 1440, 700, 640, 360, 1024]) { await g.setViewportSize({ width: w, height: 844 }); await g.waitForTimeout(200); for (const x of await audit(g, false)) if (!/target|tall/.test(x)) say(`flow resize ${w}`, x); }
    await c.close(); }
  // touch: info boxes, the search sheet and the pinned bars on a phone
  const p = await open(browser, { size: 'phone', where: 'flow phone', hash: SK });
  for (const b of await p.page.locator('.info-btn').all()) { await b.scrollIntoViewIfNeeded(); await b.click(); const r = await p.page.locator('.info-pop').boundingBox(); check(r && r.x >= 0 && r.x + r.width <= 390, `phone info box at ${r?.x}`); await p.page.keyboard.press('Escape'); }
  await p.page.evaluate(() => scrollTo(0, 0)); await p.page.locator('.chg').nth(1).click(); await p.page.waitForTimeout(200);
  const s = await p.page.locator('dialog.sheet').boundingBox(); check(s.x === 0 && s.width === 390 && await p.page.evaluate(() => document.activeElement.matches('.sh-top input')), 'phone search sheet'); await p.page.screenshot({ path: `${OUT}flow-sheet.png` });
  await p.page.locator('.sh-top .ghost').click();
  for (const h of ['.panel >> nth=0', '.panel >> nth=1', '.tabs']) { await p.page.locator(h).evaluate((e) => e.scrollIntoView()); await p.page.waitForTimeout(150); const [d, e] = [await p.page.locator('.dock').boundingBox(), await p.page.locator(h).boundingBox()]; check(d.height <= 54 && e.y >= d.y + d.height, `dock ${d.height}px, ${h} at ${e.y} under ${d.y + d.height}`); }
  await p.ctx.close();
}

console.log(`${shots} screenshots or files, ${problems.length} problems`);
const grouped = new Map();
for (const p of problems) { const i = p.indexOf(': '); const k = p.slice(i + 2); grouped.set(k, [...(grouped.get(k) ?? []), p.slice(0, i)]); }
for (const [k, v] of [...grouped].slice(0, 80)) console.log(`- ${k}  [${v.length}x, e.g. ${v[0]}]`);
process.exitCode = problems.length ? 1 : 0;
