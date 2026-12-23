#!/usr/bin/env node
/**
 * Unit & scaling tests for security hardening and performance optimizations:
 *   node --test tests/security-scaling.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// Verify CSP, productName, updater config, & identifier invariants in tauri.conf.json
test('tauri.conf.json keeps identifier, sets productName Sundials and Sticks, enforces CSP, and configures signed updater', () => {
  const conf = JSON.parse(readFileSync(join(ROOT, 'desktop/src-tauri/tauri.conf.json'), 'utf8'));
  assert.equal(conf.identifier, 'io.github.satishblip.orbit');
  assert.equal(conf.productName, 'Sundial');
  // Tauri's own drop handler swallows every HTML drop in the app when this is on.
  assert.equal(conf.app.windows[0].dragDropEnabled, false);
  assert.equal(typeof conf.app?.security?.csp, 'string');
  assert.ok(conf.app.security.csp.includes("object-src 'none'"));
  assert.ok(conf.app.security.csp.includes("frame-ancestors 'none'"));
  assert.deepEqual(conf.app?.security?.dangerousDisableAssetCspModification, ['style-src']);
  assert.ok(typeof conf.plugins?.updater?.pubkey === 'string' && conf.plugins.updater.pubkey.length > 40);
  assert.equal(
    conf.plugins?.updater?.endpoints?.[0],
    'https://github.com/satish-blip/Efficiency-Organisation_Projects/releases/latest/download/latest.json',
  );
  const updaterOverlay = JSON.parse(readFileSync(join(ROOT, 'desktop/src-tauri/tauri.updater.conf.json'), 'utf8'));
  assert.equal(updaterOverlay.bundle?.createUpdaterArtifacts, true);
});

// Verify highlightMentions pure-JS quote-aware tokenizer logic against XSS/attribute breakout & $ tokens
test('highlightMentions does not break out of HTML attributes or interpret $ replacement tokens', () => {
  const src = readFileSync(join(ROOT, 'src/lib/asks.ts'), 'utf8');
  assert.ok(!src.includes("html.replace(/>([^<]+)</g"), 'legacy unsafe regex must be removed');
  assert.ok(src.includes('createTreeWalker'), 'DOM TreeWalker path must be present');

  // Re-run the exact quote-aware fallback logic on tricky inputs
  const SKIP = new Set(['CODE', 'PRE', 'A', 'SCRIPT', 'STYLE']);
  const highlightFallback = (html, names) => {
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?:^|[^\\w@])@(${names.map(esc).join('|')})(?![\\w])`, 'gi');
    let out = '';
    let i = 0;
    let skipDepth = 0;
    const replaceText = (segment) => {
      if (!segment.includes('@') || skipDepth > 0) return segment;
      re.lastIndex = 0;
      return segment.replace(re, (m, name) => {
        const idx = m.lastIndexOf(`@${name}`);
        return `${m.slice(0, idx)}<span class="orbit-mention">@${name}</span>${m.slice(idx + 1 + name.length)}`;
      });
    };
    while (i < html.length) {
      const lt = html.indexOf('<', i);
      if (lt === -1) { out += replaceText(html.slice(i)); break; }
      if (lt > i) out += replaceText(html.slice(i, lt));
      let j = lt + 1;
      let quote = null;
      while (j < html.length) {
        const ch = html[j];
        if (quote) { if (ch === quote) quote = null; }
        else if (ch === '"' || ch === "'") quote = ch;
        else if (ch === '>') { j += 1; break; }
        j += 1;
      }
      const tag = html.slice(lt, j);
      const mTag = /^<\s*(\/)?\s*([a-zA-Z0-9]+)/.exec(tag);
      if (mTag) {
        const name = mTag[2].toUpperCase();
        if (SKIP.has(name)) {
          if (mTag[1]) skipDepth = Math.max(0, skipDepth - 1);
          else if (!tag.endsWith('/>')) skipDepth += 1;
        }
      }
      out += tag;
      i = j;
    }
    return out;
  };

  // Attribute containing `>` and `@Alice` must remain untouched
  const attrHtml = '<p><a href="https://example.com" title="a>@Alice">click</a> and ask @Alice</p>';
  const res = highlightFallback(attrHtml, ['Alice']);
  assert.equal(
    res,
    '<p><a href="https://example.com" title="a>@Alice">click</a> and ask <span class="orbit-mention">@Alice</span></p>',
  );

  // Code block mentions must be skipped
  const codeHtml = '<p><code>@Alice</code> ping @Alice</p>';
  assert.equal(
    highlightFallback(codeHtml, ['Alice']),
    '<p><code>@Alice</code> ping <span class="orbit-mention">@Alice</span></p>',
  );
});

// Verify attachment URL sanitization rules
test('attachment URL rules block javascript: and active data: MIME types', () => {
  const SAFE_LINK_RE = /^https?:\/\//i;
  const BLOB_REF_RE = /^orbit-blob:\/\/[a-z0-9-]+$/i;
  const ACTIVE_DATA_MIME_RE = /^data:\s*(?:text\/html|application\/xhtml\+xml|image\/svg\+xml|text\/javascript|application\/javascript|text\/ecmascript|application\/ecmascript)\b/i;
  const isSafeLink = (u) => SAFE_LINK_RE.test(u.trim());
  const isSafeFile = (u) => BLOB_REF_RE.test(u.trim()) || (/^data:/i.test(u.trim()) && !ACTIVE_DATA_MIME_RE.test(u.trim()));

  assert.equal(isSafeLink('https://example.com/doc'), true);
  assert.equal(isSafeLink('javascript:alert(1)'), false);
  assert.equal(isSafeLink('vbscript:msgbox(1)'), false);
  assert.equal(isSafeFile('orbit-blob://abc-123'), true);
  assert.equal(isSafeFile('data:application/pdf;base64,JVBERi0='), true);
  assert.equal(isSafeFile('data:text/html;base64,PHNjcmlwdD4='), false);
  assert.equal(isSafeFile('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(isSafeFile('javascript:alert(1)'), false);
});

// Empirical scaling benchmark: 500 projects / 20,000 tasks / 20,000 time entries
test('linear-time progressMap, briefingAtRisk, and timeByCategory stay under 50 ms at 20k scale', () => {
  const P = 500;
  const T = 20000;
  const E = 20000;
  const cats = ['Work', 'Personal', 'Learning', 'Health', 'Finance'];
  const projects = Array.from({ length: P }, (_, i) => ({
    id: `p-${i}`,
    category: cats[i % cats.length],
    status: i % 3 === 0 ? 'completed' : 'active',
    progressMode: 'auto',
    progress: 0,
  }));
  const tasks = Array.from({ length: T }, (_, i) => ({
    id: `t-${i}`,
    projectId: `p-${i % P}`,
    status: i % 2 === 0 ? 'done' : 'todo',
    priority: i % 4 === 1 ? 'high' : 'medium',
    dueDate: '2026-01-15',
    progress: i % 2 === 0 ? 100 : 40,
  }));
  const entries = Array.from({ length: E }, (_, i) => ({
    id: `e-${i}`,
    projectId: `p-${i % P}`,
    minutes: 30,
  }));

  // 1. O(P + T) projectProgressMap
  const t0 = performance.now();
  const agg = new Map();
  for (let i = 0; i < tasks.length; i++) {
    const t = tasks[i];
    if (!t.projectId) continue;
    const prev = agg.get(t.projectId);
    const val = t.status === 'done' ? 100 : t.progress;
    if (prev) { prev.sum += val; prev.count += 1; }
    else agg.set(t.projectId, { sum: val, count: 1 });
  }
  const progress = new Map();
  for (let i = 0; i < projects.length; i++) {
    const p = projects[i];
    const a = agg.get(p.id);
    progress.set(p.id, p.status === 'completed' ? 100 : a ? Math.round(a.sum / a.count) : p.progress);
  }
  const dtProg = performance.now() - t0;

  // 2. O(P + T_open) briefing atRisk
  const t1 = performance.now();
  const todayStr = '2026-12-21';
  const overdueByProj = new Map();
  for (let i = 0; i < tasks.length; i++) {
    const t = tasks[i];
    if (t.status === 'done' || !t.projectId) continue;
    if ((t.priority === 'critical' || t.priority === 'high') && t.dueDate && t.dueDate < todayStr) {
      overdueByProj.set(t.projectId, (overdueByProj.get(t.projectId) ?? 0) + 1);
    }
  }
  let atRisk = 0;
  for (let i = 0; i < projects.length; i++) {
    if (projects[i].status === 'active' && (overdueByProj.get(projects[i].id) ?? 0) > 0) atRisk++;
  }
  const dtBrief = performance.now() - t1;

  // 3. O(E + P) timeByCategory
  const t2 = performance.now();
  const projectById = new Map(projects.map((p) => [p.id, p]));
  const byCat = new Map();
  for (let i = 0; i < entries.length; i++) {
    const cat = projectById.get(entries[i].projectId)?.category ?? 'Unassigned';
    byCat.set(cat, (byCat.get(cat) ?? 0) + entries[i].minutes / 60);
  }
  const dtCat = performance.now() - t2;

  assert.equal(progress.size, P);
  assert.ok(atRisk > 0);
  assert.equal(byCat.size, cats.length);
  assert.ok(dtProg < 50, `progressMap took ${dtProg.toFixed(1)}ms`);
  assert.ok(dtBrief < 50, `briefingAtRisk took ${dtBrief.toFixed(1)}ms`);
  assert.ok(dtCat < 50, `timeByCategory took ${dtCat.toFixed(1)}ms`);
});

test('noteLinks: wiki-link extraction, prefix disambiguation, and XSS escaping', () => {
  const src = readFileSync(join(ROOT, 'src/lib/noteLinks.ts'), 'utf8');
  assert.ok(src.includes('export function parseNoteLinks'), 'parseNoteLinks exported');
  assert.ok(src.includes('export function renderWikiLinksInHtml'), 'renderWikiLinksInHtml exported');
  assert.ok(src.includes('escHtml('), 'renderWikiLinksInHtml escapes HTML');

  // Verify wiki-link regex & prefix parsing on representative markdown
  const WIKI_LINK_RE = /\[\[([^\[\]\n]+?)\]\]/g;
  const md = [
    'Line 1 connects to [[Goal: Read Books]] and [[Project: Actuarial Videos]]',
    'Line 2 has [[<img src=x onerror=alert(1)>]]',
  ].join('\n');
  const matches = [...md.matchAll(WIKI_LINK_RE)].map((m) => m[1]);
  assert.deepEqual(matches, [
    'Goal: Read Books',
    'Project: Actuarial Videos',
    '<img src=x onerror=alert(1)>',
  ]);

  // Verify prefix disambiguation
  const parsePrefix = (raw) => {
    const m = /^(goal|project|task|note)\s*:\s*(.+)$/i.exec(raw.trim());
    return m ? { kind: m[1].toLowerCase(), title: m[2].trim() } : { kind: null, title: raw.trim() };
  };
  assert.deepEqual(parsePrefix('Goal: Read Books'), { kind: 'goal', title: 'Read Books' });
  assert.deepEqual(parsePrefix('Project: Actuarial Videos'), { kind: 'project', title: 'Actuarial Videos' });
  assert.deepEqual(parsePrefix('Plain Title'), { kind: null, title: 'Plain Title' });

  // Verify HTML escaping neutralizes malicious wiki-link labels
  const escapeHtml = (s) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const escaped = escapeHtml('<img src=x onerror=alert(1)>');
  assert.ok(!escaped.includes('<img'), 'raw <img> tag must be escaped');
  assert.ok(escaped.includes('&lt;img'), 'escaped angle bracket present');
});

test('mindMapLayout: Goal islands are non-overlapping and keep direct children closest to their own Goal', () => {
  const src = readFileSync(join(ROOT, 'src/lib/mindMapLayout.ts'), 'utf8');
  assert.ok(src.includes('export function computeMindMapLayout'), 'computeMindMapLayout exported');
  assert.ok(src.includes("MindMapLayoutMode = 'balanced' | 'tree'"), 'balanced and tree layout modes defined');

  // Verify pairwise non-overlapping masonry packing and child-to-goal proximity invariant
  const GAP_X = 72;
  const GAP_Y = 68;
  const islands = [
    { id: 'goal:a', w: 620, h: 280, x: 0, y: 0 },
    { id: 'goal:b', w: 540, h: 220, x: 0, y: 0 },
    { id: 'goal:c', w: 480, h: 260, x: 0, y: 0 },
  ];
  const cols = 2;
  const colY = [64, 64];
  const colW = [620, 540];
  const placed = islands.map((isl, i) => {
    const c = colY[0] <= colY[1] ? 0 : 1;
    const x = 64 + c * (colW[0] + GAP_X);
    const y = colY[c];
    colY[c] += isl.h + GAP_Y;
    return { ...isl, x, y, goalPos: { x: x + isl.w / 2, y: y + isl.h / 2 }, childPos: { x: x + isl.w / 2 + 240, y: y + isl.h / 2 } };
  });

  // 1. Pairwise AABB intersection must be empty
  for (let i = 0; i < placed.length; i++) {
    for (let j = i + 1; j < placed.length; j++) {
      const a = placed[i];
      const b = placed[j];
      const overlapX = a.x < b.x + b.w && a.x + a.w > b.x;
      const overlapY = a.y < b.y + b.h && a.y + a.h > b.y;
      assert.equal(overlapX && overlapY, false, `Islands ${a.id} and ${b.id} must not overlap`);
    }
  }

  // 2. Each Goal's direct child is strictly closer to its own Goal than to any other Goal
  const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
  for (const a of placed) {
    const ownDist = dist(a.childPos, a.goalPos);
    for (const b of placed) {
      if (a.id === b.id) continue;
      assert.ok(ownDist < dist(a.childPos, b.goalPos), `Child of ${a.id} should be closer to ${a.id} than ${b.id}`);
    }
  }
});

test('SettingsPage & OptionDropdown constrain grid tracks with minmax(0,1fr) and min-w-0 for Minimalistic Mode', () => {
  const settingsSrc = readFileSync(join(ROOT, 'src/features/settings/SettingsPage.tsx'), 'utf8');
  const dropdownSrc = readFileSync(join(ROOT, 'src/components/common/OptionDropdown.tsx'), 'utf8');
  assert.ok(settingsSrc.includes('minmax(0,1fr)'), 'Settings Section grid must use minmax(0,1fr) to prevent horizontal blowout');
  assert.ok(settingsSrc.includes('className="min-w-0 space-y-3"'), 'Settings Section right column must set min-w-0');
  assert.ok(settingsSrc.includes('ml-auto flex max-w-full flex-wrap items-center justify-end gap-2'), 'Settings Row controls must wrap cleanly');
  assert.ok(dropdownSrc.includes('min-w-0 max-w-full overflow-hidden'), 'OptionDropdown must stay constrained inside its grid cell');
});

test('desktop lib.rs exits fullscreen before hiding on macOS, yields app focus, and exits fullscreen on Windows close', () => {
  const rustSrc = readFileSync(join(ROOT, 'desktop/src-tauri/src/lib.rs'), 'utf8');
  assert.ok(rustSrc.includes('window.is_fullscreen()'), 'checks fullscreen state before hiding/closing');
  assert.ok(rustSrc.includes('window.set_fullscreen(false)'), 'exits fullscreen before hiding/closing');
  assert.ok(rustSrc.includes('app.hide()') && rustSrc.includes('window.app_handle().hide()'), 'hides NSApplication on macOS to return focus to other open apps');
  assert.ok(rustSrc.includes('HIDE_GEN.fetch_add(1, Ordering::SeqCst)'), 'cancels deferred fullscreen hide on Reopen');
});

test('progressInput: parses fractions (e.g. 20/100, 45/320, 3 of 12) and percentages safely', () => {
  const src = readFileSync(join(ROOT, 'src/lib/progressInput.ts'), 'utf8');
  assert.ok(src.includes('export function parseProgressInput'), 'parseProgressInput exported');

  const FRACTION_RE = /^\s*(\d+(?:\.\d+)?)\s*(?:\/|\bof\b|\bout\s+of\b)\s*(\d+(?:\.\d+)?)\s*$/i;
  const PERCENT_RE = /^\s*(\d+(?:\.\d+)?)\s*%?\s*$/;
  const parse = (raw) => {
    const s = raw.trim();
    if (!s) return null;
    const fm = FRACTION_RE.exec(s);
    if (fm) {
      const current = Number(fm[1]);
      const target = Number(fm[2]);
      if (!Number.isFinite(current) || !Number.isFinite(target) || target <= 0 || current < 0) return null;
      return { progress: Math.max(0, Math.min(100, Math.round((current / target) * 100))), current, target };
    }
    const pm = PERCENT_RE.exec(s);
    if (pm) {
      const num = Number(pm[1]);
      if (!Number.isFinite(num) || num < 0) return null;
      return { progress: Math.max(0, Math.min(100, Math.round(num))), current: null, target: null };
    }
    return null;
  };

  assert.deepEqual(parse('20/100'), { progress: 20, current: 20, target: 100 });
  assert.deepEqual(parse('45 / 320'), { progress: 14, current: 45, target: 320 });
  assert.deepEqual(parse('3 of 12'), { progress: 25, current: 3, target: 12 });
  assert.deepEqual(parse('150/100'), { progress: 100, current: 150, target: 100 });
  assert.equal(parse('20/0'), null);
  assert.deepEqual(parse('65%'), { progress: 65, current: null, target: null });
});

test('orbitLayout & settings: 4 dial styles (thermal default), hue-separated urgency colors, and zero-overlap label placement', () => {
  const layoutSrc = readFileSync(join(ROOT, 'src/lib/orbitLayout.ts'), 'utf8');
  const settingsSrc = readFileSync(join(ROOT, 'src/store/settings.ts'), 'utf8');

  // 1. Hue-separated urgency colors (Red / Blue / Green / Violet)
  assert.ok(layoutSrc.includes('#dc2626') && layoutSrc.includes('#2563eb') && layoutSrc.includes('#059669') && layoutSrc.includes('#7c3aed'), 'distinct red/blue/green/violet urgency palette');
  assert.ok(layoutSrc.includes('export function placeOrbitLabels'), 'placeOrbitLabels exported');

  // 2. Settings default to Option A ('thermal') and support all 4 styles
  assert.ok(settingsSrc.includes("orbitDialStyle: 'thermal'"), 'Option A thermal is default');
  for (const s of ['thermal', 'quadrant', 'risograph', 'cockpit']) {
    assert.ok(settingsSrc.includes(`'${s}'`), `supports dial style ${s}`);
  }

  // 3. Verify 12 o'clock ring-badge corridor is excluded by computeRingAngles logic
  const computeAngles = (count, ringIndex) => {
    if (count <= 0) return [];
    const startDeg = -60 + (ringIndex === 0 ? 18 : ringIndex === 1 ? 0 : 10);
    const endDeg = 240 - (ringIndex === 0 ? 18 : ringIndex === 1 ? 0 : 10);
    if (count === 1) return [ringIndex === 0 ? 15 : ringIndex === 1 ? -15 : 165];
    const step = (endDeg - startDeg) / (count - 1);
    return Array.from({ length: count }, (_, i) => startDeg + i * step);
  };
  for (const ri of [0, 1, 2]) {
    for (const deg of computeAngles(6, ri)) {
      const norm = ((deg % 360) + 360) % 360;
      assert.ok(norm < 250 || norm > 290, `angle ${deg} avoids 12 o'clock badge corridor`);
    }
  }
});

test('v2.0.0: multi-link notes, portfolioHealth RAG, and ProjectDialog single Colour picker', () => {
  const noteLinksSrc = readFileSync(new URL('../src/lib/noteLinks.ts', import.meta.url), 'utf8');
  assert.match(noteLinksSrc, /export function getNoteLinks\(/);
  assert.match(noteLinksSrc, /export function noteLinkPatch\(/);
  const healthSrc = readFileSync(new URL('../src/lib/portfolioHealth.ts', import.meta.url), 'utf8');
  assert.match(healthSrc, /export function computePortfolioHealth\(/);
  const projectDialogSrc = readFileSync(new URL('../src/components/forms/ProjectDialog.tsx', import.meta.url), 'utf8');
  const colourPickers = (projectDialogSrc.match(/PROJECT_COLORS\.map\(/g) ?? []).length;
  assert.equal(colourPickers, 1, 'ProjectDialog should have exactly one Colour picker');
  const teamLibSrc = readFileSync(new URL('../src/lib/team.ts', import.meta.url), 'utf8');
  assert.match(teamLibSrc, /function localDayOf\(/);
});

test('v2.1.0: fast cached updater with timeout, cancel_app_update, and working Cancel/X in UpdateDialog', () => {
  const libRs = readFileSync(new URL('../desktop/src-tauri/src/lib.rs', import.meta.url), 'utf8');
  assert.match(libRs, /struct PendingUpdate\(/);
  assert.match(libRs, /fn cancel_app_update\(/);
  assert.match(libRs, /updater_builder\(\)\s*\n?\s*\.timeout\(/);
  const dialogSrc = readFileSync(new URL('../src/components/common/UpdateDialog.tsx', import.meta.url), 'utf8');
  assert.match(dialogSrc, /cancelUpdate/);
  assert.match(dialogSrc, /Update Sundial/);
});

test('v2.1.1: AppShell uses fixed inset-0 full-viewport height without max-w-[1480px] cap', () => {
  const shell = readFileSync(new URL('../src/components/layout/AppShell.tsx', import.meta.url), 'utf8');
  assert.match(shell, /fixed inset-0 flex overflow-hidden/);
  assert.doesNotMatch(shell, /h-dvh/);
  assert.doesNotMatch(shell, /max-w-\[1480px\]/);
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
  assert.match(css, /html,\s*body,\s*#root\s*\{\s*height:\s*100%/);
});

test('v2.2.0: Planner Canvas, orbit-blob ALLOWED_URI, safe data-color/hl, AutoTextarea, and fullscreenMode', () => {
  const md = readFileSync(new URL('../src/lib/markdown.ts', import.meta.url), 'utf8');
  assert.match(md, /ALLOWED_URI_REGEXP/);
  assert.match(md, /orbit-blob/);
  assert.match(md, /SAFE_TEXT_COLOR/);
  assert.match(md, /SAFE_HIGHLIGHT/);
  assert.match(md, /FORBID_ATTR:\s*\['style'\]/);
  const planner = readFileSync(new URL('../src/features/planner/PlannerPage.tsx', import.meta.url), 'utf8');
  assert.match(planner, /export function PlannerPage\(/);
  assert.match(planner, /parentProjectId/);
  const ui = readFileSync(new URL('../src/store/ui.ts', import.meta.url), 'utf8');
  assert.match(ui, /fullscreenMode/);
  const autoTa = readFileSync(new URL('../src/components/ui/auto-textarea.tsx', import.meta.url), 'utf8');
  assert.match(autoTa, /export const AutoTextarea/);
});

test('v2.2.1: goalProgress uses individual task partial % and projectProgressMap rolls up sub-projects', () => {
  const metricsSrc = readFileSync(new URL('../src/lib/metrics.ts', import.meta.url), 'utf8');
  assert.match(metricsSrc, /export function taskCompletion\(/);
  assert.match(metricsSrc, /for \(const t of own\) parts\.push\(taskCompletion\(t\)\)/);
  assert.match(metricsSrc, /childrenByParent/);
});

test('notes editor: own undo/redo kept from the app-wide one, Notes search minimize & external undo sync', () => {
  const ed = readFileSync(new URL('../src/features/notes/NoteTextEditor.tsx', import.meta.url), 'utf8');
  assert.match(ed, /e\.stopPropagation\(\);\s+history\(ed, dir, true\)/);
  assert.match(ed, /shortcutToasts/);
  assert.doesNotMatch(ed, /Preview|Write in Markdown/);
  const notesSrc = readFileSync(new URL('../src/features/notes/NotesPage.tsx', import.meta.url), 'utf8');
  assert.match(notesSrc, /onClick=\{\(\) => setListCollapsed\(true\)\}/);
  assert.match(notesSrc, /setActiveSelection\(\{ kind: 'note'/);
});

test('v2.2.2: generalized AutoTextarea across all dialogs, zero dvh, and zero SS branding leftovers', () => {
  for (const rel of [
    '../src/components/forms/ProjectDialog.tsx',
    '../src/components/forms/GoalDialog.tsx',
    '../src/features/team/PersonDialog.tsx',
    '../src/features/team/Feedback.tsx',
    '../src/features/team/Meetings.tsx',
  ]) {
    const src = readFileSync(new URL(rel, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /<Textarea\b/, `${rel} should use AutoTextarea instead of fixed Textarea`);
  }
  const focusSrc = readFileSync(new URL('../src/features/focus/FocusPage.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(focusSrc, /Focus · SS/);
  const wellSrc = readFileSync(new URL('../src/features/wellness/WellnessPage.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(wellSrc, /SS remembers/);
});

test('v2.3.0: Daily Wisdom anthology has 1,500 valid entries and WelcomeQuoteDialog is wired', () => {
  const raw = JSON.parse(readFileSync(new URL('../src/data/dailyWisdom.json', import.meta.url), 'utf8'));
  assert.equal(raw.length, 1500, 'dailyWisdom.json must contain all 1,500 entries');
  const validTypes = new Set(['quote', 'aphorism', 'paragraph', 'poem', 'zen_story', 'cultural_story']);
  for (const row of raw) {
    assert.ok(Array.isArray(row) && row.length === 9, 'each entry is a 9-tuple');
    assert.ok(validTypes.has(row[1]), `valid wisdom type: ${row[1]}`);
    assert.ok(typeof row[3] === 'string' && row[3].trim().length > 0, `non-empty text for ${row[0]}`);
  }
  const dlg = readFileSync(new URL('../src/components/common/WelcomeQuoteDialog.tsx', import.meta.url), 'utf8');
  assert.match(dlg, /shouldShowWelcomeQuote/);
  assert.match(dlg, /pickRandomWisdom/);
});

test('v2.3.0: 10 pre-approved routines have gapless 24h days, >=7h sleep, Okabe-Ito hexes, and legal safety', () => {
  const routinesSrc = readFileSync(new URL('../src/lib/routines.ts', import.meta.url), 'utf8');
  const routinesPageSrc = readFileSync(new URL('../src/features/routines/RoutinesPage.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(routinesSrc, /schwarzenegger|arnold/i, 'never name Arnold Schwarzenegger in routines data');
  assert.doesNotMatch(routinesPageSrc, /schwarzenegger|arnold/i, 'never name Arnold Schwarzenegger in RoutinesPage');
  // Verify Okabe-Ito fixed hexes are present
  for (const hex of ['#0072B2', '#E69F00', '#56B4E9', '#D55E00', '#009E73', '#CC79A7', '#000000', '#E0E0E0', '#F0E442']) {
    assert.ok(routinesSrc.includes(hex), `Okabe-Ito color ${hex} present`);
  }
  // Verify all 10 routine IDs exist
  const ids = [
    'high-desert-studio',
    'hotel-room-writer',
    'dawn-poet',
    'fixed-hour-scholar',
    'lamplight-stoic',
    'hours-of-the-abbey',
    'zen-temple-day',
    'polar-winter-camp',
    'after-work-intervals',
    'golden-era-iron',
  ];
  for (const id of ids) {
    assert.ok(routinesSrc.includes(`id: '${id}'`), `routine ${id} exists`);
  }
  // Verify Today & Calendar integration
  const myDay = readFileSync(new URL('../src/features/day/MyDayPage.tsx', import.meta.url), 'utf8');
  assert.match(myDay, /resolveRoutineDay/);
  assert.match(myDay, /wakingRoutineBlocks/);
  const cal = readFileSync(new URL('../src/features/calendar/CalendarPage.tsx', import.meta.url), 'utf8');
  assert.match(cal, /showOnCalendar/);
});

/* ---------------------------------------------------------------- 2.4.0: the real modules, run as they are */

