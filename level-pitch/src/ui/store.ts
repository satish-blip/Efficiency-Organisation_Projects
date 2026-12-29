import { useEffect, useState } from 'preact/hooks';
import packed from '../data/scorecards.bin.gz';
import { DEFAULTS, type Config } from '../core/config.ts';
import { decode, FMT_KEYS, type Data, type Fmt, type Player } from '../core/data.ts';
import { buildLevels, levelYears, type Levels } from '../core/levels.ts';
import { career, type Career } from '../core/career.ts';
import { verdict, type Metric, type Verdict } from '../core/compare.ts';

export type Kind = 'bat' | 'bowl';
export type View = 'home' | 'compare' | 'eras' | 'board' | 'method';
export interface State { view: View; kind: Kind; a: number; b: number; cfg: Config; minimal: boolean; mode: 'light' | 'dark'; drawer: boolean; ready: boolean; metric: Metric }

export let D: Data;
const slugs = new Map<string, number>(), names: string[] = [];
export const slugOf = (id: number) => names[id];
const listeners = new Set<() => void>();
const store = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage is optional */ } };
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };

let state: State = { view: 'home', kind: 'bat', a: 0, b: 0, cfg: DEFAULTS, minimal: 'minimal' in document.documentElement.dataset, mode: document.documentElement.dataset.mode === 'light' ? 'light' : 'dark', drawer: false, ready: false, metric: 'avg' };
export const getState = () => state;
export function useStore(): State {
  const [, tick] = useState(0);
  useEffect(() => { const f = () => tick((n) => n + 1); listeners.add(f); return () => { listeners.delete(f); }; }, []);
  return state;
}
export function set(p: Partial<State>, how: 'push' | 'replace' | 'none' = 'replace') {
  const was = state;
  state = { ...state, ...p };
  if (p.minimal !== undefined) { if (p.minimal) document.documentElement.dataset.minimal = ''; else delete document.documentElement.dataset.minimal; store('eo-minimal', p.minimal ? '1' : '0'); }
  if (p.mode) { document.documentElement.dataset.mode = p.mode; store('level-pitch-mode', p.mode); }
  if (state.ready && how !== 'none') {
    const h = hashOf(state);
    if (h !== location.hash) history[how === 'push' ? 'pushState' : 'replaceState'](null, '', h);
    store('level-pitch-last', h);
  }
  if (was.view !== state.view) scrollTo(0, 0);
  listeners.forEach((f) => f());
}
export const setCfg = (p: Partial<Config>) => {
  const cfg = { ...state.cfg, ...p };
  const ys = levelYears(levelsFor(cfg));
  if (!ys.includes(cfg.level)) cfg.level = ys.reduce((b, y) => (Math.abs(y - cfg.level) < Math.abs(b - cfg.level) ? y : b));
  set({ cfg });
};

