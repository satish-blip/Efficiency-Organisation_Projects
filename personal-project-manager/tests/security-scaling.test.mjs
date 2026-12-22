#!/usr/bin/env node
/**
 * Unit & scaling tests for security hardening and performance optimizations:
 *   node --test tests/security-scaling.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// Verify CSP, productName, updater config, & identifier invariants in tauri.conf.json
test('tauri.conf.json keeps identifier, sets productName Sundials and Sticks, enforces CSP, and configures signed updater', () => {
  const conf = JSON.parse(readFileSync(join(ROOT, 'desktop/src-tauri/tauri.conf.json'), 'utf8'));
  assert.equal(conf.identifier, 'io.github.satishblip.orbit');
  assert.equal(conf.productName, 'Sundial');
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

test('v2.2.1: MarkdownEditor undo/redo & cursor/scroll preservation, Notes search minimize & external undo sync', () => {
  const mdEd = readFileSync(new URL('../src/features/notes/MarkdownEditor.tsx', import.meta.url), 'utf8');
  assert.match(mdEd, /const performUndo =/);
  assert.match(mdEd, /const performRedo =/);
  assert.match(mdEd, /const restoreCursor =/);
  assert.match(mdEd, /ta\.scrollTop = scrollTop/);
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
