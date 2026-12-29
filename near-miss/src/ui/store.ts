import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import coast from '../data/coast.json' with { type: 'json' };
import type { Breaker } from '../core/breaker.ts';
import type { Check } from '../core/checks.ts';
import { readCase } from '../core/io.ts';
import type { Lead } from '../core/lead.ts';
import type { Case } from '../core/model.ts';
import { PRESETS } from '../core/presets.ts';
import { record, type Record as Rec } from '../core/record.ts';
import { assemble, inPeriod, type Matrix, weights } from '../core/run.ts';
import { type RawStorm, STORMS } from '../core/storms.ts';
import { handle, type Spec, type Task } from '../task.ts';

export interface Workspace { v: 1; active: string; storm: string; cases: Case[] }
const KEY = 'near-miss:v1';
export const DESIGNS = [
  ['marginalia-boardroom', 'Marginalia Boardroom'], ['chrono-swiss', 'Chrono Swiss'], ['phosphor-putty', 'Phosphor Putty'],
  ['travertine-moss', 'Travertine Moss'], ['specimen-lab-04', 'Specimen Lab 04'],
] as const;
interface State { ws: Workspace; undo: { label: string; ws: Workspace } | null; notice: string; saving: 'saved' | 'saving' | 'blocked'; design: string; mode: string; minimal: boolean; screen: string }

