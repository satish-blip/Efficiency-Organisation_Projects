#!/usr/bin/env node
/**
 * Team flowchart and "needs input from" notes: browser tests. Uses a Playwright install already on the machine.
 *
 *   npm run build:pages && node tests/flow-asks.test.mjs      (SHOTS=/some/dir to save screenshots)
 *
 * Pulls the Team OS demo team into Orbit, checks the flowchart (boxes, lines, no overlaps, zoom,
 * both directions), then writes a project note that needs input from one person and checks it
 * shows on their page, in a note about them, on their flowchart box and on the project.
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require(require.resolve('playwright', { paths: [process.cwd(), '/usr/lib/node_modules', '/usr/local/lib/node_modules'] }))); }

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
  const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  let f = join(ROOT, p);
  try { if ((await stat(f)).isDirectory()) f = join(f, 'index.html'); res.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream' }); res.end(await readFile(f)); }
  catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((r) => server.listen(0, r));
const BASE = `http://localhost:${server.address().port}/`;
const ORBIT = `${BASE}personal-project-manager/app/`;

let failed = 0;
const seen = (loc, what) => loc.first().waitFor({ timeout: 5000 }).then(() => check(true, what), () => check(false, what));
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) failed++; };
const idb = (page, store) => page.evaluate((s) => new Promise((r) => { const q = indexedDB.open('orbit'); q.onsuccess = () => { const all = q.result.transaction(s).objectStore(s).getAll(); all.onsuccess = () => r(all.result); }; }), store);

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1360, height: 900 } })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
// The welcome quote opens over the page on every start; these tests are about what is behind it.
await page.addInitScript(() => { if (!localStorage.getItem('orbit:settings')) localStorage.setItem('orbit:settings', JSON.stringify({ welcomeQuote: false })); });
// Team OS loads SheetJS from a CDN; the tests do not need it.
await page.route('**/cdn.sheetjs.com/**', (r) => r.abort());

const shots = process.env.SHOTS;
const shot = async (name) => shots && page.screenshot({ path: `${shots}/${name}.png` });

try {
  await page.goto(`${BASE}team-management-system/web/`);
  await page.waitForFunction(() => !!localStorage.getItem('teamos-lite-v1'));
  await page.goto(`${ORBIT}#/settings`);
  await page.getByLabel('Use Team mode', { exact: true }).click();
  await page.goto(`${ORBIT}#/team`);
  await page.getByRole('button', { name: 'Pull from Team OS' }).first().click();
  await page.getByText('Check before importing').waitFor();
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.getByRole('tab', { name: 'Org chart' }).waitFor();
  const people = await idb(page, 'people');

  // Flowchart.
  await page.getByRole('tab', { name: 'Flowchart' }).click();
  await page.locator('[data-flow-node]').first().waitFor();
  const shown = await page.locator('[data-flow-node]').count();
  check(shown > 1, `flowchart draws ${shown} boxes`);
  check((await page.locator('[data-flowchart] svg path').count()) > 0, 'flowchart draws connector lines');
  // Boxes never overlap.
  const rects = await page.locator('[data-flow-node]').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [r.left, r.top, r.right, r.bottom]));
  const overlap = rects.some((a, i) => rects.some((b, j) => j > i && a[0] < b[2] - 1 && b[0] < a[2] - 1 && a[1] < b[3] - 1 && b[1] < a[3] - 1));
  check(!overlap, 'flowchart boxes do not overlap');
  await page.getByRole('button', { name: 'Open all' }).click();
  check((await page.locator('[data-flow-node]').count()) === people.length, 'Open all shows everyone');
  await shot('flow-down');
  const before = await page.locator('[data-flowchart] [style*="scale"]').getAttribute('style');
  await page.getByRole('button', { name: 'Zoom in' }).click();
  check(before !== (await page.locator('[data-flowchart] [style*="scale"]').getAttribute('style')), 'zoom in changes the view');
  await page.getByRole('tab', { name: 'Left to right' }).click();
  await page.getByRole('button', { name: 'Fit to screen' }).click();
  const r2 = await page.locator('[data-flow-node]').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [r.left, r.top, r.right, r.bottom]));
  check(!r2.some((a, i) => r2.some((b, j) => j > i && a[0] < b[2] - 1 && b[0] < a[2] - 1 && a[1] < b[3] - 1 && b[1] < a[3] - 1)), 'left to right: boxes do not overlap');
  await shot('flow-right');
  await page.getByRole('tab', { name: 'Top down' }).click();

  // A project note that needs input from someone.
  const asha = people.find((p) => p.name.startsWith('Aisha')) ?? people[1];
  const projects = (await idb(page, 'projects')).filter((p) => p.team);
  await page.goto(`${ORBIT}#/projects/${projects[0].id}`);
  await page.getByRole('tab', { name: /Notes/ }).click();
  await page.getByText('New project note').click();
  await page.getByLabel('Note title').waitFor();
  await page.getByLabel('Note title').fill('Report 1');
  await page.getByRole('button', { name: 'Needs input from someone' }).click();
  await page.getByLabel('Find a person').fill(asha.name.split(' ')[0]);
  await page.getByRole('option', { name: new RegExp(asha.name) }).click();
  await page.getByLabel('What do you need from them?').fill('confirm the March claims figures');
  await page.getByRole('button', { name: 'Add to note' }).click();
  await page.waitForTimeout(900);
  const note = (await idb(page, 'notes')).find((n) => n.title === 'Report 1');
  check(note?.content.includes(`- [ ] @${asha.name} confirm the March claims figures`), 'Needs input adds a checklist line naming the person');
  await shot('note-ask');

  // It shows on the person's page...
  await page.goto(`${ORBIT}#/team/${asha.id}`);
  await seen(page.locator('[data-to-ask]').getByText('confirm the March claims figures'), "the ask shows on the person's page");
  await shot('person-to-ask');
  // ...in a note about the person...
  await page.getByRole('button', { name: 'New note' }).click();
  await seen(page.locator('[data-person-asks]').getByText('confirm the March claims figures'), 'the ask shows in my note on the person');
  await shot('person-note');
  // ...on the flowchart box, and on the project.
  await page.goto(`${ORBIT}#/team?tab=flow`);
  await seen(page.locator(`[data-flow-node="${asha.id}"]`).getByText('1 to ask'), 'the flowchart box shows 1 to ask');
  await page.goto(`${ORBIT}#/projects/${projects[0].id}`);
  await seen(page.locator('[data-project-asks]').getByText('confirm the March claims figures'), 'the project shows it waiting on input');

  // Typing @Name in a task note works too, and ticking it on the person page ticks the note.
  await page.goto(`${ORBIT}#/team/${asha.id}`);
  await page.locator('[data-to-ask] input[type=checkbox]').first().click();
  await page.waitForTimeout(400);
  const after = (await idb(page, 'notes')).find((n) => n.title === 'Report 1');
  check(after?.content.includes(`- [x] @${asha.name}`), 'ticking on the person page ticks the line in the note');
  check(errors.length === 0, `no page errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
} catch (e) {
  console.error(e);
  failed++;
} finally {
  await browser.close();
  server.close();
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