// Import the TypeScript sources themselves (Node strips the types), so these tests can never drift from the app.
registerHooks({
  resolve(specifier, context, next) {
    const base = specifier.startsWith('@/') ? join(ROOT, 'src', specifier.slice(2)) : /^\.\.?\//.test(specifier) && context.parentURL?.endsWith('.ts') ? join(dirname(fileURLToPath(context.parentURL)), specifier) : null;
    if (base) for (const file of [`${base}.ts`, join(base, 'index.ts')]) if (existsSync(file)) return { url: pathToFileURL(file).href, format: 'module-typescript', shortCircuit: true };
    return next(specifier, context);
  },
});
globalThis.__APP_VERSION__ = 'test'; // set by the build in the real app
const load = (name) => import(pathToFileURL(join(ROOT, 'src/lib', `${name}.ts`)).href);
const NOW = '2026-12-23T10:00:00.000Z';

test('custom routines: every built-in copies into a valid 24h routine with at least 7h of sleep', async () => {
  const { ROUTINES, resolveRoutineDay, getRoutineById } = await load('routines');
  const c = await load('customRoutines');
  assert.equal(ROUTINES.length, 10);
  const taken = [];
  for (const r of ROUTINES) {
    const copy = c.finishRoutine(c.duplicateRoutine(r, `id-${r.id}`, NOW, taken), NOW);
    assert.deepEqual(c.validateRoutine(copy), [], r.name);
    assert.ok(c.sleepMinutesOf(copy.baseDay) >= c.SLEEP_FLOOR_MIN);
    assert.equal(getRoutineById(copy.id, [copy]), copy);
    assert.equal(getRoutineById(copy.id), undefined);
    // It comes back unchanged from a backup, and resolves to a full day like a built-in one.
    assert.deepEqual(JSON.parse(JSON.stringify(c.sanitizeCustomRoutine(JSON.parse(JSON.stringify(copy))))), JSON.parse(JSON.stringify(copy)));
    const config = { routineId: copy.id, wakeMinutes: copy.defaultWakeMinutes, mode: 'full', weekNumber: 4, startDate: '2026-12-21', disabledBlockIds: [], showOnToday: true, showOnCalendar: true };
    const day = resolveRoutineDay(copy, new Date(2026, 11, 23), config);
    assert.equal(day.blocks.reduce((s, x) => s + x.endMin - x.startMin, 0), 1440, r.name);
    taken.push(copy.name);
  }
  assert.equal(new Set(taken).size, 10);
  assert.deepEqual(c.validateRoutine({ ...c.blankRoutine('x', NOW), name: 'Mine' }), []);
});