const get = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k: string, v: string | null): boolean => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); return true; } catch { return false; } };
export const fresh = (): Workspace => ({ v: 1, active: PRESETS[0].id, storm: '', cases: structuredClone(PRESETS) });
export function readWorkspace(x: unknown): Workspace {
  const w = x as Partial<Workspace> | null;
  if (!w || w.v !== 1 || !Array.isArray(w.cases) || !w.cases.length || w.cases.length > 200) throw new Error('not a workspace');
  const cases = w.cases.map((c) => { const p = PRESETS.find((q) => q.id === c?.id); return { ...readCase(c), id: p ? p.id : String(c.id).replace(/[^\w-]/g, '').slice(0, 40) || 'case', example: !!p && c.example === true }; });
  const ids = new Set<string>(); for (const c of cases) { while (ids.has(c.id)) c.id += 'x'; ids.add(c.id); }
  return { v: 1, cases, active: ids.has(String(w.active)) ? String(w.active) : cases[0].id, storm: STORMS.some((s) => s.id === w.storm) ? String(w.storm) : '' };
}
let loadNotice = '';
function load(): Workspace {
  const raw = get(KEY);
  if (!raw) return fresh();
  try { return readWorkspace(JSON.parse(raw)); } catch {
    set(`${KEY}:unreadable`, raw);
    loadNotice = 'Your saved work could not be read, so the examples are showing. The unreadable copy has been kept in this browser.';
    return fresh();
  }
}
const route = () => location.hash.replace(/^#\/?/, '').split('/')[0] || 'storm';
const root = document.documentElement;
let state: State = { ws: load(), undo: null, notice: loadNotice, saving: set('near-miss:probe', '1') && set('near-miss:probe', null) ? 'saved' : 'blocked', design: root.dataset.design ?? DESIGNS[0][0], mode: get('eo-mode') ?? 'auto', minimal: 'minimal' in root.dataset, screen: route() };
const subs = new Set<() => void>();
const emit = (next: Partial<State>) => { state = { ...state, ...next }; subs.forEach((f) => f()); };
export const getState = (): State => state;
export function useStore(): State {
  const [, tick] = useState(0);
  useEffect(() => { const f = () => tick((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return state;
}
let timer = 0;
const flush = () => { window.clearTimeout(timer); timer = 0; emit({ saving: set(KEY, JSON.stringify(state.ws)) ? 'saved' : 'blocked' }); };
const touch = () => { window.clearTimeout(timer); timer = window.setTimeout(flush, 600); };
window.addEventListener('pagehide', () => { if (timer) flush(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && timer) flush(); });

/** Pass `undo` for anything destructive: the person gets an undo bar, never a blocking dialog. */
export function change(fn: (w: Workspace) => void, undo?: string): void {
  const before = state.ws, ws = { ...before, cases: [...before.cases] };
  fn(ws);
  emit({ ws, saving: 'saving', ...(undo ? { undo: { label: undo, ws: before }, notice: '' } : {}) });
  touch();
}
export const activeCase = (w: Workspace = state.ws): Case => w.cases.find((c) => c.id === w.active) ?? w.cases[0];
export function changeCase(patch: Partial<Case>, opt: { log?: { what: string; from: string; to: string; why?: string }[]; undo?: string } = {}): void {
  change((w) => {
    const i = w.cases.indexOf(activeCase(w)), c = w.cases[i];
    const log = opt.log?.map((l) => ({ ...l, why: l.why ?? '', at: new Date().toISOString().slice(0, 16).replace('T', ' ') })) ?? [];
    w.cases[i] = { ...c, ...patch, log: [...c.log, ...log] };
  }, opt.undo);
}
export const pickStorm = (id: string): void => change((w) => { w.storm = id; });
export const undoLast = (): void => { if (state.undo) { emit({ ws: state.undo.ws, undo: null, saving: 'saving' }); touch(); say('Put back.'); } };
export const dismiss = (): void => emit({ undo: null, notice: '' });
export const say = (notice: string): void => { emit({ notice, undo: null }); window.setTimeout(() => { if (state.notice === notice) emit({ notice: '' }); }, 7000); };

const dark = window.matchMedia('(prefers-color-scheme: dark)');
const paintMode = (mode: string) => { root.dataset.mode = mode === 'auto' ? (dark.matches ? 'dark' : 'light') : mode; };
dark.addEventListener('change', () => { paintMode(state.mode); emit({}); });
/** Stored as the short id the other tools on the same site use, so one choice applies to all. */
export function setDesign(design: string): void { root.dataset.design = design; set('eo-design', design.split('-')[0]); emit({ design }); }
export function setMode(mode: string): void { set('eo-mode', mode); paintMode(mode); emit({ mode }); }
export function setMinimal(on: boolean): void { if (on) root.dataset.minimal = ''; else delete root.dataset.minimal; set('eo-minimal', on ? '1' : '0'); emit({ minimal: on }); }
document.addEventListener('keydown', (e) => {
  if (!e.altKey || e.ctrlKey || e.metaKey || e.code !== 'KeyM') return;
  if ((e.target as HTMLElement).closest?.('input:not([type=range]), textarea, select, [contenteditable]')) return;
  e.preventDefault(); setMinimal(!state.minimal);
});
export const go = (screen: string): void => { location.hash = `/${screen}`; };
window.addEventListener('hashchange', () => { const r = route(), moved = r !== state.screen; emit({ screen: r }); if (moved) { window.scrollTo(0, 0); document.getElementById('main')?.focus({ preventScroll: true }); } });

/* ---- form drafts: debounced by 600 ms, capped at 50 KB ---- */
const DRAFTS = 'near-miss:drafts';
const readDrafts = (): Record<string, string> => { try { return JSON.parse(get(DRAFTS) ?? '{}') as Record<string, string>; } catch { return {}; } };
export function useDraft(key: string, initial: string): [string, (v: string) => void, () => void] {
  const [v, setV] = useState(() => readDrafts()[key] ?? initial), t = useRef(0);
  const write = (x: string | null) => { const all = readDrafts(); if (x === null) delete all[key]; else all[key] = x; const s = JSON.stringify(all); if (s.length <= 50 * 1024) set(DRAFTS, s); };
  return [v, (x) => { setV(x); window.clearTimeout(t.current); t.current = window.setTimeout(() => write(x), 600); }, () => { window.clearTimeout(t.current); write(null); setV(initial); }];
}

/* ---- the engine, on several workers started from this very script ---- */
const SOURCE = (globalThis as { nearMissSource?: string }).nearMissSource ?? '';
const N = Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 4) - 1));
interface Job { id: number; task: Task; ok: (x: unknown) => void; no: (e: Error) => void }
interface Hand { w: Worker; job: Job | null }
let hands: Hand[] | null = null, seq = 0;
const queue: Job[] = [];
const local = (j: Job) => window.setTimeout(() => { try { j.ok(handle(j.task)); } catch (e) { j.no(e as Error); } }, 0);
function giveUp() { const hs = hands ?? []; hands = []; for (const h of hs) { h.w.terminate(); if (h.job) local(h.job); } for (const j of queue.splice(0)) local(j); }
function start() {
  hands = [];
  try {
    for (let i = 0; i < N; i++) {
      const h: Hand = { w: new Worker(SOURCE), job: null };
      h.w.onmessage = (e: MessageEvent<{ id: number; ok?: unknown; error?: string }>) => { const j = h.job; h.job = null; pump(); if (j) { if (e.data.error) j.no(new Error(e.data.error)); else j.ok(e.data.ok); } };
      h.w.onerror = (e) => { e.preventDefault(); giveUp(); }; // some browsers refuse workers on file:// pages
      hands.push(h);
    }
  } catch { giveUp(); }
}
function pump() { for (const h of hands ?? []) if (!h.job) { const j = queue.shift(); if (!j) return; h.job = j; h.w.postMessage({ id: j.id, task: j.task }); } }
function send<T>(task: Task): Promise<T> {
  if (!hands) start();
  return new Promise((ok, no) => { const j: Job = { id: ++seq, task, ok: ok as (x: unknown) => void, no }; if (!hands!.length) local(j); else { queue.push(j); pump(); } });
}
const deal = (idx: number[], n: number): number[][] => { const out: number[][] = Array.from({ length: Math.min(n, idx.length) }, () => []); idx.forEach((x, i) => out[i % out.length].push(x)); return out; };

const spec = (c: Case): Spec => ({ kind: c.kind, locs: c.locs, damage: c.damage });
const bookKey = (c: Case): string => (c.kind === 'coast' ? `coast|${c.damage}` : JSON.stringify([c.locs.map((l) => [l.lat, l.lon, l.tiv, l.ded]), c.damage]));
const memo = new Map<string, Promise<unknown>>(), done = new Map<string, unknown>();
function once<T>(key: string, make: () => Promise<T>): Promise<T> {
  let p = memo.get(key) as Promise<T> | undefined;
  if (!p) {
    p = make(); memo.set(key, p);
    p.then((x) => { done.set(key, x); }, () => memo.delete(key));
    if (memo.size > 40) { const k = memo.keys().next().value!; memo.delete(k); done.delete(k); }
  }
  return p;
}
function useAsync<T>(key: string, make: () => Promise<T>): { value: T | null; busy: boolean; failed: boolean } {
  const [, tick] = useState(0), [bad, setBad] = useState(''), old = useRef<T | null>(null);
  useEffect(() => {
    if (!key || done.has(key)) return;
    let live = true;
    const t = window.setTimeout(() => once(key, make).then(() => live && tick((n) => n + 1), () => live && setBad(key)), 60);
    return () => { live = false; window.clearTimeout(t); };
  }, [key]);
  const hit = done.get(key) as T | undefined;
  if (hit !== undefined) old.current = hit;
  return { value: hit ?? old.current, busy: !!key && hit === undefined && bad !== key, failed: bad === key && !!key };
}

/** The whole-coast losses were priced once, at build time, and are only unpacked here. */
async function coastMatrix(from: number, lead: Lead, damage: number): Promise<Matrix> {
  const bin = Uint8Array.from(atob(coast.packed[String(lead) as '48']), (c) => c.charCodeAt(0));
  const raw = new Uint8Array(await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  const w = weights(lead), m = w.length, storms = inPeriod(from), first = storms[0], gross = new Float32Array(storms.length * m);
  const value = Float32Array.from({ length: 256 }, (_, i) => (i ? coast.floor * Math.exp((i - 1) * coast.step) * damage : 0));
  for (let i = 0; i < gross.length; i++) gross[i] = value[raw[first * m + i]];
  return { lead, from, storms, m, w, gross: [gross], actual: [Float32Array.from(storms, (s) => coast.actual[s] * damage)] };
}
function matrix(c: Case, lead: Lead): Promise<Matrix> {
  if (c.kind === 'coast') return coastMatrix(c.from, lead, c.damage);
  const idx = inPeriod(c.from), key = bookKey(c);
  if (!c.locs.length) return Promise.resolve(assemble(c.from, lead, []));
  return Promise.all(deal(idx, N * 3).map((part) => send<{ idx: number[]; out: { gross: Float32Array[]; actual: Float32Array[] } }>({ t: 'run', key, spec: spec(c), idx: part, lead }))).then((parts) => assemble(c.from, lead, parts));
}
const mKey = (c: Case, lead: Lead) => `m|${c.from}|${lead}|${bookKey(c)}`;
export const getMatrix = (c: Case, lead: Lead = c.lead): Promise<Matrix> => once(mKey(c, lead), () => matrix(c, lead));
export interface Result { x: Matrix; r: Rec }
export function useResult(c: Case): { res: Result | null; busy: boolean; failed: boolean } {
  const key = useMemo(() => mKey(c, c.lead), [c.locs, c.damage, c.from, c.lead, c.kind]);
  const a = useAsync(key, () => matrix(c, c.lead));
  const res = useMemo(() => (a.value ? { x: a.value, r: record(a.value, c.attach, c.limit) } : null), [a.value, c.attach, c.limit]);
  return { res, busy: a.busy, failed: a.failed };
}
/** The other rewinds fill in one at a time, so the first answers show while the rest are still running. */
export function useLeads(c: Case, leads: readonly Lead[]): (Rec | null)[] {
  const [, tick] = useState(0), keys = leads.map((l) => mKey(c, l));
  useEffect(() => { let live = true; for (const l of leads) getMatrix(c, l).then(() => live && tick((n) => n + 1), () => {}); return () => { live = false; }; }, [keys.join()]);
  const found = keys.map((k) => done.get(k) as Matrix | undefined), n = found.map((x) => (x ? 1 : 0)).join('');
  return useMemo(() => found.map((x) => (x ? record(x, c.attach, c.limit) : null)), [n, keys.join(), c.attach, c.limit]);
}

/** Storms worth searching: those that did not reach the layer but whose siblings can, likeliest first. */
export const candidates = (c: Case, r: Rec): number[] => r.rows.filter((q) => q.actual <= c.attach && q.attach > 0.002).sort((a, b) => b.attach - a.attach).slice(0, c.kind === 'coast' ? 8 : 16).map((q) => q.storm);
export function getBreakers(c: Case, r: Rec): Promise<Breaker[]> {
  const key = bookKey(c);
  return once(`b|${c.from}|${c.lead}|${c.attach}|${key}`, () => Promise.all(candidates(c, r).map((i) => send<(Breaker | null)[]>({ t: 'break', key, spec: spec(c), idx: [i], lead: c.lead, target: c.attach })))
    .then((b) => b.flat().filter((q): q is Breaker => !!q).sort((p, q) => p.d - q.d)));
}
export function useBreakers(c: Case, res: Result | null, busy: boolean): { list: Breaker[] | null; busy: boolean } {
  const key = res && !busy ? `b|${c.from}|${c.lead}|${c.attach}|${bookKey(c)}` : '';
  const a = useAsync(key, () => getBreakers(c, res!.r));
  return { list: a.busy || !key ? null : a.value, busy: a.busy };
}
/** The nearest layer-breaking version of one storm, for storms outside the short list too. */
export function useBreaker(c: Case, storm: number, on: boolean): { b: Breaker | null; busy: boolean } {
  const key = on ? `o|${storm}|${c.lead}|${c.attach}|${bookKey(c)}` : '';
  const a = useAsync(key, () => send<(Breaker | null)[]>({ t: 'break', key: bookKey(c), spec: spec(c), idx: [storm], lead: c.lead, target: c.attach }).then((q) => ({ b: q[0], storm })));
  return { b: key && !a.busy && a.value?.storm === storm ? a.value.b : null, busy: a.busy };
}
export function getChecks(c: Case, x: Matrix): Promise<Check[]> {
  return once(`c|${mKey(c, c.lead)}|${c.attach}|${c.limit}`, () => send<Check[]>({ t: 'check', key: bookKey(c), spec: spec(c), x, attach: c.attach, limit: c.limit, lead: c.lead, draws: c.kind === 'coast' ? 600 : 4000 }));
}
export function useChecks(c: Case, res: Result | null, busy: boolean): Check[] | null {
  const a = useAsync(res && !busy ? `c|${mKey(c, c.lead)}|${c.attach}|${c.limit}` : '', () => getChecks(c, res!.x));
  return a.busy ? null : a.value;
}
/** The storm on show: the person's choice, or the one with most siblings in the layer that did not itself reach it. */
export function useStorm(c: Case, r: Rec | null): { storm: RawStorm; i: number } {
  const { ws } = useStore();
  return useMemo(() => {
    let i = STORMS.findIndex((s) => s.id === ws.storm && s.y >= c.from);
    if (i < 0 && r) { const q = [...r.rows].sort((a, b) => (b.actual <= c.attach ? b.attach : 0) - (a.actual <= c.attach ? a.attach : 0) || b.mean - a.mean)[0]; i = q ? q.storm : STORMS.length - 1; }
    if (i < 0) i = STORMS.length - 1;
    return { storm: STORMS[i], i };
  }, [ws.storm, c, r]);
}

export function download(name: string, data: string | Uint8Array<ArrayBuffer>, type = 'text/plain'): void {
  const url = URL.createObjectURL(new Blob([data], { type: typeof data === 'string' ? `${type};charset=utf-8` : type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
export const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'case';
