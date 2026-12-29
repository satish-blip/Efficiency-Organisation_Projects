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
const VIEWS = { home: '', bat: SK, bowl: MB, eras: 'eras/odi/bat', erasTest: 'eras/test/bowl', board: 'board/test/bat', boardT20: 'board/t20i/bowl', method: 'method' };
const problems = [], say = (where, what) => problems.push(`${where}: ${what}`);

async function open(browser, { size = 'desk', mode = 'dark', minimal = false, hash = '', where = '' } = {}) {
  const ctx = await browser.newContext({ viewport: SIZES[size], hasTouch: size !== 'desk', acceptDownloads: true, reducedMotion: 'reduce' });
  await ctx.addInitScript(([m, n]) => { if (location.protocol === 'about:' || sessionStorage.getItem('qa')) return; sessionStorage.setItem('qa', '1'); localStorage.setItem('level-pitch-mode', m); if (n) localStorage.setItem('eo-minimal', '1'); }, [mode, minimal]);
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
  const need = min ? 43.5 : 24;
  for (const e of document.querySelectorAll('button, a[href], select, summary, input, textarea')) {
    if (!vis(e) || e.closest('[inert]') || e.closest('dialog:not([open])') || e.classList.contains('skip')) continue;
    const r = (e.matches('[type=checkbox],[type=radio]') ? e.closest('label') ?? e : e).getBoundingClientRect();
    if ((r.height < need || r.width < 24) && !(e.tagName === 'A' && e.closest('p'))) out.push(`small target ${Math.round(r.width)}x${Math.round(r.height)} ${e.tagName} "${(e.textContent || e.getAttribute('aria-label') || e.id).trim().slice(0, 30)}"`);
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
  for (const b of document.querySelectorAll('.metric b, .picker input, .verdict')) if (b.scrollWidth > b.clientWidth + 1) out.push(`cut text "${b.value ?? b.textContent}"`);
  const v = document.querySelector('.vs')?.getBoundingClientRect();
  if (v) for (const e of document.querySelectorAll('.metric b, .metric small, .metric span, .bio')) { const g = document.createRange(); g.selectNodeContents(e); for (const r of g.getClientRects()) if (r.right > v.left + 1 && r.left < v.right - 1 && r.bottom > v.top + 1 && r.top < v.bottom - 1) out.push(`v badge covers "${e.textContent}"`); }
  if (document.querySelectorAll('h1').length !== 1) out.push(`${document.querySelectorAll('h1').length} h1`);
  if (document.querySelectorAll('.metric').length > 4) out.push('more than four headline metrics');
  const ids = [...document.querySelectorAll('[id]')].map((e) => e.id); const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
  if (dup.length) out.push(`duplicate ids ${dup.slice(0, 4)}`);
  return [...new Set(out)];
}, minimal);

const browser = await pw.chromium.launch(process.env.QA_CHROME ? { executablePath: process.env.QA_CHROME } : {});
const want = process.argv[2] ?? 'all';
let shots = 0;
if (want !== 'flows') {
  const runs = Object.keys(SIZES).flatMap((size) => ['dark', 'light'].flatMap((mode) => (size === 'desk' || size === 'phone' ? [false, true] : [false]).map((minimal) => ({ size, mode, minimal }))));
  const work = async () => { for (let r = runs.shift(); r; r = runs.shift()) {
    const name = `${r.size}-${r.mode}${r.minimal ? '-minimal' : ''}`, { ctx, page } = await open(browser, { ...r, where: name });
    for (const [k, h] of Object.entries(VIEWS)) {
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
  check(lev === '50.9' && await text('.metric b') === '44.8', `lever ${lev} to ${await text('.metric b')}`);
  await page.locator('.lever button').last().click(); await page.waitForTimeout(200);
  // swap and search
  await page.locator('.vs').click(); await page.waitForTimeout(300); check(await page.locator('.picker input').first().inputValue() === 'Virat Kohli', 'swap');
  await page.locator('.picker input').first().click(); await page.keyboard.type('brian lara'); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  check(await page.locator('.picker input').first().inputValue() === 'Brian Lara' && (await at()).includes('brian-lara'), `search gave ${await at()}`);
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
  // stress test row applies, level year moves
  await page.locator('.st-row .mini').first().click(); await page.waitForTimeout(300);
  await page.locator('.dial input').first().focus(); for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(500); check((await at()).includes('level=2021'), `dial gave ${await at()}`);
  // files
  for (const n of [/Excel/, /CSV/]) { const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: n }).first().click()]); await d.saveAs(`${OUT}${d.suggestedFilename()}`); shots++; }
  // eras converter, leaderboard to comparison
  await page.goto(`${BASE}#/eras/odi/bat`); await ready(page); const o = await text('.convert output'); await page.locator('.convert input').fill('90'); await page.waitForTimeout(200); check(await text('.convert output') !== o, 'converter is stuck');
  await page.goto(`${BASE}#/board/test/bat`); await ready(page); await page.locator('.tickbox').nth(0).click(); await page.locator('.tickbox').nth(5).click(); await page.waitForTimeout(200);
  await page.locator('.tray button.solid').click(); await page.waitForTimeout(500); check((await at()).includes('donald-bradman') && (await at()).includes('/test/bat/'), `tray gave ${await at()}`);
  // thin and missing records, a broken link
  await page.goto(`${BASE}#/compare/t20i/bat/donald-bradman-1908/virat-kohli-1988`); await ready(page); check(/no T20I batting/.test(await text('.verdict')), 'missing record not explained');
  await page.goto(`${BASE}#/compare/odi/bat/nobody/nothing?level=abc&pool=zzz`); await page.reload(); await ready(page); check(await page.locator('.metric').count() === 4, 'broken link does not recover');
  // Minimalistic Mode
  await page.keyboard.press('Alt+m'); await page.waitForTimeout(200); check(await page.evaluate(() => document.documentElement.hasAttribute('data-minimal') && !!localStorage.getItem('eo-minimal')), 'Alt+M'); await page.keyboard.press('Alt+m');
  await ctx.close();
  // touch: swipe the stage; info boxes on a phone
  const p = await open(browser, { size: 'phone', where: 'flow phone', hash: SK });
  for (const b of await p.page.locator('.info-btn').all()) { await b.scrollIntoViewIfNeeded(); await b.click(); const r = await p.page.locator('.info-pop').boundingBox(); check(r && r.x >= 0 && r.x + r.width <= 390, `phone info box at ${r?.x}`); await p.page.keyboard.press('Escape'); }
  await p.ctx.close();
}

console.log(`${shots} screenshots or files, ${problems.length} problems`);
const grouped = new Map();
for (const p of problems) { const i = p.indexOf(': '); const k = p.slice(i + 2); grouped.set(k, [...(grouped.get(k) ?? []), p.slice(0, i)]); }
for (const [k, v] of [...grouped].slice(0, 80)) console.log(`- ${k}  [${v.length}x, e.g. ${v[0]}]`);
process.exitCode = problems.length ? 1 : 0;