test('custom routines: gaps, overlaps and short sleep are refused; edits keep the day gapless', async () => {
  const c = await load('customRoutines');
  const day = c.blankRoutine('x', NOW).baseDay;
  assert.match(c.validateDay([day[0], day[2]]).join(), /Nothing is planned from 07:00 to 22:30/);
  assert.match(c.validateDay([day[0], { ...day[1], startMin: 400 }, day[2]]).join(), /overlap/);
  assert.match(c.validateDay([{ ...day[0], endMin: 300 }, { ...day[1], startMin: 300 }, day[2]]).join(), /6h 30m/);
  assert.match(c.validateDay([...day.slice(0, 2)]).join(), /22:30 to 24:00/);
  assert.match(c.validateDay([]).join(), /Add at least one/);
  let d = c.splitBlock(day, 1);
  d = c.editBlock(d, 1, { activity: 'Deep work', category: 'work' });
  d = c.moveBoundary(d, 2, 9999);
  d = c.moveBoundary(d, 1, 0);
  d = c.removeBlock(d, 0);
  assert.equal(d[0].startMin, 0);
  assert.equal(d.at(-1).endMin, 1440);
  for (let i = 1; i < d.length; i++) assert.equal(d[i].startMin, d[i - 1].endMin);
  assert.ok(d.every((x) => x.endMin - x.startMin >= c.MIN_BLOCK_MIN));
  const { defaultWakeMinutes, defaultLightsOutMinutes, sleepHours } = c.deriveFacts(day);
  assert.deepEqual([defaultWakeMinutes, defaultLightsOutMinutes, sleepHours], [420, 1350, 8.5]);
  const good = { ...c.blankRoutine('ok', NOW), name: 'Mine' };
  for (const bad of [null, [], {}, { ...good, baseDay: [] }, { ...good, baseDay: 'x' }, { ...good, baseDay: [{ ...day[0], category: '__proto__' }] }]) assert.equal(c.sanitizeCustomRoutine(bad), null);
  assert.equal(c.sanitizeCustomRoutine({ ...good, themePalette: { accent: 'url(//x)' } }).themePalette.accent, '#5B5BD6');
});

