/** How sure can we be? Resamples each player's matches and adds the error in the index itself. */
import { WEIGHTS } from './config.ts';
import type { Career } from './career.ts';
import { NY, Y0, type Levels } from './levels.ts';

export type Metric = 'avg' | 'sr' | 'econ';
const DRAWS = 1000;

function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const normal = (r: () => number) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

/** Numerator and denominator of a levelled rate, one pair per year and opponent, because matches in a series share conditions. */
function parts(c: Career, k: Metric): [Float64Array, Float64Array, number] {
  const at = new Map<number, number>(), n: number[] = [], q: number[] = [];
  let scale = 1;
  const add = (m: number, a: number, b: number) => { let i = at.get(m); if (i === undefined) { at.set(m, i = n.length); n.push(0); q.push(0); } n[i] += a; q[i] += b; };
  if (c.kind === 'bat') {
    if (k === 'avg') for (const x of c.inns) add(x.year * 256 + x.opp, x.lRuns, x.out);
    else { scale = 100; for (const x of c.inns) if (x.balls >= 0) add(x.year * 256 + x.opp, x.srRuns, x.balls); }
  } else if (k === 'avg') for (const x of c.inns) add(x.year * 256 + x.opp, x.lRuns, x.lWkts);
  else if (k === 'econ') { scale = 6; for (const x of c.inns) add(x.year * 256 + x.opp, x.lRuns, x.lBalls); } else for (const x of c.inns) add(x.year * 256 + x.opp, x.lBalls, x.lWkts);
  return [Float64Array.from(n), Float64Array.from(q), scale];
}
export function draws(c: Career, k: Metric): Float64Array {
  const [n, q, s] = parts(c, k), r = rng(c.pid * 7919 + 17), out = new Float64Array(DRAWS), N = n.length;
  for (let j = 0; j < DRAWS; j++) {
    let a = 0, b = 0;
    for (let i = 0; i < N; i++) { const x = (r() * N) | 0; a += n[x]; b += q[x]; }
    out[j] = b > 0 ? (s * a) / b : a > 0 ? Infinity : NaN; // never out in this draw: ahead of anyone
  }
  return out;
}

/** Error constant of a yearly index, [Test, ODI, T20I], from the review team's resampling of whole series. */
const C = { bat: { avg: [0.36, 0.34, 0.37], sr: [0.19, 0.21, 0.23], econ: [0, 0, 0] }, bowl: { avg: [0.34, 0.35, 0.35], econ: [0.19, 0.2, 0.21], sr: [0.31, 0.25, 0.25] } };
function influence(c: Career, L: Levels): Float64Array {
  const v = new Float64Array(NY), w = WEIGHTS[L.cfg.smooth];
  const share: [number, number][] = c.kind === 'bat' ? c.years.map((y) => [y.year, y.runs]) : c.years.map((y) => [y.year, y.wkts + 0.1]);
  const tot = share.reduce((t, x) => t + x[1], 0);
  for (const [y, s] of share) spread(v, L, w, y, s / tot);
  return v;
}
function spread(v: Float64Array, L: Levels, w: number[], y: number, share: number) {
  let s = 0;
  for (let j = 1 - w.length; j < w.length; j++) s += w[Math.abs(j)] * (L.matches[y + j - Y0] ?? 0);
  if (s) for (let j = 1 - w.length; j < w.length; j++) if (y + j >= Y0 && y + j < Y0 + NY) v[y + j - Y0] += (share * w[Math.abs(j)]) / s;
}
const constant = (c: Career, L: Levels, k: Metric, y: number) => {
  const v = C[c.kind][k][L.cfg.fmt], wicket = k === 'avg' || (k === 'sr' && c.kind === 'bowl');
  return L.cfg.fmt === 0 && wicket ? Math.max(v, y < 1915 ? 0.65 : y < 1950 ? 0.4 : 0) : v;
};
const mid = (c: Career) => c.years[c.years.length >> 1].year;
/** Standard error, as a fraction, of the index that carries this career to the level year. */
export function indexError(c: Career, L: Levels, k: Metric): number {
  const v = influence(c, L), t = new Float64Array(NY);
  spread(t, L, WEIGHTS[L.cfg.smooth], L.cfg.level, 1);
  let s = 0;
  for (let i = 0; i < NY; i++) s += L.matches[i] * (v[i] - t[i]) ** 2;
  return constant(c, L, k, mid(c)) * Math.sqrt(s);
}
/** The same, for the ratio of two careers. The level year cancels, and so does any shared era. */
export function pairError(a: Career, b: Career, L: Levels, k: Metric): number {
  const u = influence(a, L), v = influence(b, L);
  let s = 0;
  for (let i = 0; i < NY; i++) s += L.matches[i] * (u[i] - v[i]) ** 2;
  return Math.max(constant(a, L, k, mid(a)), constant(b, L, k, mid(b))) * Math.sqrt(s);
}

