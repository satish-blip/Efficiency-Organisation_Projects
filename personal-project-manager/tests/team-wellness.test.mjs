#!/usr/bin/env node
/**
 * Team mode and Wellness browser tests. Uses a Playwright install already on the machine.
 *
 *   npm run build:pages && node tests/team-wellness.test.mjs
 *
 * Serves the repository root, loads Team OS once (it saves its demo team in this browser), then in
 * Orbit: personal mode shows no team UI; Team mode pulls the team from Team OS, assigns with +name,
 * shows the accountability matrix and sends the team back to Team OS; Wellness logs a meal and an
 * activity offline.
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
// Team OS loads SheetJS from a CDN; the tests do not need it.
await page.route('**/cdn.sheetjs.com/**', (r) => r.abort());

try {
  await page.goto(`${BASE}team-management-system/web/`);
  await page.waitForFunction(() => !!localStorage.getItem('teamos-lite-v1'));
  const teamosPeople = await page.evaluate(() => JSON.parse(localStorage.getItem('teamos-lite-v1')).people.length);

  await page.goto(`${ORBIT}#/settings`);
  await page.getByLabel('Use Team mode').waitFor();
  check((await page.locator('aside').getByText('Team', { exact: true }).count()) === 0, 'personal mode: no Team page in the menu');
  check((await page.locator('aside').getByText('Wellness', { exact: true }).count()) === 0, 'personal mode: no Wellness page in the menu');
  await page.goto(`${ORBIT}#/tasks`);
  check((await page.getByText('Assignee', { exact: true }).count()) === 0, 'personal mode: no Assignee column');

  await page.goto(`${ORBIT}#/settings`);
  await page.getByLabel('Use Team mode').click();
  await page.getByLabel('Show Wellness').click();
  check((await page.locator('aside').getByText('Team', { exact: true }).count()) === 1, 'Team mode adds Team to the menu');

  await page.goto(`${ORBIT}#/team`);
  await page.getByRole('button', { name: 'Pull from Team OS' }).first().click();
  await page.getByText('Check before importing').waitFor();
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.getByText('Org chart', { exact: true }).waitFor();
  const people = await idb(page, 'people');
  check(people.length === teamosPeople, `imported ${people.length} of ${teamosPeople} people from Team OS`);
  const projects = (await idb(page, 'projects')).filter((p) => p.team);
  check(projects.length > 0 && projects.every((p) => 'accountableId' in p.team), `imported ${projects.length} team projects with an accountable owner`);

  // Importing again changes nothing.
  await page.goto(`${ORBIT}#/team?tab=data`);
  await page.getByRole('button', { name: /Pull from Team OS/ }).click();
  await page.getByText('Everything is already up to date.').waitFor({ timeout: 5000 }).then(() => check(true, 'second import: everything already up to date'), () => check(false, 'second import: everything already up to date'));
  await page.keyboard.press('Escape');

  // +name in quick add assigns the task.
  await page.goto(`${ORBIT}#/tasks`);
  const bar = page.getByPlaceholder(/task/i).first();
  await bar.fill('Review IBNR triangles +aisha fri');
  await bar.press('Enter');
  await page.waitForTimeout(500);
  const aisha = people.find((p) => p.name.startsWith('Aisha'));
  const added = (await idb(page, 'tasks')).find((t) => t.title === 'Review IBNR triangles');
  check(added?.assigneeId === aisha?.id, 'quick add "+aisha" assigns the task to Aisha');
  check((await page.getByText('Assignee', { exact: true }).count()) > 0, 'Team mode: Assignee column on Tasks');

  // Accountability matrix on a team project.
  await page.goto(`${ORBIT}#/projects/${projects[0].id}`);
  await page.getByRole('tab', { name: 'Accountability' }).click();
  await seen(page.getByText('Responsible: does it'), 'team project shows the accountability matrix');

  // Person report and team report.
  await page.goto(`${ORBIT}#/team/${aisha.id}`);
  await seen(page.getByText('Load over 8 weeks'), 'person report opens');
  await page.goto(`${ORBIT}#/team?tab=reports`);
  await page.locator('tbody tr').first().waitFor();
  check((await page.locator('tbody tr').count()) === teamosPeople, 'team report has one row per person');

  // Send back to Team OS on this device.
  await page.goto(`${ORBIT}#/team?tab=data`);
  await page.getByRole('button', { name: 'Send to Team OS on this device' }).click();
  await page.waitForTimeout(300);
  const back = await page.evaluate(() => JSON.parse(localStorage.getItem('teamos-lite-v1')));
  check(back.people.length === teamosPeople && back.tasks.some((t) => t.name === 'Review IBNR triangles'), 'export to Team OS keeps everyone and the new task');
  check(!back.tasks.some((t) => t.name === 'Renew professional body membership'), 'export leaves personal tasks out');
  check(JSON.parse(await page.evaluate(() => localStorage.getItem('teamos-lite-snaps') || '[]')).length > 0, 'Team OS keeps a snapshot before the export');

  // Wellness.
  await page.goto(`${ORBIT}#/wellness`);
  const meal = page.getByLabel('What did you eat');
  await meal.fill('2 rotis, dal, 1 cup rice and green salad');
  await page.getByText(/About 6\d\d kcal/).waitFor();
  await meal.press('Enter');
  await page.waitForTimeout(300);
  const meals = await idb(page, 'meals');
  const kcal = meals[0]?.items.reduce((s, i) => s + i.kcal, 0) ?? 0;
  check(meals.length === 1 && meals[0].items.length === 4 && kcal > 550 && kcal < 700, `meal logged offline: 4 items, ${Math.round(kcal)} kcal`);
  await page.getByLabel('Activity').fill('brisk walk 40');
  await page.getByLabel('Activity').press('Enter');
  await page.getByText('40 / 150 min').waitFor({ timeout: 3000 }).then(() => check(true, 'activity counts toward the weekly target'), () => check(false, 'activity counts toward the weekly target'));
  const exported = await page.evaluate(() => localStorage.getItem('teamos-lite-v1'));
  check(!/meals|Brisk walk/.test(exported), 'Wellness never goes into the Team OS export');

  // Switching Team mode off hides it again and keeps the data.
  await page.goto(`${ORBIT}#/settings`);
  await page.getByLabel('Use Team mode').click();
  check((await page.locator('aside').getByText('Team', { exact: true }).count()) === 0, 'Team mode off: Team leaves the menu');
  check((await idb(page, 'people')).length === teamosPeople, 'Team mode off: team data is kept');

  check(errors.length === 0, `no page errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
} catch (e) {
  console.error(e);
  failed++;
} finally {
  await browser.close();
  server.close();
}
console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