/** The address holds the whole comparison, so a link reproduces it exactly. */
export function hashOf(s: State): string {
  const q = new URLSearchParams();
  for (const k of Object.keys(DEFAULTS) as (keyof Config)[]) if (k !== 'fmt' && s.cfg[k] !== DEFAULTS[k]) q.set(k, String(s.cfg[k]));
  const base = s.view === 'home' ? '#/' : s.view === 'compare' ? `#/compare/${FMT_KEYS[s.cfg.fmt]}/${s.kind}/${names[s.a]}/${names[s.b]}` : s.view === 'method' ? '#/method' : `#/${s.view}/${FMT_KEYS[s.cfg.fmt]}/${s.kind}`;
  return base + (q.size && s.view !== 'home' && s.view !== 'method' ? `?${q}` : '');
}
const CHOICES: Partial<Record<keyof Config, readonly (string | number | boolean)[]>> = { pool: [8, 10, 'all'], peers: ['top7', 'all'], smooth: ['raw', 'near', 'wide'], own: ['out', 'in'], strikeRate: ['ratio', 'points'], economy: ['ratio', 'compressed'], wickets: ['level', 'asBowled'] };
export function parseHash(h: string): Partial<State> {
  const [path, query] = h.replace(/^#\/?/, '').split('?'), [v, f, k, a, b] = path.split('/');
  const view = (['compare', 'eras', 'board', 'method'] as const).find((x) => x === v) ?? 'home';
  const cfg: Config = { ...DEFAULTS, fmt: Math.max(0, FMT_KEYS.indexOf(f as 'odi')) as Fmt };
  if (!f) cfg.fmt = DEFAULTS.fmt;
  const q = new URLSearchParams(query);
  for (const key of Object.keys(DEFAULTS) as (keyof Config)[]) {
    const x = q.get(key);
    if (x === null || key === 'fmt') continue;
    const d = DEFAULTS[key], val = typeof d === 'boolean' ? x === 'true' : key === 'level' ? Number(x) : (CHOICES[key]?.find((c) => String(c) === x) ?? d);
    if (key !== 'level' || Number.isInteger(val)) (cfg as unknown as Record<string, unknown>)[key] = val;
  }
  const ys = levelYears(levelsFor(cfg));
  if (!ys.includes(cfg.level)) cfg.level = ys.at(-1)!;
  const out: Partial<State> = { view, cfg, kind: k === 'bowl' ? 'bowl' : 'bat', drawer: false };
  if (view === 'compare') { out.a = slugs.get(a) ?? state.a; out.b = slugs.get(b) ?? state.b; }
  return out;
}

const cache = new Map<string, Levels>();
/** Pars depend on six choices only; the rest act on the player. */
export function levelsFor(cfg: Config): Levels {
  const k = [cfg.fmt, cfg.pool, cfg.peers, cfg.opposition].join();
  let L = cache.get(k);
  if (!L) { if (cache.size > 14) cache.delete(cache.keys().next().value!); cache.set(k, L = buildLevels(D, cfg)); }
  return { ...L, cfg };
}
export interface Pair { L: Levels; a: Career; b: Career }
export function pairOf(cfg: Config, kind: Kind, a: number, b: number): Pair | null {
  const L = levelsFor(cfg), out = [a, b];
  let x = career(D, L, a, kind, { out }), y = career(D, L, b, kind, { out });
  if (x && y && cfg.sameLength) {
    const first = Math.min(x.inns.length, y.inns.length);
    x = career(D, L, a, kind, { out, first }); y = career(D, L, b, kind, { out, first });
  }
  return x && y ? { L, a: x, b: y } : null;
}
const memo = new Map<string, unknown>();
export function once<T>(key: string, f: () => T): T {
  if (!memo.has(key)) { if (memo.size > 60) memo.delete(memo.keys().next().value!); memo.set(key, f()); }
  return memo.get(key) as T;
}
export const pairKey = (cfg: Config, kind: Kind, a: number, b: number) => `${JSON.stringify(cfg)}|${kind}|${a}|${b}`;
export const pair = (cfg: Config, kind: Kind, a: number, b: number) => once(`p${pairKey(cfg, kind, a, b)}`, () => pairOf(cfg, kind, a, b));
export const metricsOf = (k: Kind): Metric[] => (k === 'bat' ? ['avg', 'sr'] : ['avg', 'econ', 'sr']);
export const verdicts = (cfg: Config, kind: Kind, a: number, b: number) => once(`v${pairKey(cfg, kind, a, b)}`, () => {
  const p = pair(cfg, kind, a, b);
  return p ? (Object.fromEntries(metricsOf(kind).map((m) => [m, verdict(p.a, p.b, p.L, m)])) as Record<Metric, Verdict>) : null;
});

export const find = (name: string): Player => D.players.filter((p) => p.name === name).sort((x, y) => size(y.id) - size(x.id))[0];
export const size = (id: number) => D.bAt[id + 1] - D.bAt[id] + D.wAt[id + 1] - D.wAt[id];
/** innings per format for the player picker */
export function counts(id: number, kind: Kind): number[] {
  const n = [0, 0, 0], at = kind === 'bat' ? D.bAt : D.wAt, rows = kind === 'bat' ? D.bRows : D.wRows, m = kind === 'bat' ? D.bM : D.wM;
  for (let k = at[id]; k < at[id + 1]; k++) n[D.mFmt[m[rows[k]]]]++;
  return n;
}

/** The lever: 0 is as played, 1 is on level. Kept apart from the store because it moves sixty times a second. */
let lever = 1, raf = 0;
const pulls = new Set<() => void>();
export const getLever = () => lever;
export function setLever(t: number) { lever = Math.min(1, Math.max(0, t)); pulls.forEach((f) => f()); }
export const still = () => state.minimal || matchMedia('(prefers-reduced-motion: reduce)').matches;
export function glide(to: number, ms = 1500, from = lever) {
  cancelAnimationFrame(raf);
  if (still()) { setLever(to); return; }
  const t0 = performance.now(), a = from;
  const step = (now: number) => {
    const u = Math.min(1, (now - t0) / ms), e = u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2;
    setLever(a + (to - a) * e);
    if (u < 1) raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
}
export function useLever(): number {
  const [, tick] = useState(0);
  useEffect(() => { const f = () => tick((n) => n + 1); pulls.add(f); return () => { pulls.delete(f); }; }, []);
  return lever;
}

export async function start() {
  const bytes = packed as Uint8Array<ArrayBuffer>;
  const buf = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  D = decode(buf);
  for (const p of D.players) {
    let s = `${p.name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}${p.born ? `-${p.born}` : ''}`;
    if (slugs.has(s)) s += `-${p.id}`;
    slugs.set(s, p.id); names[p.id] = s;
  }
  state.a = find('Sachin Tendulkar').id; state.b = find('Virat Kohli').id;
  set({ ...parseHash(location.hash), ready: true }, 'none');
  addEventListener('popstate', () => set(parseHash(location.hash), 'none'));
  addEventListener('hashchange', () => { if (hashOf(state) !== location.hash) set(parseHash(location.hash), 'none'); });
}
export const lastVisit = () => read('level-pitch-last');