/** What the review team could show about each index: does a player's own rate move with it, inside his career? */
export type Evidence = 'proven' | 'supported' | 'mixed' | 'convention';
export const EVIDENCE: Record<'bat' | 'bowl', Record<Metric, Evidence[]>> = {
  bat: { avg: ['supported', 'supported', 'convention'], sr: ['supported', 'proven', 'mixed'], econ: ['convention', 'convention', 'convention'] },
  bowl: { avg: ['mixed', 'convention', 'convention'], econ: ['supported', 'mixed', 'convention'], sr: ['convention', 'convention', 'convention'] },
};

export interface Band { lo: number; hi: number }
export type Call = 'none' | 'tie' | 'lean' | 'clear';
export interface Verdict { p: number; call: Call; capped: boolean; ahead: 'a' | 'b'; a: Band; b: Band }
const band = (x: Float64Array): Band => { const s = Float64Array.from(x).filter((v) => !Number.isNaN(v)).sort(); return { lo: s[Math.floor(s.length * 0.05)], hi: s[Math.floor(s.length * 0.95)] }; };

/** Ten matches with the bat or the ball in hand and, where the rate needs them, ten dismissals or wickets. */
export function enough(c: Career, k: Metric): boolean {
  if (c.raw.used < 10) return false;
  if (c.kind === 'bat') return k === 'avg' ? c.raw.outs >= 10 && c.raw.runs > 0 : c.raw.ballsKnown >= 0.5 && c.raw.runs > 0;
  return k === 'econ' || c.raw.wkts >= 10;
}

export function verdict(a: Career, b: Career, L: Levels, k: Metric): Verdict {
  const low = a.kind === 'bowl', x = draws(a, k), y = draws(b, k), e = pairError(a, b, L, k), r = rng(4242);
  const ea = indexError(a, L, k), eb = indexError(b, L, k);
  let win = 0, n = 0;
  for (let i = 0; i < DRAWS; i++) {
    const q = x[i] === y[i] ? 0 : Math.log(x[i] / y[i]) + e * normal(r);
    if (Number.isNaN(q)) continue;
    n++; win += q === 0 ? 0.5 : (low ? q < 0 : q > 0) ? 1 : 0;
  }
  const p = n ? win / n : 0.5, m = Math.max(p, 1 - p), doubt = ['mixed', 'convention'].includes(EVIDENCE[a.kind][k][L.cfg.fmt]) && Math.abs(mid(a) - mid(b)) >= 10;
  let call: Call = !enough(a, k) || !enough(b, k) ? 'none' : m < 0.84 ? 'tie' : m < 0.975 ? 'lean' : 'clear';
  const capped = call === 'clear' && doubt;
  if (capped) call = 'lean';
  return { p, ahead: p >= 0.5 ? 'a' : 'b', call, capped, a: band(x.map((v) => v * Math.exp(ea * normal(r)))), b: band(y.map((v) => v * Math.exp(eb * normal(r)))) };
}
