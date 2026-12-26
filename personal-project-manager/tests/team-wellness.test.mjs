#!/usr/bin/env node
/**
 * Team mode and Wellness browser tests. Uses a Playwright install already on the machine.
 *
 *   npm run build:pages && node tests/team-wellness.test.mjs
 *
 * The menu checks look in the page menu (nav "Pages"), which is the sidebar or the top bar depending on the layout.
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
// The welcome quote opens over the page on every start; these tests are about what is behind it.
await page.addInitScript(() => { if (!localStorage.getItem('orbit:settings')) localStorage.setItem('orbit:settings', JSON.stringify({ welcomeQuote: false })); });
// Team OS loads SheetJS from a CDN; the tests do not need it.
await page.route('**/cdn.sheetjs.com/**', (r) => r.abort());

try {
  await page.goto(`${BASE}team-management-system/web/`);
  await page.waitForFunction(() => !!localStorage.getItem('teamos-lite-v1'));
  const teamosPeople = await page.evaluate(() => JSON.parse(localStorage.getItem('teamos-lite-v1')).people.length);

  await page.goto(`${ORBIT}#/settings`);
  await page.getByLabel('Use Team mode', { exact: true }).waitFor();
  check((await page.locator('nav[aria-label="Pages"]').getByText('Team', { exact: true }).count()) === 0, 'personal mode: no Team page in the menu');
  check((await page.locator('nav[aria-label="Pages"]').getByText('Wellness', { exact: true }).count()) === 0, 'personal mode: no Wellness page in the menu');
  await page.goto(`${ORBIT}#/tasks`);
  check((await page.getByText('Assignee', { exact: true }).count()) === 0, 'personal mode: no Assignee column');

  await page.goto(`${ORBIT}#/settings`);
  await page.getByLabel('Use Team mode', { exact: true }).click();
  await page.getByLabel('Show Wellness', { exact: true }).click();
  check((await page.locator('nav[aria-label="Pages"]').getByText('Team', { exact: true }).count()) === 1, 'Team mode adds Team to the menu');

  await page.goto(`${ORBIT}#/team`);
  await page.getByRole('button', { name: 'Pull from Team OS' }).first().click();
  await page.getByText('Check before importing').waitFor();
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.getByRole('tab', { name: 'Org chart' }).waitFor();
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

  // Tasks straight on a goal, and dates that come from the project or goal.
  const goal = (await idb(page, 'goals')).find((g) => g.targetDate);
  await page.goto(`${ORBIT}#/goals`);
  const goalBar = page.getByPlaceholder(`Add to ${goal.title} (paste a list for many)`);
  await goalBar.fill('Amusing Ourselves to Death');
  await goalBar.press('Enter');
  await page.waitForTimeout(400);
  let book = (await idb(page, 'tasks')).find((t) => t.title === 'Amusing Ourselves to Death');
  check(book?.goalId === goal.id && !book.projectId && book.dueDate === goal.targetDate, 'a task added on a goal belongs to it and takes its target date');
  await seen(page.getByRole('button', { name: 'Amusing Ourselves to Death' }), 'the goal lists its own tasks');
  // A goal can be ongoing (no end date): its tasks that only had its date become undated.
  await page.locator(`#goal-${goal.id}`).getByRole('button', { name: 'Edit goal' }).click();
  await page.getByRole('dialog').getByRole('tab', { name: 'Ongoing', exact: true }).click();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  const g2 = (await idb(page, 'goals')).find((g) => g.id === goal.id);
  book = (await idb(page, 'tasks')).find((t) => t.title === 'Amusing Ourselves to Death');
  check(g2.ongoing && !g2.targetDate && !book.dueDate, 'an ongoing goal has no end date and its inherited task dates clear');
  await seen(page.locator(`#goal-${goal.id}`).getByText(/Ongoing/), 'the goal shows as ongoing');
  const slug = goal.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  await page.goto(`${ORBIT}#/tasks`);
  await page.getByPlaceholder(/task/i).first().fill(`Deep Work @${slug}`);
  await page.getByPlaceholder(/task/i).first().press('Enter');
  await page.waitForTimeout(400);
  check((await idb(page, 'tasks')).find((t) => t.title === 'Deep Work')?.goalId === goal.id, 'quick add "@goal" puts the task on the goal');

  // Tasks page: goal tasks have their own group, tasks with neither sit last under Unattached.
  await page.goto(`${ORBIT}#/tasks`);
  await seen(page.getByRole('button', { name: `Goal · ${goal.title} group` }), 'Tasks groups a goal\'s own tasks under the goal');
  const groups = await page.locator('[aria-label$=" group"][aria-expanded]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  check(groups.length > 1 && groups[groups.length - 1] === 'Unattached group', `Unattached is the last group (${groups.at(-1)})`);
  await page.getByRole('button', { name: `Add task to ${goal.title}` }).click();
  await page.keyboard.type('Thinking, Fast and Slow');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  check((await idb(page, 'tasks')).find((t) => t.title === 'Thinking, Fast and Slow')?.goalId === goal.id, 'the Add task row under a goal adds the task to that goal');
  await page.keyboard.press('Escape');

  // Notes: one picker connects any number of projects, goals and tasks (since 2.0.0).
  await page.goto(`${ORBIT}#/notes`);
  await page.getByRole('button', { name: 'New note' }).first().click();
  const connect = page.getByRole('button', { name: /^Connect note to/ });
  const find = page.getByPlaceholder(/^Connect project, goal/);
  await connect.click();
  await find.fill('Thinking, Fast');
  await page.getByRole('button', { name: /^Thinking, Fast and Slow/ }).last().click();
  await page.waitForTimeout(900);
  let note = (await idb(page, 'notes')).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const thinking = (await idb(page, 'tasks')).find((t) => t.title === 'Thinking, Fast and Slow');
  check(note.taskId === thinking.id && note.type === 'task', 'a note links to a goal\'s task from the picker');
  await find.fill(goal.title);
  await page.getByRole('button', { name: goal.title }).last().click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Unlink Thinking, Fast and Slow' }).click();
  await page.waitForTimeout(900);
  note = (await idb(page, 'notes')).find((n) => n.id === note.id);
  check(note.type === 'goal' && note.goalId === goal.id && !note.taskId, 'a note can be about a goal');

  const proj = (await idb(page, 'projects')).find((x) => x.startDate && x.endDate && x.status !== 'completed');
  await page.goto(`${ORBIT}#/projects/${proj.id}`);
  const projBar = page.getByPlaceholder(/Add a task to/);
  await projBar.fill('Inherits the project dates');
  await projBar.press('Enter');
  await projBar.fill('Has its own date fri');
  await projBar.press('Enter');
  await page.waitForTimeout(400);
  let inh = (await idb(page, 'tasks')).find((t) => t.title === 'Inherits the project dates');
  const own = (await idb(page, 'tasks')).find((t) => t.title === 'Has its own date');
  check(inh?.startDate === proj.startDate && inh?.dueDate === proj.endDate, 'a new project task starts with the project dates');
  await page.getByRole('button', { name: 'Edit', exact: true }).first().click();
  const newEnd = new Date(Date.parse(proj.endDate) + 14 * 86400000).toISOString().slice(0, 10);
  await page.getByLabel('End date').fill(newEnd);
  await page.getByRole('button', { name: /^Save/ }).click();
  await page.waitForTimeout(500);
  inh = (await idb(page, 'tasks')).find((t) => t.title === 'Inherits the project dates');
  const own2 = (await idb(page, 'tasks')).find((t) => t.title === 'Has its own date');
  check(inh?.dueDate === newEnd, 'moving the project end moves tasks still on its dates');
  check(own2?.dueDate === own?.dueDate, 'tasks with their own dates stay put');

  // Switching Team mode off hides it again and keeps the data.
  await page.goto(`${ORBIT}#/settings`);
  await page.getByLabel('Use Team mode', { exact: true }).click();
  check((await page.locator('nav[aria-label="Pages"]').getByText('Team', { exact: true }).count()) === 0, 'Team mode off: Team leaves the menu');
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
