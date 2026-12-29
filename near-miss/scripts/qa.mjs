/**
 * Visual and behavioural sweep in a real browser.
 *   node scripts/qa.mjs            everything
 *   node scripts/qa.mjs shots      screenshots only
 *   QA_FILE=1 node scripts/qa.mjs  against the standalone file over file://
 * Needs Playwright (npm i -D playwright, or a global install found through NODE_PATH).
 */
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';

const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(`${execSync('npm root -g').toString().trim()}/playwright`); }
const ROOT = new URL('..', import.meta.url).pathname;
const OUT = `${ROOT}qa-output/`;
mkdirSync(OUT, { recursive: true });
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', woff2: 'font/woff2' };
const server = createServer((q, s) => {
  const p = new URL(q.url, 'http://x').pathname.replace(/^\/$/, '/index.html');
  const f = `${ROOT}dist${p}`;
  if (p.includes('..') || !existsSync(f)) { s.writeHead(404).end(); return; }
  s.writeHead(200, { 'content-type': TYPES[p.split('.').pop()] ?? 'text/plain' }).end(readFileSync(f));
}).listen(0);
const BASE = process.env.QA_FILE ? `file://${ROOT}download/near-miss-standalone.html` : `http://localhost:${server.address().port}/`;

export const VIEWS = ['storm', 'misses', 'record', 'exhibit', 'book', 'method'];
const DESIGNS = ['marginalia-boardroom', 'chrono-swiss', 'phosphor-putty', 'travertine-moss', 'specimen-lab-04'];
const SIZES = { desk: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };
const problems = [];
const say = (where, what) => { problems.push(`${where}: ${what}`); };

export async function open(browser, { size = 'desk', store = {}, query = '', view = 'storm', where = '' } = {}) {
  const ctx = await browser.newContext({ viewport: SIZES[size], hasTouch: size === 'phone', acceptDownloads: true });
  await ctx.addInitScript((s) => { if (location.protocol === 'about:') return; if (!sessionStorage.getItem('qa')) { sessionStorage.setItem('qa', '1'); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); } }, store);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) say(where, `console ${m.text()}`); });
  page.on('pageerror', (e) => say(where, `exception ${e.message}`));
  page.on('request', (r) => { if (!r.url().startsWith(BASE.split('?')[0]) && !/^(data|blob):/.test(r.url())) say(where, `network ${r.url()}`); });
  await page.goto(`${BASE}${query}#/${view}`);
  await ready(page);
  return { ctx, page };
}
export const ready = async (page) => {
  await page.waitForSelector('h1', { timeout: 60000 });
  await page.waitForFunction(() => !document.querySelector('.stale, .working, .map.wait, [data-wait]'), null, { timeout: 60000 });
  await page.evaluate(() => document.fonts.ready);
};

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
    if (!vis(e) || e.closest('dialog:not([open])') || e.classList.contains('skip')) continue;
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
    if (!walk.currentNode.textContent.trim() || seen.has(e) || !vis(e) || e.closest('noscript,script,:disabled,mark,option')) continue;
    seen.add(e);
    let b = e; while (b && rgb(getComputedStyle(b).backgroundColor)[3] < 0.99) b = b.parentElement;
    const cs = getComputedStyle(e);
    const fg = lum(rgb(e.closest('svg') ? cs.fill : cs.color)), bg = lum(rgb(getComputedStyle(b ?? document.body).backgroundColor));
    const ratio = (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
    const px = parseFloat(cs.fontSize);
    if (px < 12) out.push(`tiny text ${px}px "${e.textContent.slice(0, 30)}"`);
    if (ratio < (min ? 6.5 : 4.5)) out.push(`contrast ${ratio.toFixed(2)} "${e.textContent.slice(0, 30)}"`);
  }
  if (document.querySelectorAll('h1').length !== 1) out.push(`${document.querySelectorAll('h1').length} h1`);
  if (document.querySelectorAll('.metric').length > 4) out.push('more than four headline metrics');
  const ids = [...document.querySelectorAll('[id]')].map((e) => e.id); const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
  if (dup.length) out.push(`duplicate ids ${dup.slice(0, 4)}`);
  return [...new Set(out)];
}, minimal);

const browser = await pw.chromium.launch();
const want = process.argv[2] ?? 'all';
let shots = 0;
if (want === 'all' || want === 'shots') {
  let runs = [];
  for (const size of ['desk', 'phone']) {
    for (const design of DESIGNS) for (const mode of ['light', 'dark']) runs.push({ size, design, mode });
    for (const mode of ['light', 'dark']) runs.push({ size, design: DESIGNS[0], mode, minimal: true });
  }
  if (process.argv[3]) runs = runs.filter((r) => `${r.size}-${r.minimal ? 'minimal' : r.design}-${r.mode}`.includes(process.argv[3]));
  const work = async () => { for (let r = runs.shift(); r; r = runs.shift()) {
    const name = `${r.size}-${r.minimal ? 'minimal' : r.design}-${r.mode}`;
    const { ctx, page } = await open(browser, { size: r.size, where: name, store: { 'eo-design': r.design, 'eo-mode': r.mode, ...(r.minimal ? { 'eo-minimal': '1' } : {}) } });
    for (const v of VIEWS) {
      await page.evaluate((h) => { location.hash = `#/${h}`; }, v);
      await page.waitForTimeout(120); await ready(page);
      for (const x of await audit(page, r.minimal)) say(`${name} ${v}`, x);
      await page.screenshot({ path: `${OUT}${name}--${v.replace('/', '-')}.png`, fullPage: true }); shots++;
    }
    await ctx.close();
  } };
  await Promise.all([work(), work(), work()]);
  const { ctx, page } = await open(browser, { where: 'print', view: 'exhibit' });
  await page.emulateMedia({ media: 'print' });
  await page.setViewportSize({ width: 794, height: 1123 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}print-exhibit.png`, fullPage: true }); shots++;
  await page.pdf({ path: `${OUT}print-exhibit.pdf`, format: 'A4' });
  await ctx.close();
}
if (want === 'all' || want === 'flows') {
  const { flows } = await import('./qa-flows.mjs');
  await flows({ browser, open, ready, say, OUT, audit });
}
await browser.close(); server.close();
console.log(`${shots} screenshots, ${problems.length} problems`);
const grouped = new Map();
for (const p of problems) { const i = p.indexOf(': '); const k = p.slice(i + 2); grouped.set(k, [...(grouped.get(k) ?? []), p.slice(0, i)]); }
for (const [k, v] of [...grouped].slice(0, 80)) console.log(`- ${k}  [${v.length}x, e.g. ${v[0]}]`);
process.exitCode = problems.length ? 1 : 0;
