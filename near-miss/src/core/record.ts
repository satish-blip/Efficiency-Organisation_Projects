import { layerLoss } from './model.ts';
import type { Matrix } from './run.ts';
import { LAST_YEAR, STORMS } from './storms.ts';

export function rng(seed: number): () => number {
  let s = seed | 0;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export interface Row { storm: number; actual: number; paid: number; mean: number; meanPaid: number; attach: number; worse: number; p95: number }
export interface Year { y: number; paid: number; rewound: number; quiet: number }
export interface Career { n: number; raw: number; rewound: number; lo: number; hi: number }
export interface Record {
  years: number; rows: Row[]; byYear: Year[];
  paid: number; rewound: number; lo: number; hi: number;
  /** chance that a year brings at least one layer loss */
  hitRaw: number; hit: number; hitLo: number; hitHi: number; hits: number;
}

const wq = (g: Float32Array, a: number, w: Float64Array, q: number): number => {
  const o = Array.from(w.keys()).sort((x, y) => g[a + x] - g[a + y]); let s = 0;
  for (const i of o) { s += w[i]; if (s >= q) return g[a + i]; }
  return g[a + o[o.length - 1]];
};

export function rowOf(x: Matrix, i: number, attach: number, limit: number, curve: number): Row {
  const g = x.gross[curve], a = i * x.m, act = x.actual[curve][i];
  let mean = 0, mp = 0, at = 0, worse = 0, any = false;
  for (let b = 0; b < x.m; b++) {
    const v = g[a + b], w = x.w[b];
    if (v > 0) { any = true; mean += w * v; mp += w * layerLoss(v, attach, limit); if (v > attach) at += w; if (v > act) worse += w; }
  }
  return { storm: x.storms[i], actual: act, paid: layerLoss(act, attach, limit), mean, meanPaid: mp, attach: at, worse, p95: any ? wq(g, a, x.w, 0.95) : 0 };
}

export function record(x: Matrix, attach: number, limit: number, curve = Math.min(1, x.gross.length - 1), boots = 1000): Record {
  const years = LAST_YEAR - x.from + 1;
  const byYear: Year[] = Array.from({ length: years }, (_, i) => ({ y: x.from + i, paid: 0, rewound: 0, quiet: 1 }));
  const rows = x.storms.map((_, i) => rowOf(x, i, attach, limit, curve));
  let hits = 0;
  for (const r of rows) {
    const y = byYear[STORMS[r.storm].y - x.from];
    y.paid += r.paid; y.rewound += r.meanPaid; y.quiet *= 1 - r.attach;
    if (r.actual > attach) hits++;
  }
  const avg = (f: (y: Year) => number, ys = byYear) => ys.reduce((a, y) => a + f(y), 0) / ys.length;
  const next = rng(1938), b: number[] = [], h: number[] = [];
  for (let k = 0; k < boots; k++) {
    let s = 0, q = 0;
    for (let i = 0; i < years; i++) { const y = byYear[(next() * years) | 0]; s += y.rewound; q += y.quiet; }
    b.push(s / years); h.push(1 - q / years);
  }
  b.sort((p, q) => p - q); h.sort((p, q) => p - q);
  const at = (a: number[], q: number) => a[Math.min(a.length - 1, Math.floor(q * a.length))] ?? 0;
  return {
    years, rows, byYear, paid: avg((y) => y.paid), rewound: avg((y) => y.rewound), lo: at(b, 0.1), hi: at(b, 0.9),
    hitRaw: avg((y) => (y.paid > 0 ? 1 : 0)), hit: 1 - avg((y) => y.quiet), hitLo: at(h, 0.1), hitHi: at(h, 0.9), hits,
  };
}
/** Chance that a career of n years never sees the layer pay. */
export const career = (r: Record, n: number): Career => ({ n, raw: (1 - r.hitRaw) ** n, rewound: (1 - r.hit) ** n, lo: (1 - r.hitHi) ** n, hi: (1 - r.hitLo) ** n });
/** The same chance by drawing whole careers: a year at random, then each of its storms' siblings. */
export function careerBySimulation(x: Matrix, attach: number, n: number, draws: number, seed = 7, curve = Math.min(1, x.gross.length - 1)): number {
  const years = LAST_YEAR - x.from + 1, by: number[][] = Array.from({ length: years }, () => []);
  x.storms.forEach((s, i) => by[STORMS[s].y - x.from].push(i));
  const cum = new Float64Array(x.m); let c = 0; for (let b = 0; b < x.m; b++) cum[b] = c += x.w[b];
  const pick = (u: number) => { let lo = 0, hi = x.m - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < u) lo = m + 1; else hi = m; } return lo; };
  const u = rng(seed), g = x.gross[curve]; let quiet = 0;
  for (let d = 0; d < draws; d++) {
    let ok = true;
    for (let t = 0; t < n && ok; t++) for (const i of by[(u() * years) | 0]) if (g[i * x.m + pick(u())] > attach) { ok = false; break; }
    if (ok) quiet++;
  }
  return quiet / draws;
}
