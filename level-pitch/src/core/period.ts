/** Averages over a stretch of years: the par a pair of careers is read against, and how whole countries did. */
import type { Config } from './config.ts';
import type { Metric } from './compare.ts';
import { rowsOf, type Data } from './data.ts';
import { NY, Y0, parBowlSR, parEconomy, parAverage, parStrike, type Levels } from './levels.ts';

export type Rates = Record<Metric, number>;
export type Span = [number, number];
/** Overlapping or touching stretches become one. */
export function union(spans: Span[]): Span[] {
  const out: Span[] = [];
  for (const [a, b] of [...spans].sort((x, y) => x[0] - y[0])) { const z = out.at(-1); if (z && a <= z[1] + 1) z[1] = Math.max(z[1], b); else out.push([a, b]); }
  return out;
}
export const spanText = (s: Span[]) => s.map(([a, b]) => (a === b ? `${a}` : `${a} to ${b}`)).join(' and ');

/** Par over those years as it was played, every ball and dismissal counting once. `out` lists players whose own figures leave it. */
export function periodPar(d: Data, L: Levels, kind: 'bat' | 'bowl', spans: Span[], out: number[] = [], type = 0): Rates {
  const c = L.cfg, nT = d.teams.length, last = c.peers === 'top7' ? 7 : 11, inn = (y: number) => spans.some(([a, b]) => y >= a && y <= b);
  let a = 0, b = 0, e = 0, f = 0;
  for (let i = 0; i < NY; i++) if (inn(i + Y0)) {
    if (kind === 'bat') { a += L.runs[i]; b += L.outs[i]; e += L.srRuns[i]; f += L.srBalls[i]; } else { a += L.wR[i * 3 + type]; b += L.wW[i * 3 + type]; f += L.wB[i * 3 + type]; }
  }
  if (c.own === 'out') for (const p of new Set(out)) {
    if (kind === 'bowl' && type && d.players[p].type !== type) continue;
    for (const r of rowsOf(d, p, c.fmt, kind)) {
      const m = kind === 'bat' ? d.bM[r] : d.wM[r], y = d.mYear[m], at = (y - Y0) * nT;
      if (!inn(y) || !L.inPool[at + (kind === 'bat' ? d.bTeam[r] : d.wTeam[r])] || !L.inPool[at + (kind === 'bat' ? d.bOpp[r] : d.wOpp[r])]) continue;
      if (kind === 'bowl') { a -= d.wRuns[r]; b -= d.wWkts[r]; f -= d.wBalls[r]; continue; }
      if (d.bPos[r] > last) continue;
      a -= d.bRuns[r]; b -= d.bOut[r];
      if (d.bBalls[r] >= 0 && !(c.fmt === 0 && y < 1985)) { e -= d.bRuns[r]; f -= d.bBalls[r]; }
    }
  }
  return kind === 'bat' ? { avg: a / b, sr: (100 * e) / f, econ: NaN } : { avg: a / b, econ: (6 * a) / f, sr: f / b };
}

export interface Land { team: number; raw: Rates; lev: Rates; matches: number; size: number }
/** Every innings a country's batters or bowlers played in those years, as made and brought to the level year by the ratio rule. */
export function countries(d: Data, L: Levels, kind: 'bat' | 'bowl', [from, to]: Span, poolOnly: boolean): Land[] {
  const c: Config = L.cfg, nT = d.teams.length, last = c.peers === 'top7' ? 7 : 11, K = 7, s = new Float64Array(nT * K), seen = d.teams.map(() => new Set<number>());
  const n = to - from + 1, col = (f: (y: number) => number, t: number) => Array.from({ length: n }, (_, i) => t / f(from + i));
  const A = kind === 'bat' ? col((y) => parAverage(L, y), parAverage(L, c.level)) : col((y) => parEconomy(L, y), parEconomy(L, c.level));
  const B = kind === 'bat' ? col((y) => parStrike(L, y), parStrike(L, c.level)) : col((y) => parBowlSR(L, y), parBowlSR(L, c.level));
  const N = kind === 'bat' ? d.nB : d.nW;
  for (let r = 0; r < N; r++) {
    const m = kind === 'bat' ? d.bM[r] : d.wM[r], y = d.mYear[m];
    if (d.mFmt[m] !== c.fmt || y < from || y > to) continue;
    const t = kind === 'bat' ? d.bTeam[r] : d.wTeam[r], o = kind === 'bat' ? d.bOpp[r] : d.wOpp[r], i = y - from, k = t * K;
    if (poolOnly && !L.inPool[(y - Y0) * nT + o]) continue;
    if (kind === 'bat') {
      if (d.bPos[r] > last) continue;
      s[k] += d.bRuns[r]; s[k + 1] += d.bOut[r]; s[k + 2] += d.bRuns[r] * A[i];
      if (d.bBalls[r] >= 0) { s[k + 3] += d.bRuns[r]; s[k + 4] += d.bBalls[r]; s[k + 5] += d.bRuns[r] * B[i]; }
    } else { s[k] += d.wRuns[r]; s[k + 1] += d.wWkts[r]; s[k + 2] += d.wRuns[r] * A[i]; s[k + 4] += d.wBalls[r]; s[k + 5] += d.wWkts[r] / B[i]; }
    seen[t].add(m);
  }
  const out: Land[] = [];
  for (let t = 0; t < nT; t++) {
    const k = t * K, [r, w, lr, sr, b, x] = s.subarray(k, k + 6);
    if (w < (kind === 'bat' ? 60 : 50)) continue;
    out.push({ team: t, matches: seen[t].size, size: w, ...(kind === 'bat' ? { raw: { avg: r / w, sr: (100 * sr) / b, econ: NaN }, lev: { avg: lr / w, sr: (100 * x) / b, econ: NaN } } : { raw: { avg: r / w, econ: (6 * r) / b, sr: b / w }, lev: { avg: lr / x, econ: (6 * lr) / b, sr: b / x } }) });
  }
  return out;
}
