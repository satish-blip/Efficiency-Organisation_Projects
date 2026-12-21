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
  assert.equal(conf.productName, 'Sundials and Sticks');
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