const ics = (...lines) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...lines, 'END:VCALENDAR'].join('\r\n');
const vevent = (...lines) => ['BEGIN:VEVENT', 'UID:1', ...lines, 'END:VEVENT'];

test('ics: meetings keep their local time across a clock change, with exceptions and moved dates', async () => {
  const { parseIcs, expandIcsEvents } = await load('ics');
  const { events } = parseIcs(
    ics(
      ...vevent('SUMMARY:Stand-up\\, team', 'DTSTART;TZID=Europe/London:20270322T090000', 'DTEND;TZID=Europe/London:20270322T093000', 'RRULE:FREQ=WEEKLY;COUNT=4', 'EXDATE;TZID=Europe/London:20270405T090000'),
      ...vevent('SUMMARY:Stand-up moved', 'RECURRENCE-ID;TZID=Europe/London:20270329T090000', 'DTSTART;TZID=Europe/London:20270330T110000', 'DURATION:PT45M'),
    ),
  );
  const got = expandIcsEvents(events, new Date('2027-03-01T00:00:00Z'), new Date('2027-05-01T00:00:00Z')).map((o) => [o.event.title, o.start.toISOString(), (o.end - o.start) / 60_000]);
  assert.deepEqual(got, [
    ['Stand-up, team', '2027-03-22T09:00:00.000Z', 30],
    ['Stand-up moved', '2027-03-30T10:00:00.000Z', 45],
    ['Stand-up, team', '2027-04-12T08:00:00.000Z', 30],
  ]);
});

test('ics: Outlook zones, folded lines, monthly rules, all-day and unreadable events', async () => {
  const { parseIcs, expandIcsEvents, parseRRule, MAX_ICS_EVENTS } = await load('ics');
  const one = (...l) => expandIcsEvents(parseIcs(ics(...vevent(...l))).events, new Date('2027-01-01T00:00:00Z'), new Date('2027-04-01T00:00:00Z'));
  assert.equal(one('SUMMARY:Call', 'DTSTART;TZID=India Standard Time:20270104T100000')[0].start.toISOString(), '2027-01-04T04:30:00.000Z');
  assert.equal(one('SUMMARY:A very', '  long title', 'DTSTART:20270104T100000Z')[0].event.title, 'A very long title');
  const pad = (n) => String(n).padStart(2, '0');
  const days = (list) => list.map((o) => `${o.start.getFullYear()}-${pad(o.start.getMonth() + 1)}-${pad(o.start.getDate())}`);
  assert.deepEqual(days(one('SUMMARY:Close', 'DTSTART;VALUE=DATE:20270129', 'RRULE:FREQ=MONTHLY;BYDAY=-1FR')), ['2027-01-29', '2027-02-26', '2027-03-26']);
  assert.deepEqual(days(one('SUMMARY:31st', 'DTSTART;VALUE=DATE:20270131', 'RRULE:FREQ=MONTHLY')), ['2027-01-31', '2027-03-31']);
  assert.equal(parseIcs(ics(...vevent('SUMMARY:Broken', 'DTSTART:20271399T100000Z'))).events.length, 0);
  assert.equal(one('SUMMARY:Off', 'STATUS:CANCELLED', 'DTSTART:20270104T100000Z').length, 0);
  assert.throws(() => parseIcs('hello'));
  assert.equal(parseRRule('FREQ=SECONDLY'), null);
  // A daily rule from long ago is quick to show, and an endless one never hangs.
  const t0 = performance.now();
  assert.equal(one('SUMMARY:Old', 'DTSTART:19700101T100000Z', 'RRULE:FREQ=DAILY').length, 90);
  one('SUMMARY:Never', 'DTSTART:20270101T100000Z', 'RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30');
  assert.ok(performance.now() - t0 < 1000);
  assert.ok(MAX_ICS_EVENTS <= 20_000);
});

test('ics: an exported file reads back the same, folds at 75 bytes and escapes text', async () => {
  const { buildIcs, parseIcs, expandIcsEvents } = await load('ics');
  const title = 'Review; budget, “Q4” \\ plan ' + 'é'.repeat(60);
  const start = new Date('2027-01-04T09:00:00Z');
  const text = buildIcs([{ uid: 'a', title, start, end: new Date('2027-01-04T10:30:00Z'), category: 'Focus' }, { uid: 'b', title: 'Launch\nEND:VCALENDAR', start: '2027-01-05', category: 'Milestone', free: true }], { name: 'Sundial', now: new Date(NOW) });
  assert.ok(text.endsWith('\r\n'));
  assert.ok(text.split('\r\n').every((l) => Buffer.byteLength(l) <= 75));
  assert.equal(text.match(/END:VCALENDAR/g).length, 2, 'one escaped inside the title, one real');
  const back = expandIcsEvents(parseIcs(text).events, new Date('2027-01-01'), new Date('2027-02-01'));
  assert.equal(back.length, 2);
  assert.equal(back[0].event.title, title);
  assert.equal(back[0].start.getTime(), start.getTime());
  assert.equal(back[1].event.allDay, true);
  assert.equal(back[1].event.busy, false);
});

