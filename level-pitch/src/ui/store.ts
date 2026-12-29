import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import packed from '../data/scorecards.bin.gz';
import { DEFAULTS, FIRST_YEAR, LAST_FULL_YEAR, type Config } from '../core/config.ts';
import { decode, rowsOf, FMT_KEYS, type Data, type Fmt, type Player } from '../core/data.ts';
import { buildLevels, levelYears, type Levels } from '../core/levels.ts';
import { innings } from '../core/board.ts';
import { FAB } from '../core/fours.ts';
import { career, type Career } from '../core/career.ts';
import { periodPar, spanText, union, type Rates, type Span } from '../core/period.ts';
import { verdict, type Metric, type Verdict } from '../core/compare.ts';

export type Kind = 'bat' | 'bowl';
export type View = 'home' | 'compare' | 'both' | 'card' | 'eras' | 'board' | 'method';
export interface State { view: View; kind: Kind; a: number; b: number; cfg: Config; minimal: boolean; mode: 'light' | 'dark'; drawer: boolean; ready: boolean; metric: Metric; deep: Deep; land: number; from: number; to: number; min: number; sum: boolean; card: number[]; fmts: Fmt[]; show: Kind | 'both'; day: boolean }
export type Deep = 'careers' | 'stress' | 'working';
const DEEP: readonly Deep[] = ['careers', 'stress', 'working'];

export let D: Data;
const slugs = new Map<string, number>(), names: string[] = [];
export const slugOf = (id: number) => names[id];
const listeners = new Set<() => void>();
const store = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage is optional */ } };
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };

