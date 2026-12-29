import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Case, Workspace } from '../core/model.ts';
import { defaultWorkspace } from '../core/presets.ts';
import { readWorkspace } from '../core/io.ts';
import { analyse, type Analysis } from '../core/analyse.ts';
import { runChecks, type Check } from '../core/checks.ts';
import workerCode from 'worker-code';

const KEY = 'plumbline:v1';
const DRAFTS = 'plumbline:drafts';
export const DESIGNS = [
  ['marginalia-boardroom', 'Marginalia Boardroom'], ['chrono-swiss', 'Chrono Swiss'], ['phosphor-putty', 'Phosphor Putty'],
  ['travertine-moss', 'Travertine Moss'], ['specimen-lab-04', 'Specimen Lab 04'],
] as const;

export type Saving = 'saved' | 'saving' | 'blocked';
interface State { ws: Workspace; undo: { label: string; ws: Workspace } | null; notice: string; saving: Saving; design: string; mode: string; minimal: boolean; screen: string; sub: string }

const get = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k: string, v: string | null): boolean => {
  try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); return true; } catch { return false; }
};

let loadNotice = '';
function load(): Workspace {
  const raw = get(KEY);
  if (!raw) return defaultWorkspace();
  try { return readWorkspace(JSON.parse(raw)); } catch {
    // keep the unreadable copy so that nothing is lost silently
    set(`${KEY}:unreadable`, raw);
    loadNotice = 'Your saved work could not be read, so the examples are showing. The unreadable copy has been kept in this browser.';
    return defaultWorkspace();
  }
}
const route = () => { const [a, b] = location.hash.replace(/^#\/?/, '').split('/'); return { screen: a || 'brief', sub: b || '' }; };
const root = document.documentElement;

let state: State = {
  ws: load(), undo: null, notice: loadNotice, saving: set('plumbline:probe', '1') && set('plumbline:probe', null) ? 'saved' : 'blocked', design: root.dataset.design ?? DESIGNS[0][0], mode: get('eo-mode') ?? 'auto', minimal: 'minimal' in root.dataset, ...route(),
};
const subs = new Set<() => void>();
const emit = (next: Partial<State>) => { state = { ...state, ...next }; subs.forEach((f) => f()); };
export const getState = (): State => state;
export function useStore(): State {
  const [, tick] = useState(0);
  useEffect(() => { const f = () => tick((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return state;
}

/* ---- saving ---- */
let timer = 0;
const flush = () => { window.clearTimeout(timer); timer = 0; emit({ saving: set(KEY, JSON.stringify(state.ws)) ? 'saved' : 'blocked' }); };
const touch = () => { window.clearTimeout(timer); timer = window.setTimeout(flush, 600); };
window.addEventListener('pagehide', () => { if (timer) flush(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && timer) flush(); });

/** Change the workspace. Pass `undo` for anything destructive: the person gets an undo bar, never a blocking dialog. */
export function change(fn: (w: Workspace) => void, undo?: string): void {
  const before = state.ws;
  const ws = structuredClone(before);
  fn(ws);
  emit({ ws, saving: 'saving', ...(undo ? { undo: { label: undo, ws: before }, notice: '' } : {}) });
  touch();
}
export const activeCase = (w: Workspace = state.ws): Case => w.cases.find((c) => c.id === w.active) ?? w.cases[0];
export function changeCase(fn: (c: Case) => void, opt: { log?: [string, string?]; undo?: string } = {}): void {
  change((w) => {
    const c = activeCase(w);
    fn(c);
    if (opt.log) c.log.push({ at: new Date().toISOString(), what: opt.log[0], why: opt.log[1] ?? '' });
  }, opt.undo);
}
export const undoLast = (): void => { if (state.undo) { emit({ ws: state.undo.ws, undo: null, saving: 'saving' }); touch(); say('Put back.'); } };
export const dismiss = (): void => emit({ undo: null, notice: '' });
/** A plain message clears itself. An undo bar stays until it is used, dismissed or replaced. */
export const say = (notice: string): void => { emit({ notice, undo: null }); window.setTimeout(() => { if (state.notice === notice) emit({ notice: '' }); }, 7000); };

/* ---- appearance ---- */
const dark = window.matchMedia('(prefers-color-scheme: dark)');
const paintMode = (mode: string) => { root.dataset.mode = mode === 'auto' ? (dark.matches ? 'dark' : 'light') : mode; };
dark.addEventListener('change', () => paintMode(state.mode));
/** Stored as the short id the other tools on the same site use (`chrono`, `phosphor`), so one choice applies to all. */
export function setDesign(design: string): void { root.dataset.design = design; set('eo-design', design.split('-')[0]); emit({ design }); }
export function setMode(mode: string): void { set('eo-mode', mode); paintMode(mode); emit({ mode }); }
export function setMinimal(on: boolean): void {
  if (on) root.dataset.minimal = ''; else delete root.dataset.minimal;
  set('eo-minimal', on ? '1' : '0');
  emit({ minimal: on });
}
document.addEventListener('keydown', (e) => {
  if (!e.altKey || e.ctrlKey || e.metaKey || e.code !== 'KeyM') return;
  const t = e.target as HTMLElement;
  if (t.closest?.('input, textarea, select, [contenteditable]')) return;
  e.preventDefault();
  setMinimal(!state.minimal);
});

/* ---- navigation ---- */
export const go = (screen: string, sub = ''): void => { location.hash = sub ? `/${screen}/${sub}` : `/${screen}`; };
window.addEventListener('hashchange', () => { const r = route(); const moved = r.screen !== state.screen; emit(r); if (moved) { window.scrollTo(0, 0); document.getElementById('main')?.focus({ preventScroll: true }); } });

/* ---- form drafts ---- */
const readDrafts = (): Record<string, unknown> => { try { return JSON.parse(get(DRAFTS) ?? '{}') as Record<string, unknown>; } catch { return {}; } };
/** Form state that survives a closed tab. Debounced by 600 ms and capped at 50 KB. */
export function useDraft<T extends object>(key: string, initial: T): [T, (patch: Partial<T>) => void, () => void] {
  const [v, setV] = useState<T>(() => ({ ...initial, ...(readDrafts()[key] as T | undefined) }));
  const t = useRef(0);
  const write = (value: T | null) => {
    const all = readDrafts();
    if (value) all[key] = value; else delete all[key];
    const s = JSON.stringify(all);
    if (s.length <= 50 * 1024) set(DRAFTS, s);
  };
  return [v,
    (patch) => setV((old) => { const next = { ...old, ...patch }; window.clearTimeout(t.current); t.current = window.setTimeout(() => write(next), 600); return next; }),
    () => { window.clearTimeout(t.current); write(null); setV(initial); }];
}

/* ---- analysis, off the main thread ---- */
export interface Result { analysis: Analysis; checks: Check[] }
let worker: Worker | null | undefined;
let seq = 0;
const waiting = new Map<number, { ok: (r: Result) => void; no: (e: Error) => void; c: Case }>();
const inline = (c: Case): Result => { const analysis = analyse(c); return { analysis, checks: runChecks(c, analysis) }; };
function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = new Worker(URL.createObjectURL(new Blob([workerCode], { type: 'text/javascript' })));
    worker.onmessage = (e: MessageEvent<{ id: number; result?: Result; error?: string }>) => {
      const w = waiting.get(e.data.id);
      waiting.delete(e.data.id);
      if (e.data.result) w?.ok(e.data.result); else w?.no(new Error(e.data.error));
    };
    // some browsers refuse workers on file:// pages. Finish the job on this thread instead.
    worker.onerror = () => { worker = null; for (const w of waiting.values()) try { w.ok(inline(w.c)); } catch (x) { w.no(x as Error); } waiting.clear(); };
  } catch { worker = null; }
  return worker;
}
const cache = new Map<string, Result>();
function compute(c: Case): Promise<Result> {
  const w = getWorker();
  if (!w) return new Promise((ok, no) => setTimeout(() => { try { ok(inline(c)); } catch (e) { no(e as Error); } }, 0));
  return new Promise((ok, no) => { const id = ++seq; waiting.set(id, { ok, no, c }); w.postMessage({ id, c }); });
}
export function useResult(c: Case): { result: Result | null; busy: boolean; failed: boolean } {
  // titles, notes and the signed-off figure do not change the numbers
  const key = useMemo(() => JSON.stringify([c.id, c.experts.map((e) => e.id), c.questions.map((q) => [q.id, q.kind, q.role, q.scale, q.truth]), c.answers, c.rule.kind, c.rule.own, c.tail]), [c]);
  const [shown, show] = useState<{ id: string; r: Result } | null>(() => (cache.has(key) ? { id: c.id, r: cache.get(key)! } : null));
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    setFailed(false);
    const hit = cache.get(key);
    if (hit) { show({ id: c.id, r: hit }); return; }
    const t = window.setTimeout(() => compute(c).then((r) => {
      cache.set(key, r);
      if (cache.size > 12) cache.delete(cache.keys().next().value!);
      if (live) show({ id: c.id, r });
    }, () => live && setFailed(true)), 120);
    return () => { live = false; window.clearTimeout(t); };
  }, [key]);
  const mine = shown?.id === c.id ? shown.r : null;
  return { result: cache.get(key) ?? mine, busy: !cache.has(key), failed };
}

export function download(name: string, data: string | Uint8Array<ArrayBuffer>, type = 'text/plain'): void {
  const url = URL.createObjectURL(new Blob([data], { type: `${type};charset=utf-8` }));
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
export const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'case';