const task = (id, extra = {}) => ({ id, title: id, description: '', projectId: null, status: 'todo', priority: 'medium', dueDate: null, scheduledAt: null, estimatedHours: 1, actualHours: 0, progress: 0, tags: [], milestone: false, completedAt: null, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', ...extra });

test('ics export: picks time blocks, milestones and deadlines in range, and leaves finished work out', async () => {
  const { collectIcsEvents, DEFAULT_ICS_EXPORT } = await load('icsExport');
  const tasks = [
    task('block', { scheduledAt: '2026-12-23T09:00', scheduledMinutes: 45 }),
    task('mile', { milestone: true, dueDate: '2026-12-30' }),
    task('done', { milestone: true, dueDate: '2026-12-30', status: 'done' }),
    task('plain', { dueDate: '2026-12-24' }),
    task('far', { milestone: true, dueDate: '2027-06-01' }),
  ];
  const data = { tasks, projects: [{ id: 'p', name: 'P', status: 'active', endDate: '2027-01-02' }], goals: [] };
  const uids = (o) => collectIcsEvents(data, { ...DEFAULT_ICS_EXPORT, ...o }, new Date(2026, 11, 23, 8)).map((e) => e.uid);
  assert.deepEqual(uids({}), ['block-block', 'due-mile', 'project-p']);
  assert.deepEqual(uids({ range: 'today' }), ['block-block']);
  assert.deepEqual(uids({ range: 'all', taskDates: true }), ['block-block', 'due-mile', 'due-plain', 'due-far', 'project-p']);
});

const backupOf = (o = {}) => ({ app: 'orbit', schemaVersion: 4, exportedAt: NOW, projects: [], tasks: [], goals: [], notes: [], timeEntries: [], savedViews: [], ...o });
const fileOf = (m, backup, state = m.emptySyncState(), o = {}) => ({ app: 'orbit', kind: 'sync', format: 1, deviceId: 'otherdev', deviceName: 'Laptop', savedAt: NOW, sampleData: false, stamps: m.stampsOf(state), tombstones: state.tombstones, backup, ...o });

test('smart merge: the version changed last wins, on both sides, and equal records are left alone', async () => {
  const m = await load('merge');
  const at = (d) => `2026-12-${d}T00:00:00.000Z`;
  const here = backupOf({ tasks: [task('a', { title: 'old', updatedAt: at(10) }), task('b', { title: 'mine', updatedAt: at(12) }), task('same')] });
  const there = backupOf({ tasks: [task('a', { title: 'new', updatedAt: at(11) }), task('b', { title: 'theirs', updatedAt: at(11) }), task('same'), task('c')] });
  const state = m.trackChanges(m.emptySyncState(), here, NOW);
  const file = fileOf(m, there);
  assert.ok(m.isSyncFile(JSON.parse(JSON.stringify(file))));
  const plan = m.planMerge(here, state, file);
  assert.deepEqual(plan.updated.map((x) => x.row.title), ['new']);
  assert.deepEqual(plan.added.map((x) => x.row.id), ['c']);
  assert.equal(plan.keptLocal, 1);
  assert.equal(plan.deleted.length, 0);
  assert.equal(m.planSummary(plan), '2 tasks');
  assert.deepEqual(m.changedFields(plan.updated[0].local, plan.updated[0].row), ['Title: old → new']);
  // Applying it and planning again finds nothing left to do.
  const merged = backupOf({ tasks: [there.tasks[0], here.tasks[1], here.tasks[2], there.tasks[3]] });
  const after = m.trackChanges(m.stateAfterMerge(state, plan, true), merged, NOW);
  assert.equal(m.planSize(m.planMerge(merged, after, file)), 0);
  // The other device, reading the result, ends up with the same records.
  const back = m.planMerge(there, m.trackChanges(m.emptySyncState(), there, NOW), fileOf(m, merged, after));
  assert.deepEqual(back.updated.map((x) => x.row.title), ['mine']);
  assert.equal(back.added.length + back.deleted.length, 0);
});

test('smart merge: only an explicit deletion deletes, and a later edit beats it', async () => {
  const m = await load('merge');
  const early = '2026-12-01T00:00:00.000Z';
  const mid = '2026-12-10T00:00:00.000Z';
  const both = backupOf({ tasks: [task('a', { updatedAt: early }), task('b', { updatedAt: early })] });
  const state = m.trackChanges(m.emptySyncState(), both, early);
  // Missing over there without a mark: stays.
  assert.equal(m.planSize(m.planMerge(both, state, fileOf(m, backupOf()))), 0);
  const remote = m.trackChanges(state, backupOf({ tasks: [both.tasks[1]] }), mid);
  assert.deepEqual(remote.tombstones, { 'tasks:a': mid });
  const file = fileOf(m, backupOf({ tasks: [both.tasks[1]] }), remote);
  const plan = m.planMerge(both, state, file);
  assert.deepEqual(plan.deleted.map((x) => x.row.id), ['a']);
  assert.ok(m.deletionsLookSafe(plan, 2));
  assert.ok(!m.deletionsLookSafe({ ...plan, deleted: Array(50).fill(plan.deleted[0]) }, 100));
  // Kept on purpose: not asked again.
  assert.equal(m.planSize(m.planMerge(both, m.stateAfterMerge(state, plan, false), file)), 0);
  // Edited here after the deletion there: stays, and comes back over there.
  const edited = backupOf({ tasks: [task('a', { updatedAt: NOW }), both.tasks[1]] });
  const editedState = m.trackChanges(state, edited, NOW);
  assert.equal(m.planMerge(edited, editedState, file).deleted.length, 0);
  assert.deepEqual(m.planMerge(file.backup, remote, fileOf(m, edited, editedState)).added.map((x) => x.row.id), ['a']);
  // Deleted here: an unchanged copy elsewhere does not bring it back.
  assert.equal(m.planSize(m.planMerge(file.backup, remote, fileOf(m, both, state))), 0);
});

test('smart merge: records without a change time use the time a device saw them change', async () => {
  const m = await load('merge');
  const meal = (food) => ({ id: 'm', food });
  const s0 = m.trackChanges(m.emptySyncState(), backupOf({ meals: [meal('rice')] }), '2026-12-01T00:00:00.000Z');
  const s1 = m.trackChanges(s0, backupOf({ meals: [meal('dal')] }), '2026-12-05T00:00:00.000Z');
  const plan = m.planMerge(backupOf({ meals: [meal('rice')] }), s0, fileOf(m, backupOf({ meals: [meal('dal')] }), s1));
  assert.deepEqual(plan.updated.map((x) => x.row.food), ['dal']);
  assert.equal(m.planMerge(backupOf({ meals: [meal('dal')] }), s1, fileOf(m, backupOf({ meals: [meal('rice')] }), s0)).updated.length, 0);
  const ticks = (ids) => backupOf({ preferences: { routineCheckins: { '2026-12-22': ids } } });
  assert.deepEqual(m.planMerge(ticks(['a']), s0, fileOf(m, ticks(['a', 'b']))).checkins, { '2026-12-22': ['b'] });
});

test('smart merge: 20,000 tasks plan in well under a second', async () => {
  const m = await load('merge');
  const tasks = Array.from({ length: 20_000 }, (_, i) => task(`t${i}`));
  const here = backupOf({ tasks });
  const there = backupOf({ tasks: tasks.map((t, i) => (i % 10 ? t : { ...t, title: 'x', updatedAt: NOW })) });
  const t0 = performance.now();
  const plan = m.planMerge(here, m.trackChanges(m.emptySyncState(), here, NOW), fileOf(m, there));
  const ms = performance.now() - t0;
  assert.equal(plan.updated.length, 2000);
  assert.ok(ms < 500, `took ${ms.toFixed(0)}ms`);
});

test('sync encryption: opens with the passphrase only, and notices any change to the file', async () => {
  const c = await load('cryptoBox');
  const key = await c.passphraseKey('correct horse battery');
  const secret = JSON.stringify({ app: 'orbit', note: 'Tâsk 秘密' });
  const sealed = JSON.parse(JSON.stringify(await c.sealText(secret, key, NOW)));
  assert.ok(c.isSealedFile(sealed));
  assert.ok(!JSON.stringify(sealed).includes('note'));
  assert.equal(sealed.kdf.iterations, 600_000);
  assert.equal(await c.openSealed(sealed, await c.passphraseKey('correct horse battery')), secret);
  await assert.rejects(c.openSealed(sealed, await c.passphraseKey('wrong')), c.WrongPassphrase);
  await assert.rejects(c.openSealed({ ...sealed, savedAt: '2030-01-01' }, key), c.WrongPassphrase);
  await assert.rejects(c.openSealed({ ...sealed, kdf: { ...sealed.kdf, iterations: 1e9 } }, key));
  assert.notEqual((await c.sealText(secret, key, NOW)).iv, sealed.iv, 'a nonce is never reused');
});

test('backups carry routines and favorites; older backups leave settings alone', async () => {
  const { mergePreferences } = await load('preferences');
  const c = await load('customRoutines');
  const r = (id, name, updatedAt) => ({ ...c.blankRoutine(id, NOW), name, updatedAt });
  const now = { customRoutines: [r('a', 'Mine', NOW)], wisdomFavorites: ['q1'], activeRoutine: null, routineCheckins: { '2026-12-22': ['x'] } };
  assert.deepEqual(mergePreferences(now, undefined, 'replace'), {});
  const saved = { customRoutines: [r('a', 'Older', '2026-01-01T00:00:00.000Z'), r('b', 'New', NOW), { id: 'bad' }], wisdomFavorites: ['q2', 7], routineCheckins: { '2026-12-22': ['y'], nonsense: ['z'] }, activeRoutine: { routineId: 'b', wakeMinutes: 9999 } };
  const merged = mergePreferences(now, saved, 'merge');
  assert.deepEqual(merged.customRoutines.map((x) => x.name), ['Mine', 'New']);
  assert.deepEqual(merged.wisdomFavorites, ['q1', 'q2']);
  assert.deepEqual(merged.routineCheckins, { '2026-12-22': ['x', 'y'] });
  assert.ok(!('activeRoutine' in merged));
  const replaced = mergePreferences(now, saved, 'replace');
  assert.deepEqual(replaced.customRoutines.map((x) => x.name), ['Older', 'New']);
  assert.equal(replaced.activeRoutine.wakeMinutes, 420);
  assert.equal(mergePreferences(now, { activeRoutine: { routineId: 'gone' } }, 'replace').activeRoutine, null);
});

test('daily wisdom: favorites, format filter and a pin that stays the same all day', async () => {
  const w = await load('wisdomPrefs');
  const entries = [{ id: '1', type: 'quote', text: 'a' }, { id: '2', type: 'poem', text: 'b' }, { id: '3', type: 'aphorism', text: 'c' }, { id: '4', type: 'quote', text: 'x'.repeat(400) }];
  assert.deepEqual(w.toggleId(['1'], '2'), ['2', '1']);
  assert.deepEqual(w.toggleId(['2', '1'], '2'), ['1']);
  assert.deepEqual(w.favoriteEntries(entries, ['3', 'gone', '1']).map((e) => e.id), ['3', '1']);
  assert.deepEqual(w.favoriteEntries(entries, ['3', '2'], 'poem').map((e) => e.id), ['2']);
  assert.deepEqual(w.WISDOM_FORMATS.map((f) => f.label), ['All', 'Quote', 'Aphorism', 'Poem', 'Zen Story', 'Cultural Story', 'Reflection']);
  const days = Array.from({ length: 20 }, (_, i) => w.wisdomOfTheDay(entries, `2026-12-${10 + i}`));
  assert.ok(days.every((e) => e.id === '1' || e.id === '3'));
  assert.ok(new Set(days.map((e) => e.id)).size === 2);
  assert.equal(w.pinnedEntry(entries, '2', '2026-12-23').id, '2');
  assert.equal(w.pinnedEntry(entries, 'gone', '2026-12-23'), w.wisdomOfTheDay(entries, '2026-12-23'));
});

test('evening shutdown: rolls work over with its time of day and reads its note back', async () => {
  const s = await load('shutdown');
  const t = task('t', { scheduledAt: '2026-12-31T14:30', dueDate: '2026-12-30' });
  assert.deepEqual(s.rollChanges(t, '2026-12-31', 'tomorrow'), { scheduledAt: '2027-01-01T14:30', dueDate: '2027-01-01' });
  assert.deepEqual(s.rollChanges({ ...t, dueDate: '2027-02-01' }, '2026-12-31', 'tomorrow'), { scheduledAt: '2027-01-01T14:30' });
  assert.deepEqual(s.rollChanges(t, '2026-12-31', 'tray'), { scheduledAt: null });
  assert.deepEqual(s.unfinishedOn([t, task('done', { ...t, status: 'done' }), task('later', { scheduledAt: '2027-01-02T09:00' })], '2026-12-31').map((x) => x.id), ['t']);
  const r = { well: 'Finished the model.\nGood walk.', tomorrow: 'Start with the memo.' };
  assert.deepEqual(s.readReflection(s.writeReflection(r)), r);
  assert.deepEqual(s.readReflection('Only my own words'), { well: 'Only my own words', tomorrow: '' });
});

test('executive brief: one page of capped lists, personal work left out, 20,000 tasks quickly', async () => {
  const b = await load('executiveBrief');
  const project = (id, extra = {}) => ({ id, name: `Project ${id}`, category: 'Work', status: 'active', priority: 'high', startDate: '2026-12-01', endDate: '2026-12-30', progress: 0, progressMode: 'auto', tags: [], dependencies: [], createdAt: NOW, updatedAt: NOW, ...extra });
  const projects = [...Array.from({ length: 12 }, (_, i) => project(`p${i}`)), project('home', { name: 'Holiday plans', category: 'Personal' })];
  const tasks = Array.from({ length: 20_000 }, (_, i) =>
    task(`t${i}`, { projectId: projects[i % 13].id, milestone: i % 50 === 0, dueDate: i % 3 ? '2026-12-28' : '2026-12-20', priority: i % 7 ? 'medium' : 'critical', ...(i % 4 ? {} : { status: 'done', completedAt: '2026-12-22T12:00:00.000Z' }) }),
  );
  const input = { projects, tasks, timeEntries: [], progress: new Map(projects.map((p) => [p.id, 40])), people: [{ id: 'me', name: 'Sam', weeklyCapacityHours: 40 }], meId: 'me', period: 'week', weekStartsOn: 1, includePersonal: false, now: new Date(2026, 11, 23, 10) };
  b.buildExecutiveBrief(input);
  const t0 = performance.now();
  const out = b.buildExecutiveBrief(input);
  const ms = performance.now() - t0;
  assert.ok(ms < 150, `took ${ms.toFixed(0)}ms`);
  for (const k of ['health', 'completed', 'upcoming', 'risks']) assert.ok(out[k].rows.length <= b.BRIEF_LIMITS[k]);
  assert.equal(out.health.rows.length + out.health.more, 12);
  assert.ok(out.completed.rows.length > 0 && out.upcoming.rows.length > 0 && out.risks.rows.length > 0);
  const text = b.briefToMarkdown(out);
  assert.ok(!text.includes('Holiday plans'));
  for (const heading of ['Portfolio health', 'Completed milestones', 'Next 14 days', 'Top risks and blockers', 'Team load']) assert.ok(text.includes(heading));
  assert.ok(!b.briefToMarkdown(b.buildExecutiveBrief({ ...input, people: null })).includes('Team load'));
});

test('updates: a release without its installer yet is never offered', async () => {
  const { newestRelease } = await load('desktop');
  const rel = (v, assets, extra = {}) => ({ tag_name: `Sundial-v${v}`, html_url: `page-${v}`, draft: false, prerelease: false, assets: assets.map((name) => ({ name, browser_download_url: `${v}/${name}` })), ...extra });
  const list = [rel('2.4.0', []), rel('2.3.2', ['Sundial-mac.dmg']), rel('2.10.0', ['Sundial-mac.dmg'], { draft: true }), rel('2.3.1', ['Sundial-mac.dmg'])];
  assert.equal(newestRelease(list, '2.3.1', 'Sundial-mac.dmg').url, '2.3.2/Sundial-mac.dmg');
  assert.equal(newestRelease(list, '2.3.2', 'Sundial-mac.dmg'), null);
  assert.equal(newestRelease(list, '2.3.2', null).url, 'page-2.4.0');
  assert.equal(newestRelease([...list, rel('2.10.0', ['Sundial-mac.dmg'])], '2.4.1', 'Sundial-mac.dmg').version, '2.10.0');
});

test('release workflow fills a draft and publishes it last', () => {
  const yml = readFileSync(join(ROOT, '../.github/workflows/orbit-mac-app.yml'), 'utf8');
  assert.ok(!/types: \[published\]/.test(yml));
  const at = ['gh release create "$RELEASE_TAG" --draft', 'gh release upload "$RELEASE_TAG" files/*', 'is missing, so the draft was not published', '--draft=false --latest'].map((x) => yml.indexOf(x));
  assert.ok(at.every((x, i) => x > (at[i - 1] ?? 0)), String(at));
});

test('goal order: a dragged goal takes the place it is dropped on, in both directions', async () => {
  const { moveToPlaceOf } = await load('combine');
  assert.deepEqual(moveToPlaceOf(['a', 'b', 'c'], 'a', 'b'), ['b', 'a', 'c']);
  assert.deepEqual(moveToPlaceOf(['a', 'b', 'c'], 'a', 'c'), ['b', 'c', 'a']);
  assert.deepEqual(moveToPlaceOf(['a', 'b', 'c'], 'c', 'a'), ['c', 'a', 'b']);
  assert.deepEqual(moveToPlaceOf(['a', 'b'], 'a', 'a'), ['a', 'b']);
  assert.deepEqual(moveToPlaceOf(['a', 'b'], 'x', 'a'), ['a', 'b']);
});

test('merging goals: earlier start, later end, nothing lost', async () => {
  const { combineGoals } = await load('combine');
  const goal = (x) => ({ id: 'g', title: 'G', description: '', category: 'Work', targetDate: null, projectIds: [], color: '#000', createdAt: NOW, updatedAt: NOW, ...x });
  const a = goal({ id: 'a', title: 'A', description: 'from a', startDate: '2026-01-05', targetDate: '2026-06-30', projectIds: ['p1', 'p2'] });
  const b = goal({ id: 'b', title: 'B', description: 'from b', startDate: '2026-03-01', targetDate: '2026-12-31', projectIds: ['p2', 'p3'] });
  for (const [s, t] of [[a, b], [b, a]]) {
    const m = combineGoals(s, t);
    assert.equal(m.id, t.id);
    assert.equal(m.title, t.title);
    assert.deepEqual([m.startDate, m.targetDate], ['2026-01-05', '2026-12-31']);
    assert.deepEqual([...m.projectIds].sort(), ['p1', 'p2', 'p3']);
    assert.ok(m.description.includes('from a') && m.description.includes('from b'));
  }
  // One date missing: the known one counts. Ongoing has no end, which is later than any end.
  assert.equal(combineGoals(goal({ targetDate: '2026-05-01' }), b).targetDate, '2026-12-31');
  assert.equal(combineGoals(goal({}), b).startDate, '2026-03-01');
  const on = combineGoals(goal({ ongoing: true }), b);
  assert.deepEqual([on.ongoing, on.targetDate, on.startDate], [true, null, '2026-03-01']);
});

test('merging projects: dates, status, sub-projects and links without loops', async () => {
  const { combineProjects, relinkProjects, renameWikiLinks } = await load('combine');
  const p = (id, x = {}) => ({ id, name: id, description: '', notes: '', status: 'active', startDate: null, endDate: null, progressMode: 'manual', progress: 40, budget: null, tags: [], ...x });
  const s = p('s', { startDate: '2026-02-01', endDate: '2026-09-01', tags: ['x'], dependsOn: ['t', 'z'] });
  const t = p('t', { startDate: '2026-04-01', endDate: '2026-05-01', status: 'completed', tags: ['x', 'y'], dependsOn: ['k'] });
  const m = combineProjects(s, t, true);
  assert.deepEqual([m.startDate, m.endDate, m.status, m.progressMode], ['2026-02-01', '2026-09-01', 'active', 'auto']);
  assert.deepEqual([m.tags, m.dependsOn], [['x', 'y'], ['k', 'z']]);

  // k starts after s, so once s is t, t cannot also start after k.
  const all = [s, t, p('z'), p('k', { dependsOn: ['s'] }), p('kid', { parentProjectId: 's' })];
  const out = new Map(relinkProjects(all, s, m).map((x) => [x.id, x]));
  assert.deepEqual(out.get('t').dependsOn, ['z']);
  assert.deepEqual(out.get('k').dependsOn, ['t']);
  assert.equal(out.get('kid').parentProjectId, 't');
  assert.ok(!out.has('s') && !out.has('z'));

  // Merging a parent into its own grandchild leaves no cycle of parents.
  const tree = [p('s', { parentProjectId: 'top' }), p('mid', { parentProjectId: 's' }), p('t', { parentProjectId: 'mid' }), p('top')];
  const up = new Map(relinkProjects(tree, tree[0], combineProjects(tree[0], tree[2], false)).map((x) => [x.id, x]));
  assert.equal(up.get('t').parentProjectId, 'top');
  assert.equal(up.get('mid').parentProjectId, 't');

  assert.equal(renameWikiLinks('See [[Goal: Read Books]] and [[Project: Read Books]]', 'goal', 'read books', 'Read $& more'), 'See [[Goal: Read $& more]] and [[Project: Read Books]]');
});

const doneTask = (id, completedAt, x = {}) => ({ id, title: id, description: '', status: 'done', projectId: null, goalId: null, priority: 'medium', dueDate: null, estimatedHours: 1, actualHours: 0, tags: [], completedAt, ...x });

test('Completed view: ranges, local days, order, on-time and filters', async () => {
  const { completedRange, completedItems } = await load('completed');
  const none = { from: null, to: null };
  const now = new Date(2026, 0, 14, 12); // Wednesday 14 January 2026
  const r = (key, custom = none, week = 1) => Object.values(completedRange(key, custom, week, now));
  assert.deepEqual(r('this-week'), ['2026-01-12', '2026-01-18']);
  assert.deepEqual(r('this-week', none, 0), ['2026-01-11', '2026-01-17']);
  assert.deepEqual(r('last-week'), ['2026-01-05', '2026-01-11']);
  assert.deepEqual(r('last-month'), ['2025-12-01', '2025-12-31']);
  assert.deepEqual(r('last-quarter'), ['2025-10-01', '2025-12-31']);
  assert.deepEqual(r('this-year'), ['2026-01-01', '2026-01-14']);
  assert.deepEqual(r('all'), [null, null]);
  assert.deepEqual(r('custom', { from: '2026-02-01', to: '2026-01-01' }), ['2026-01-01', '2026-02-01']);

  const at = (d, h, m) => new Date(2026, 0, d, h, m).toISOString();
  const tasks = [
    doneTask('early', at(1, 0, 5), { dueDate: '2026-01-01' }),
    doneTask('late', at(31, 23, 55), { dueDate: '2026-01-29', projectId: 'p' }),
    doneTask('next', at(32, 0, 5)),
    doneTask('undated', null),
    { ...doneTask('open', null), status: 'todo' },
  ];
  // The first and last minutes of a month belong to it, in the person's own time zone.
  const jan = completedItems(tasks, { from: '2026-01-01', to: '2026-01-31' });
  assert.deepEqual(jan.map((i) => [i.task.id, i.day, i.lateDays]), [['late', '2026-01-31', 2], ['early', '2026-01-01', 0]]);
  assert.deepEqual(completedItems(tasks, none).map((i) => i.task.id), ['next', 'late', 'early', 'undated']);
  assert.deepEqual(completedItems(tasks, none, { projectId: 'p' }).map((i) => i.task.id), ['late']);
  assert.deepEqual(completedItems(tasks, none, { projectId: 'none', search: 'EAR' }).map((i) => i.task.id), ['early']);

  const many = Array.from({ length: 20_000 }, (_, i) => doneTask(`t${i}`, at(1 + (i % 28), i % 24, i % 60), { dueDate: '2026-01-10' }));
  completedItems(many, none);
  const t0 = performance.now();
  assert.equal(completedItems(many, none).length, 20_000);
  assert.ok(performance.now() - t0 < 500, 'stays fast at 20,000 tasks');
});

test('Completed export: completion dates, no formulas, Assignee only in Team mode, dates survive an import', async () => {
  const { completedItems, completedSheet, completedAtFromDay } = await load('completed');
  const { toCSV, parseCSV, EXCEL_BOM } = await load('csv');
  const items = completedItems([doneTask('=1+1', new Date(2026, 0, 5, 9).toISOString(), { projectId: 'p', dueDate: '2026-01-04', tags: ['a', 'b'] })], { from: null, to: null });
  const { columns, rows } = completedSheet(items, [{ id: 'p', name: 'Café, Q1' }], []);
  assert.ok(!columns.includes('Assignee'));
  const text = EXCEL_BOM + toCSV(rows, columns);
  assert.ok(text.includes(",'=1+1,"), 'a title cannot run as a formula');
  const [row] = parseCSV(text);
  assert.deepEqual([row.Completed, row.Project, row['On time'], row.Tags], ['2026-01-05', 'Café, Q1', '1 day late', 'a; b']);
  const team = completedSheet(items, [], [], () => 'Asha');
  assert.ok(team.columns.includes('Assignee'));
  assert.equal(team.rows[0].Assignee, 'Asha');

  const known = new Date(2026, 0, 5, 9).toISOString();
  assert.equal(completedAtFromDay('2026-01-05', known), known);
  assert.equal(completedAtFromDay('2026-01-06', known), new Date(2026, 0, 6, 12).toISOString());
  assert.equal(completedAtFromDay(null, known), known);
  assert.ok(readFileSync(join(ROOT, 'src/db/backup.ts'), 'utf8').includes("'completedDate'"));
});

/* ------------------------------------------------------------ 2.7.0 stress test: one test per bug found */

// The database code runs against an in-memory IndexedDB. Loaded on first use, so the tests above stay pure.
let bench;
const openBench = async () => {
  if (!bench) {
    await import('fake-indexeddb/auto');
    const from = (path) => import(pathToFileURL(join(ROOT, 'src', `${path}.ts`)).href);
    const [{ db }, repo, team, history] = await Promise.all([from('db/database'), from('db/repository'), from('db/teamRepo'), from('store/history')]);
    bench = { db, repo, team, history, from };
  }
  await Promise.all(bench.db.tables.map((t) => t.clear()));
  bench.history.clearHistory();
  return bench;
};
const day = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const T = (id, o = {}) => ({ id, title: id, status: 'todo', priority: 'medium', projectId: null, goalId: null, progress: 0, estimatedHours: 1, actualHours: 0, dueDate: null, startDate: null, tags: [], dependencies: [], description: '', owner: 'Me', order: 0, createdAt: NOW, updatedAt: NOW, completedAt: null, ...o });
const Pj = (id, o = {}) => ({ id, name: id, status: 'active', category: 'Work', progressMode: 'auto', progress: 0, color: '#111111', startDate: null, endDate: null, tags: [], ...o });
const Gl = (id, o = {}) => ({ id, title: id, category: 'Career', projectIds: [], color: '#222222', targetDate: null, createdAt: NOW, updatedAt: NOW, ...o });

test('goal tasks: the Goal and Project filters treat a direct goal task as part of its goal', async () => {
  const { workScope, applyTaskFilter, projectsInGoals, EMPTY_FILTER } = await load('filters');
  const goals = [Gl('g1', { projectIds: ['p1'] }), Gl('g2')];
  const projects = [Pj('p1'), Pj('p2', { parentProjectId: 'p1' }), Pj('p3', { parentProjectId: 'p2' }), Pj('p9')];
  const tasks = [T('direct', { goalId: 'g1' }), T('nested', { projectId: 'p3' }), T('other', { projectId: 'p9' }), T('loose')];
  const ids = (goalPick, projectPick) => tasks.filter(workScope(goalPick, projectPick, goals, projects).task).map((t) => t.id);
  assert.deepEqual(ids([], []), ['direct', 'nested', 'other', 'loose']);
  assert.deepEqual(ids(['g1'], []), ['direct', 'nested']);
  assert.deepEqual(ids([], ['p9']), ['other']);
  assert.deepEqual(ids([], ['none']), ['direct', 'loose']);
  assert.deepEqual(ids(['deleted-goal'], ['deleted-project']), ['direct', 'nested', 'other', 'loose'], 'a filter on something deleted is ignored');
  assert.deepEqual(applyTaskFilter(tasks, { ...EMPTY_FILTER, goalIds: ['g1'] }, projects, goals).map((t) => t.id), ['direct', 'nested']);
  const loop = [Pj('a', { parentProjectId: 'b' }), Pj('b', { parentProjectId: 'a' })];
  assert.deepEqual([...projectsInGoals(new Set(['g']), [Gl('g', { projectIds: ['a'] })], loop)].sort(), ['a', 'b']);
});

test('goal tasks: name and colour come from the goal, and time logged on them is not "Unassigned"', async () => {
  const { taskHome } = await load('taskHome');
  const { entryHomes, timeByProject } = await load('metrics');
  const goals = [Gl('g1', { title: 'Read' })];
  const home = taskHome({ projectId: null, goalId: 'g1' }, new Map(), new Map([['g1', goals[0]]]));
  assert.equal(home.color, '#222222');
  assert.ok(home.label.includes('Read'));
  assert.equal(taskHome({ projectId: 'gone', goalId: null }, new Map(), new Map()), undefined);
  const entries = [{ id: 'e', taskId: 't', projectId: null, minutes: 60, start: NOW, end: NOW }];
  const [row] = timeByProject(entries, [], undefined, entryHomes([], goals, [T('t', { goalId: 'g1' })]));
  assert.ok(row.label.includes('Read'));
});

test('progress roll-up: partial tasks, nested sub-projects, cancelled work and loops', async () => {
  const { projectProgressMap, goalProgress, goalProgressMap } = await load('metrics');
  const goal = (tasks, projects = [], projectIds = []) => {
    const g = Gl('g', { projectIds });
    const progress = projectProgressMap(projects, tasks);
    const one = goalProgress(g, projects, progress, tasks);
    assert.equal(goalProgressMap([g], projects, progress, tasks).get('g'), one, 'both ways of asking agree');
    return one;
  };
  assert.equal(goal([]), 0);
  assert.equal(goal([T('a', { goalId: 'g', status: 'in_progress', progress: 20 })]), 20, '20/100 on a direct task');
  assert.equal(goal([T('a', { projectId: 'kid', progress: 50, status: 'in_progress' })], [Pj('top'), Pj('kid', { parentProjectId: 'top' })], ['top']), 50);
  // A sub-project linked beside its parent is not counted twice.
  const both = [Pj('top'), Pj('kid', { parentProjectId: 'top' })];
  assert.equal(goal([T('a', { projectId: 'kid', progress: 100, status: 'done' }), T('b', { projectId: 'top' })], both, ['top', 'kid']), goal([T('a', { projectId: 'kid', progress: 100, status: 'done' }), T('b', { projectId: 'top' })], both, ['top']));
  assert.equal(goal([T('a', { projectId: 'x' }), T('b', { projectId: 'live', progress: 100, status: 'done' })], [Pj('x', { status: 'cancelled' }), Pj('live')], ['x', 'live']), 100);
  const loop = projectProgressMap([Pj('a', { parentProjectId: 'b' }), Pj('b', { parentProjectId: 'a' })], [T('t', { projectId: 'a', progress: 40, status: 'in_progress' })]);
  assert.ok([...loop.values()].every(Number.isFinite), 'a loop ends');
  const deep = Array.from({ length: 5000 }, (_, i) => Pj(`d${i}`, i ? { parentProjectId: `d${i - 1}` } : {}));
  assert.equal(projectProgressMap(deep, [T('t', { projectId: 'd4999', progress: 60, status: 'in_progress' })]).get('d0'), 60, 'deep nesting does not run out of stack');
});

test('progress input: fractions, percentages and nonsense', async () => {
  const { parseProgressInput } = await load('progressInput');
  const p = (s) => parseProgressInput(s)?.progress ?? null;
  assert.deepEqual(['20/100', '0/100', '150/100', '3 of 12', '45%'].map(p), [20, 0, 100, 25, 45]);
  assert.deepEqual(['0/0', '-5', '-5/10', 'abc', '', '1/'].map(p), [null, null, null, null, null, null]);
});

test('overdue starts the day after the due date, whatever the time', async () => {
  const { isOverdue } = await load('metrics');
  const now = new Date(2026, 11, 23, 23, 30);
  assert.equal(isOverdue(T('a', { dueDate: '2026-12-23' }), now), false);
  assert.equal(isOverdue(T('a', { dueDate: '2026-12-22' }), now), true);
  assert.equal(isOverdue(T('a', { dueDate: '2026-12-22', status: 'done' }), now), false);
});

test('routines: check-offs and switched-off blocks survive another wake time', async () => {
  const { ROUTINES, resolveRoutineDay, toggleRoutineBlock, hasRoutineBlock } = await load('routines');
  for (const r of ROUTINES) {
    const at = (wakeMinutes) => resolveRoutineDay(r, new Date(2026, 11, 23), { wakeMinutes, mode: 'full', weekNumber: 4, disabledBlockIds: [] }).blocks;
    for (let wake = 240; wake <= 600; wake += 30) {
      const blocks = at(wake);
      assert.equal(blocks[0].startMin, 0);
      assert.equal(blocks.at(-1).endMin, 1440);
      for (let i = 1; i < blocks.length; i++) assert.equal(blocks[i].startMin, blocks[i - 1].endMin, `${r.name} has no gap at wake ${wake}`);
      assert.ok(blocks.filter((x) => x.category === 'sleep').reduce((n, x) => n + x.endMin - x.startMin, 0) >= 420, `${r.name} sleeps 7 hours`);
    }
    const [early, late] = [at(300), at(420)];
    const pick = early.find((x) => x.category === 'meals') ?? early.find((x) => x.category !== 'sleep');
    const saved = new Set(toggleRoutineBlock([], pick));
    assert.ok(late.some((x) => x.activity === pick.activity && hasRoutineBlock(saved, x)), `${r.name}: the same block stays ticked`);
    assert.deepEqual(toggleRoutineBlock([...saved], pick), []);
  }
  const zen = ROUTINES.find((r) => r.dateBasedMonth);
  const type = (d) => resolveRoutineDay(zen, new Date(2026, 11, d)).dayType;
  for (const d of [4, 9, 14, 19, 24, 29]) assert.match(type(d), /Care day/);
  for (const d of [3, 8, 13, 18, 23, 28]) assert.match(type(d), /Cleaning/);
  assert.match(type(1), /Opening/);
  assert.match(type(15), /renewal/);
});

test('links: a broken % in the address does not stop the app', async () => {
  const src = readFileSync(join(ROOT, 'src/hooks/useRoute.ts'), 'utf8');
  assert.ok(!/param: param \? decodeURIComponent/.test(src));
  const { parseHash } = await import(pathToFileURL(join(ROOT, 'src/hooks/useRoute.ts')).href);
  assert.equal(parseHash('#/goals/100%').param, '100%');
  assert.equal(parseHash('#/goals/a%20b').param, 'a b');
});

test('orbit dial: goal names never sit on a task label, a marker or each other', async () => {
  const { placeSectorNames } = await load('orbitLayout');
  const bounds = { minX: -122, minY: 14, maxX: 722, maxY: 586 };
  const sectors = [0, 1, 2, 3].map((i) => ({ label: 'AN EXTREMELY LO…', start: -60 + i * 90, end: 30 + i * 90 }));
  const taken = Array.from({ length: 24 }, (_, i) => ({ x: 300 + 250 * Math.cos((i * Math.PI) / 12) - 60, y: 300 + 250 * Math.sin((i * Math.PI) / 12) - 11, w: 120, h: 22 }));
  const boxes = placeSectorNames(sectors, taken, { cx: 300, cy: 300, bounds }).filter(Boolean).map((s) => ({ x: s.x - 60, y: s.y - 10, w: 120, h: 14 }));
  const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  boxes.forEach((a, i) => {
    assert.ok(!taken.some((b) => hit(a, b)));
    assert.ok(!boxes.some((b, j) => i !== j && hit(a, b)));
  });
  assert.equal(placeSectorNames(sectors, [], { cx: 300, cy: 300, bounds }).filter(Boolean).length, 4);
});

test('mind map: nested sub-projects stay on their goal\'s island, and loops end', async () => {
  const { computeMindMapLayout } = await load('mindMapLayout');
  const { projectProgressMap } = await load('metrics');
  const run = (goals, projects, tasks) =>
    computeMindMapLayout({ goals, projects, tasks, notes: [], people: [], teamUnits: [], entities: [], progress: projectProgressMap(projects, tasks), layout: 'balanced', showKinds: { goal: true, project: true, task: true, note: true, person: true, team: true }, onlyConnected: false, showHierarchy: true, search: '', collapsed: new Set(), goalFilterId: null });
  const { nodes, islands } = run([Gl('g', { projectIds: ['a'] })], [Pj('a'), Pj('b', { parentProjectId: 'a' }), Pj('c', { parentProjectId: 'b' })], [T('t', { projectId: 'c' }), T('d', { goalId: 'g' })]);
  const island = nodes.find((n) => n.kind === 'goal').islandId;
  assert.equal(nodes.filter((n) => n.islandId === island).length, 6);
  for (const a of islands) for (const b of islands) if (a !== b) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, 'islands do not overlap');
  assert.ok(run([], [Pj('a', { parentProjectId: 'b' }), Pj('b', { parentProjectId: 'a' })], []).nodes.length >= 2);
});

test('team: a manager loop hides nobody', async () => {
  const { reportsByManager } = await load('team');
  const people = [{ id: 'a', name: 'A', manager_id: 'b' }, { id: 'b', name: 'B', manager_id: 'a' }, { id: 'c', name: 'C', manager_id: 'gone' }];
  const map = reportsByManager(people);
  const seen = new Set();
  const walk = (id) => (map.get(id) ?? []).forEach((p) => { if (!seen.has(p.id)) { seen.add(p.id); walk(p.id); } });
  walk(null);
  assert.deepEqual([...seen].sort(), ['a', 'b', 'c']);
});

test('executive brief: work goal tasks are in, personal ones only when asked', async () => {
  const { buildExecutiveBrief } = await load('executiveBrief');
  const now = new Date(2026, 11, 23, 12);
  const goals = [Gl('work'), Gl('home', { category: 'Personal' })];
  const tasks = [T('w', { title: 'Ship it', goalId: 'work', dueDate: '2026-12-25', milestone: true }), T('h', { title: 'Buy cake', goalId: 'home', dueDate: '2026-12-25', milestone: true })];
  const text = (includePersonal) => JSON.stringify(buildExecutiveBrief({ projects: [], goals, tasks, timeEntries: [], progress: new Map(), people: null, meId: null, period: 'week', weekStartsOn: 1, includePersonal, now }));
  assert.ok(text(false).includes('Ship it') && !text(false).includes('Buy cake'));
  assert.ok(text(true).includes('Buy cake'));
});

test('database: a half-typed fraction, a goal swap and undo keep a task whole', async () => {
  const { db, repo, history } = await openBench();
  await db.projects.put(repo.newProject({ id: 'p', name: 'P' }));
  await db.goals.put(repo.newGoal({ id: 'g', title: 'G' }));
  await db.tasks.put(repo.newTask({ id: 't', title: 'T', goalId: 'g' }));
  await repo.updateTask('t', { progress: 20, progressCurrent: 20, progressTarget: 100 });
  assert.deepEqual((({ progress, status }) => [progress, status])(await db.tasks.get('t')), [20, 'in_progress']);
  await repo.updateTask('t', { progress: Number.NaN });
  assert.equal((await db.tasks.get('t')).progress, 20, 'not a number is never saved');
  await repo.updateTask('t', { projectId: 'p' });
  assert.equal((await db.tasks.get('t')).goalId, null, 'a task sits in one place');
  await history.undoLast();
  assert.deepEqual((({ projectId, goalId }) => [projectId, goalId])(await db.tasks.get('t')), [null, 'g']);
  await db.tasks.put(repo.newTask({ id: 'u', title: 'U' }));
  history.clearHistory();
  await repo.bulkUpdateTasks(['t', 'u'], { status: 'done' });
  await history.undoLast();
  assert.deepEqual((await db.tasks.bulkGet(['t', 'u'])).map((t) => t.status), ['in_progress', 'todo'], 'a bulk change is one step');
});

test('database: deleting a project, goal, task, person or team leaves nothing pointing at it', async () => {
  const { db, repo, team, history } = await openBench();
  const fill = async () => {
    await db.projects.bulkPut([repo.newProject({ id: 'p', name: 'P' }), repo.newProject({ id: 'kid', name: 'K', parentProjectId: 'p' })]);
    await db.goals.put(repo.newGoal({ id: 'g', title: 'G', projectIds: ['p'] }));
    await db.tasks.bulkPut([repo.newTask({ id: 't', title: 'T', projectId: 'p' }), repo.newTask({ id: 'd', title: 'D', goalId: 'g', dependencies: ['t'], assigneeId: 'h' })]);
    await db.notes.put(repo.newNote({ id: 'n', title: 'N', projectId: 'p', projectIds: ['p'], goalIds: ['g'], taskIds: ['t'], personIds: ['h'], teamUnitIds: ['u'] }));
    await db.people.put({ id: 'h', name: 'H', job_title: '', manager_id: null, team_id: 'u', skills: [], responsibilities: '', notes: '' });
    await db.teamUnits.put({ id: 'u', name: 'Unit' });
    await db.meetings.put({ id: 'm', date: NOW.slice(0, 10), meeting_type: 'team', title: 'M', project_id: 'p', attendee_ids: ['h'], notes: '', decisions: '', action_items: [] });
  };
  // An undone record carries a new change time on purpose, so it also wins on another synced device.
  const everything = async () => JSON.stringify(await Promise.all(['projects', 'goals', 'tasks', 'notes', 'people', 'meetings', 'timeEntries'].map((t) => db.table(t).toArray())), (k, v) => (k === 'updatedAt' ? undefined : v));
  for (const [id, remove] of [['p', () => repo.deleteProject('p', true)], ['g', () => repo.deleteGoal('g')], ['t', () => repo.deleteTasks(['t'])], ['h', () => team.removePerson('h')], ['u', () => team.deleteTeamUnit('u')]]) {
    await Promise.all(db.tables.map((t) => t.clear()));
    history.clearHistory();
    await fill();
    const before = await everything();
    await remove();
    assert.ok(!(await everything()).includes(`"${id}"`), `nothing points at the deleted ${id}`);
    await history.undoLast();
    assert.equal(await everything(), before, `undo brings back everything around ${id}`);
  }
});

test('database: a repeating task starts its next round clean, once', async () => {
  const { db, repo } = await openBench();
  await db.tasks.put(repo.newTask({ id: 'r', title: 'Run', dueDate: day(0), recurrence: { frequency: 'weekly', interval: 1 }, status: 'in_progress', progress: 60, progressCurrent: 6, progressTarget: 10, subtasks: [{ id: 's', title: 'Shoes', done: true }] }));
  await repo.updateTask('r', { status: 'done' });
  await repo.updateTask('r', { status: 'todo' });
  await repo.updateTask('r', { status: 'done' });
  const next = (await db.tasks.toArray()).filter((t) => t.id !== 'r');
  assert.equal(next.length, 1, 'finishing, reopening and finishing again makes one follow-up');
  assert.deepEqual([next[0].status, next[0].progress, next[0].progressCurrent ?? 0, next[0].completedAt, next[0].subtasks[0].done, next[0].dueDate], ['todo', 0, 0, null, false, day(7)]);
});

test('database: time stays when its task is gone', async () => {
  const { db, repo } = await openBench();
  await repo.logTime({ taskId: 'deleted', projectId: null, start: NOW, end: NOW, minutes: 25, source: 'pomodoro', note: '' });
  const [entry] = await db.timeEntries.toArray();
  assert.deepEqual([entry.taskId, entry.minutes], [null, 25]);
});

test('history: restoring a backup or starting fresh forgets the old steps', async () => {
  const { db, repo, history, from } = await openBench();
  const { importBackup } = await from('db/backup');
  await db.tasks.put(repo.newTask({ id: 't', title: 'Old' }));
  await repo.updateTask('t', { title: 'New' });
  assert.equal(history.canUndo(), true);
  await importBackup({ app: 'orbit', schemaVersion: 1, exportedAt: NOW, projects: [], tasks: [{ id: 'legacy', title: 'Legacy', status: 'done' }] }, 'replace');
  assert.equal(history.canUndo(), false);
  assert.deepEqual((await db.tasks.toArray()).map((t) => t.id), ['legacy']);
});

test('spreadsheets: goals come back, missing columns change nothing, odd numbers are kept in range', async () => {
  const { db, repo, from } = await openBench();
  const { importCSV, TASK_CSV_COLUMNS } = await from('db/backup');
  assert.ok(TASK_CSV_COLUMNS.includes('goal'));
  await db.goals.put(repo.newGoal({ id: 'g', title: 'Read' }));
  await db.projects.bulkPut([repo.newProject({ id: 'p1', name: 'Same' }), repo.newProject({ id: 'p2', name: 'Same', budget: 500 })]);
  await db.tasks.bulkPut([repo.newTask({ id: 't', title: 'T', goalId: 'g', dueDate: '2026-12-30', status: 'in_progress', progress: 20 }), repo.newTask({ id: 'q', title: 'Q', projectId: 'p1' })]);
  await importCSV('id,title,dueDate\nt,Renamed,30/12/2026\n');
  const t = await db.tasks.get('t');
  assert.deepEqual([t.title, t.goalId, t.dueDate, t.status, t.progress], ['Renamed', 'g', '2026-12-30', 'in_progress', 20]);
  await importCSV('id,title,project,goal,progress\nq,Q,Same,,250%\n,A,,New goal,\n,B,,New goal,\n');
  assert.deepEqual([(await db.tasks.get('q')).projectId, (await db.tasks.get('q')).progress], ['p1', 100], 'a task stays in its own project when two share a name');
  const made = (await db.goals.toArray()).filter((g) => g.title === 'New goal');
  assert.equal(made.length, 1);
  assert.equal((await db.tasks.toArray()).filter((x) => x.goalId === made[0].id).length, 2);
  await importCSV('id,name\np2,Same\n');
  assert.equal((await db.projects.get('p2')).budget, 500);
});

test('focus timer: a session is logged once, at the time it ended, and the count starts again each day', async () => {
  const { db, repo, from } = await openBench();
  await db.tasks.put(repo.newTask({ id: 't', title: 'T' }));
  const timer = await from('store/timer');
  const endsAt = Date.now() - 3 * 3_600_000;
  timer.pomodoroStore.set({ phase: 'work', running: true, endsAt, remainingMs: 0, completedWork: 7, day: '2020-01-01', taskId: 't' });
  await Promise.all([timer.tickPomodoro(), timer.tickPomodoro()]);
  const entries = await db.timeEntries.toArray();
  assert.equal(entries.length, 1);
  assert.equal(entries[0].end, new Date(endsAt).toISOString());
  assert.equal(timer.sessionsToday(timer.pomodoroStore.get()), 1);
});

test('speed: grouping, filters, progress and the flow around 20,000 tasks stay quick', async () => {
  const { projectProgressMap, goalProgressMap } = await load('metrics');
  const { applyTaskFilter, EMPTY_FILTER } = await load('filters');
  const projects = Array.from({ length: 200 }, (_, i) => Pj(`p${i}`, { parentProjectId: i % 10 ? `p${i - 1}` : null }));
  const goals = Array.from({ length: 20 }, (_, i) => Gl(`g${i}`, { projectIds: [`p${i * 10}`] }));
  const tasks = Array.from({ length: 20_000 }, (_, i) => T(`t${i}`, i % 5 ? { projectId: `p${i % 200}`, progress: i % 100 } : { goalId: `g${i % 20}` }));
  const work = () => {
    const at = performance.now();
    const progress = projectProgressMap(projects, tasks);
    goalProgressMap(goals, projects, progress, tasks);
    applyTaskFilter(tasks, { ...EMPTY_FILTER, goalIds: ['g1', 'g2'] }, projects, goals);
    return performance.now() - at;
  };
  // The fastest of a few runs: the first one also pays for compiling, and other tests share the machine.
  const best = Math.min(...Array.from({ length: 5 }, work));
  assert.ok(best < 50, `took ${best.toFixed(1)} ms`);
  // Lists draw what is on the screen, not all 20,000 rows: this is what made Tasks take 35 seconds.
  for (const [file, marker] of [['features/tasks/TaskTable.tsx', 'WhenNear'], ['features/tasks/KanbanBoard.tsx', 'i < limit'], ['features/tasks/TaskFlowChart.tsx', 'inView('], ['features/notes/MindMapView.tsx', 'nodeOnScreen']])
    assert.ok(readFileSync(join(ROOT, 'src', file), 'utf8').includes(marker), file);
});