let state: State = { view: 'home', kind: 'bat', a: 0, b: 0, cfg: DEFAULTS, minimal: 'minimal' in document.documentElement.dataset, mode: document.documentElement.dataset.mode === 'dark' ? 'dark' : 'light', drawer: false, ready: false, metric: 'avg', deep: 'careers', land: -1, from: 0, to: 0, min: 0, sum: false, card: [], fmts: [0, 1, 2], show: 'bat', day: false };
export const getState = () => state;
export function useStore(): State {
  const [, tick] = useState(0);
  const seen = useRef(state); seen.current = state;
  // Before paint, and with a second look, so a change that lands between render and subscription is not lost.
  useLayoutEffect(() => { const f = () => tick((n) => n + 1); listeners.add(f); if (seen.current !== state) f(); return () => { listeners.delete(f); }; }, []);
  return state;
}
export function set(p: Partial<State>, how: 'push' | 'replace' | 'none' = 'replace') {
  const was = state;
  // a minimum belongs to one ranking, so a new one starts from its usual
  if (state.ready && p.min === undefined && ((p.kind && p.kind !== was.kind) || (p.cfg && p.cfg.fmt !== was.cfg.fmt) || p.land !== undefined || p.from !== undefined)) p = { ...p, min: 0 };
  state = { ...state, ...p };
  if (p.minimal !== undefined) { if (p.minimal) document.documentElement.dataset.minimal = ''; else delete document.documentElement.dataset.minimal; store('level-pitch-summary', p.minimal ? '1' : '0'); }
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

const slug = (s: string) => s.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
/** The address holds the whole comparison, so a link reproduces it exactly. */
export const hrefTo = (p: Partial<State>) => hashOf({ ...state, ...p });
export function hashOf(s: State): string {
  const q = new URLSearchParams();
  for (const k of Object.keys(DEFAULTS) as (keyof Config)[]) if (k !== 'fmt' && s.cfg[k] !== DEFAULTS[k]) q.set(k, String(s.cfg[k]));
  if (s.view === 'compare' && s.deep !== 'careers') q.set('panel', s.deep);
  if (s.view === 'board') { if (s.land >= 0) q.set('country', slug(D.teams[s.land])); if (s.from) { q.set('from', String(s.from)); q.set('to', String(s.to)); } if (s.sum) q.set('by', 'total'); else if (s.metric !== 'avg') q.set('by', s.metric); if (s.min) q.set('min', String(s.min)); }
  if (s.view === 'card' && s.day) q.set('look', 'day');
  const base = s.view === 'home' ? '#/' : s.view === 'card' ? `#/card/${s.fmts.map((f) => FMT_KEYS[f]).join('+')}/${s.show}/${s.card.map((i) => names[i]).join('/')}` : s.view === 'compare' ? `#/compare/${FMT_KEYS[s.cfg.fmt]}/${s.kind}/${names[s.a]}/${names[s.b]}` : s.view === 'both' ? `#/both/${FMT_KEYS[s.cfg.fmt]}/${names[s.a]}/${names[s.b]}` : s.view === 'method' ? '#/method' : `#/${s.view}/${FMT_KEYS[s.cfg.fmt]}/${s.kind}`;
  return base + (q.size && s.view !== 'home' && s.view !== 'method' ? `?${q}` : '');
}
const CHOICES: Partial<Record<keyof Config, readonly (string | number | boolean)[]>> = { pool: [8, 10, 'all'], peers: ['top7', 'all'], smooth: ['raw', 'near', 'wide'], own: ['out', 'in'], strikeRate: ['ratio', 'points'], economy: ['ratio', 'compressed'], wickets: ['level', 'asBowled'], parYears: ['theirs', 'all'] };
export function parseHash(h: string): Partial<State> {
  const [path, query] = h.replace(/^#\/?/, '').split('?'), [v, f, ...rest] = path.split('/'), [k, a, b] = v === 'both' ? ['bat', ...rest] : rest;
  const view = (['compare', 'both', 'card', 'eras', 'board', 'method'] as const).find((x) => x === v) ?? 'home';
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
  if (view === 'both') delete out.kind;
  if (view === 'board') {
    const a = Number(q.get('from')), b = Number(q.get('to')), by = q.get('by') as Metric;
    out.land = D.teams.findIndex((t) => slug(t) === q.get('country')); [out.from, out.to] = Number.isInteger(a) && a >= FIRST_YEAR[cfg.fmt] && b >= a && b <= LAST_FULL_YEAR ? [a, b] : [0, 0];
    out.metric = metricsOf(out.kind!).includes(by) ? by : 'avg'; out.sum = q.get('by') === 'total';
    const n = Number(q.get('min')); out.min = Number.isInteger(n) && n >= 1 && n <= 20000 ? n : 0;
  }
  if (view === 'card') {
    const fm = FMT_KEYS.flatMap((x, i) => ((f ?? '').split('+').includes(x) ? [i as Fmt] : [])), ids = [...new Set(rest.slice(1).flatMap((x) => slugs.get(x) ?? []))].slice(0, 4);
    delete out.kind; cfg.fmt = fm[0] ?? 0; out.fmts = fm.length ? fm : [0, 1, 2]; out.show = k === 'bowl' || k === 'both' ? k : 'bat'; out.card = ids.length ? ids : FAB.map((n) => find(n).id); out.day = q.get('look') === 'day';
  }
  if (view === 'compare') out.deep = DEEP.find((x) => x === q.get('panel')) ?? 'careers';
  if (view === 'compare' || view === 'both') { out.a = slugs.get(a) ?? state.a; out.b = slugs.get(b) ?? state.b; }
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
export interface Pair { L: Levels; a: Career; b: Career; ref: Ref }
/** Par as it was played, over the years these careers cover or over every year, and the years themselves. */
export interface Ref { par: Rates; years: string }
/** Runs or wickets in every match of a format, whoever they came against. */
export const careerTotal = (pid: number, fmt: Fmt, kind: Kind) => rowsOf(D, pid, fmt, kind).reduce((n, r) => n + (kind === 'bat' ? D.bRuns[r] : D.wWkts[r]), 0);
export function refOf(L: Levels, cs: Career[], out: number[]): Ref {
  const spans: Span[] = L.cfg.parYears === 'all' ? [[levelYears(L)[0], LAST_FULL_YEAR]] : union(cs.map((c) => [c.years[0].year, c.years.at(-1)!.year]));
  return { par: periodPar(D, L, cs[0].kind, spans, out, L.cfg.byType && cs[0].kind === 'bowl' ? D.players[cs[0].pid].type : 0), years: spanText(spans) };
}
export function pairOf(cfg: Config, kind: Kind, a: number, b: number): Pair | null {
  const L = levelsFor(cfg), out = [a, b];
  let x = career(D, L, a, kind), y = career(D, L, b, kind);
  if (x && y && cfg.sameLength) {
    const first = Math.min(x.inns.length, y.inns.length);
    x = career(D, L, a, kind, { first }); y = career(D, L, b, kind, { first });
  }
  return x && y ? { L, a: x, b: y, ref: refOf(L, [x, y], out) } : null;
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
export const counts = (id: number, kind: Kind): number[] => innings(D, id, kind);

/** What a player is known for, from runs per wicket over every format. */
export function roleOf(id: number): Kind | 'both' {
  let r = 0, w = 0; for (const f of [0, 1, 2] as Fmt[]) { r += careerTotal(id, f, 'bat'); w += careerTotal(id, f, 'bowl'); }
  return w < 40 || r > 60 * w ? 'bat' : r < 8 * w ? 'bowl' : 'both';
}
/** The formats a card starts with: those where the players did enough to have an average, or all they played. */
export function formatsOf(ids: number[], show: Kind | 'both'): Fmt[] {
  const kinds: Kind[] = show === 'both' ? ['bat', 'bowl'] : [show], n = (f: Fmt, least: number) => ids.filter((p) => kinds.some((k) => counts(p, k)[f] >= least)).length, all = [0, 1, 2] as Fmt[];
  const good = all.filter((f) => n(f, 15) * 2 >= ids.length && n(f, 15) > 0); return good.length ? good : all.filter((f) => n(f, 1) > 0);
}
/** Opens a card for these players. A name tapped anywhere on the site comes here. */
export function openCard(ids: number[], show: Kind | 'both' = ids.length === 1 ? roleOf(ids[0]) : state.kind, fmts: Fmt[] = formatsOf(ids, show)) { set({ view: 'card', card: ids, show, fmts: fmts.length ? fmts : [0], cfg: { ...state.cfg, sameLength: false } }, 'push'); }

/** Opens the all-round page. The opening pair of the site hardly bowled, so it gives way to two who did both. */
export function openBoth() {
  const usual = state.a === find('Sachin Tendulkar').id && state.b === find('Virat Kohli').id;
  set({ view: 'both', ...(usual ? { a: find('Imran Khan').id, b: find('Ben Stokes').id, cfg: { ...state.cfg, fmt: 0 as Fmt } } : {}) }, 'push');
}

/** The lever: 0 is as played, 1 is on level. Kept apart from the store because it moves sixty times a second. */
let lever = 1, raf = 0;
const pulls = new Set<() => void>();
export const getLever = () => lever;
export function setLever(t: number) { lever = Math.min(1, Math.max(0, t)); pulls.forEach((f) => f()); }
/** The opening rise from the books to level happens once a visit, and never after the reader has touched a control. */
let intro: ReturnType<typeof setTimeout> | 0 | null = null;
export function playIntro() {
  if (intro !== null) return;
  if (still()) { intro = 0; setLever(1); return; }
  setLever(0);
  intro = setTimeout(() => { intro = 0; glide(1, 2200); }, 700);
}
/** The reader takes hold: whatever was moving stops, and stays stopped. */
export function takeHold() { if (intro) clearTimeout(intro); intro = 0; cancelAnimationFrame(raf); }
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
  useLayoutEffect(() => { const f = () => tick((n) => n + 1); pulls.add(f); return () => { pulls.delete(f); }; }, []);
  return lever;
}

export async function start() {
  const bytes = packed as Uint8Array<ArrayBuffer>;
  const buf = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  D = decode(buf);
  for (const p of D.players) {
    let s = `${slug(p.name)}${p.born ? `-${p.born}` : ''}`;
    if (s === 'steve-smith-1989') { slugs.set(s, p.id); s = 'steven-smith-1989'; } // the address used before the name was shortened, kept so that saved links still open
    if (slugs.has(s)) s += `-${p.id}`;
    slugs.set(s, p.id); names[p.id] = s;
  }
  state.a = find('Sachin Tendulkar').id; state.b = find('Virat Kohli').id;
  set({ ...parseHash(location.hash), ready: true }, 'none');
  const sync = () => { if (hashOf(state) !== location.hash) set(parseHash(location.hash), 'none'); };
  addEventListener('popstate', sync); addEventListener('hashchange', sync);
  (window as { navigation?: EventTarget }).navigation?.addEventListener('currententrychange', sync); // also catches history calls made by scripts
}
export const lastVisit = () => read('level-pitch-last');
