/** Part one of the framework: what was normal, year by year. */
import { FIRST_YEAR, WEIGHTS, type Config } from './config.ts';
import type { Data, Fmt } from './data.ts';

export const Y0 = 1877, Y1 = 2026, NY = Y1 - Y0 + 1;
export const MAXR = 401;
export const NOT_A_COUNTRY = /XI$/;

export interface Levels {
  cfg: Config;
  /** pool[y - Y0] = team ids in the pool that year, strongest first */
  pool: number[][];
  inPool: Uint8Array;
  matches: Float64Array;
  // batting: peers in pool matches
  runs: Float64Array; outs: Float64Array; srRuns: Float64Array; srBalls: Float64Array; inns: Float64Array; hist: Float64Array;
  // bowling: [any, pace, spin] x year
  wR: Float64Array; wW: Float64Array; wB: Float64Array; sides: Float64Array;
  oppo: Oppo | null;
}

/** Teams that had played a Test by year y, ranked on four years of results against each other.
 * A team with no match on file that year holds no place (some of Afghanistan's matches are missing in 2025 and 2026). */
export function poolByYear(d: Data, fmt: Fmt, size: Config['pool']): number[][] {
  const nT = d.teams.length, first = new Uint16Array(nT).fill(9999);
  for (let m = 0; m < d.nM; m++) if (d.mFmt[m] === 0) for (const t of [d.mT1[m], d.mT2[m]]) first[t] = Math.min(first[t], d.mYear[m]);
  const real = d.teams.map((t) => !NOT_A_COUNTRY.test(t));
  const pts = new Float64Array(NY * nT), played = new Float64Array(NY * nT), any = new Uint8Array(NY * nT), now = new Uint8Array(NY * nT);
  for (let m = 0; m < d.nM; m++) {
    if (d.mFmt[m] !== fmt) continue;
    const y = d.mYear[m], a = d.mT1[m], b = d.mT2[m];
    now[(y - Y0) * nT + a] = now[(y - Y0) * nT + b] = 1;
    for (let k = y; k <= Math.min(Y1, y + 3); k++) {
      const o = (k - Y0) * nT;
      any[o + a] = any[o + b] = 1;
      if (!(real[a] && real[b] && first[a] <= k && first[b] <= k)) continue;
      played[o + a]++; played[o + b]++;
      const w = d.mWin[m];
      pts[o + a] += w === 1 ? 1 : w === 0 ? 0.5 : 0; pts[o + b] += w === 2 ? 1 : w === 0 ? 0.5 : 0;
    }
  }
  return Array.from({ length: NY }, (_, i) => {
    const o = i * nT, score = (t: number) => (pts[o + t] + 1) / (played[o + t] + 2);
    const c = [...Array(nT).keys()].filter((t) => (size === 'all' ? any[o + t] : now[o + t] && played[o + t] > 0 && real[t] && first[t] <= i + Y0));
    c.sort((a, b) => score(b) - score(a) || a - b);
    return size === 'all' ? c : c.slice(0, size);
  });
}

export function buildLevels(d: Data, cfg: Config): Levels {
  const { fmt } = cfg, nT = d.teams.length;
  const pool = poolByYear(d, fmt, cfg.pool), inPool = new Uint8Array(NY * nT);
  pool.forEach((p, i) => p.forEach((t) => { inPool[i * nT + t] = 1; }));
  const f = () => new Float64Array(NY), L: Levels = {
    cfg, pool, inPool, matches: f(), runs: f(), outs: f(), srRuns: f(), srBalls: f(), inns: f(), hist: new Float64Array(NY * MAXR),
    wR: new Float64Array(NY * 3), wW: new Float64Array(NY * 3), wB: new Float64Array(NY * 3), sides: f(), oppo: null,
  };
  const ok = new Uint8Array(d.nM);
  for (let m = 0; m < d.nM; m++) if (d.mFmt[m] === fmt) {
    const i = d.mYear[m] - Y0;
    if (inPool[i * nT + d.mT1[m]] && inPool[i * nT + d.mT2[m]]) { ok[m] = 1; L.matches[i]++; }
  }
  const last = cfg.peers === 'top7' ? 7 : 11;
  for (let r = 0; r < d.nB; r++) {
    const m = d.bM[r];
    if (!ok[m] || d.bPos[r] > last) continue;
    const i = d.mYear[m] - Y0;
    L.runs[i] += d.bRuns[r]; L.outs[i] += d.bOut[r]; L.inns[i]++; L.hist[i * MAXR + Math.min(MAXR - 1, d.bRuns[r])]++;
    if (d.bBalls[r] >= 0) { L.srRuns[i] += d.bRuns[r]; L.srBalls[i] += d.bBalls[r]; }
  }
  const seen = new Uint8Array(d.nM * 2);
  for (let r = 0; r < d.nW; r++) {
    const m = d.wM[r];
    if (!ok[m]) continue;
    const i = d.mYear[m] - Y0, ty = d.players[d.wPid[r]].type;
    for (const k of ty ? [0, ty] : [0]) { L.wR[i * 3 + k] += d.wRuns[r]; L.wW[i * 3 + k] += d.wWkts[r]; L.wB[i * 3 + k] += d.wBalls[r]; }
    const s = m * 2 + (d.wTeam[r] === d.mT1[m] ? 0 : 1);
    if (!seen[s]) { seen[s] = 1; L.sides[i]++; }
  }
  // Balls faced are patchy in Tests before 1985, so the bowlers' figures stand in for the batting tempo of those years.
  if (fmt === 0) for (let i = 0; i < 1985 - Y0; i++) { L.srRuns[i] = L.wR[i * 3] * 0.963; L.srBalls[i] = L.wB[i * 3]; }
  if (cfg.opposition) L.oppo = buildOppo(d, L, ok);
  return L;
}

/** Weighted pool of neighbouring years. `own` holds one player's totals to take out. */
export function pooled(L: Levels, num: Float64Array, den: Float64Array, y: number, stride = 1, k0 = 0, own?: { num: Float64Array; den: Float64Array }): number {
  const w = WEIGHTS[L.cfg.smooth];
  let a = 0, b = 0;
  for (let k = -(w.length - 1); k < w.length; k++) {
    const i = y + k - Y0;
    if (i < 0 || i >= NY) continue;
    const v = w[Math.abs(k)];
    a += v * (num[i * stride + k0] - (own ? own.num[i] : 0)); b += v * (den[i * stride + k0] - (own ? own.den[i] : 0));
  }
  return b > 0 ? a / b : own ? pooled(L, num, den, y, stride, k0) : NaN;
}
export const parAverage = (L: Levels, y: number) => pooled(L, L.runs, L.outs, y);
export const parStrike = (L: Levels, y: number) => 100 * pooled(L, L.srRuns, L.srBalls, y);
export const parEconomy = (L: Levels, y: number, k = 0) => 6 * pooled(L, L.wR, L.wB, y, 3, k);
export const parBowlSR = (L: Levels, y: number, k = 0) => pooled(L, L.wB, L.wW, y, 3, k);
export const parBowlAvg = (L: Levels, y: number, k = 0) => (parEconomy(L, y, k) * parBowlSR(L, y, k)) / 6;
export const parBalls = (L: Levels, y: number) => {
  const total = L.sides.map((_, i) => L.wB[i * 3]);
  return pooled(L, total, L.sides, y);
};

/** A year can be the level only if its window holds enough cricket to set a par, and it was played in. */
export function levelYears(L: Levels): number[] {
  const w = WEIGHTS[L.cfg.smooth], out: number[] = [];
  for (let y = FIRST_YEAR[L.cfg.fmt]; y <= Y1; y++) {
    if (!L.matches[y - Y0]) continue;
    let o = 0;
    for (let k = -(w.length - 1); k < w.length; k++) o += L.outs[y + k - Y0] ?? 0;
    if (o >= 150) out.push(y);
  }
  return out;
}

/** Share of peer innings reaching each score, over the wide window whatever the smoothing choice. */
function survival(L: Levels, y: number, own?: Float64Array): Float64Array {
  const s = new Float64Array(MAXR + 1), w = WEIGHTS.wide;
  let n = 0;
  for (let k = -3; k <= 3; k++) {
    const i = y + k - Y0;
    if (i < 0 || i >= NY) continue;
    for (let r = 0; r < MAXR; r++) { const v = w[Math.abs(k)] * (L.hist[i * MAXR + r] - (own ? own[i * MAXR + r] : 0)); s[r] += v; n += v; }
  }
  for (let r = MAXR - 1; r >= 0; r--) s[r] += s[r + 1];
  for (let r = 0; r <= MAXR; r++) s[r] /= n || 1;
  return s;
}
/** The score in year y that was as rare as `score` is in the level year. */
export function sameRarity(L: Levels, y: number, level: number, score: number, own?: Float64Array): number {
  if (y === level) return score;
  const h = survival(L, level)[score], s = survival(L, y, own);
  if (!(h > 0)) return NaN;
  let t = 1;
  while (t < MAXR && s[t] > h) t++;
  const hi = s[t - 1], lo = s[t];
  return hi === lo ? t : t - 1 + (hi - h) / (hi - lo);
}

/** Strength of each side, batting and bowling, fitted together so neither flatters the other. */
export interface Oppo { nT: number; batAvg: Float64Array; bowlAvg: Float64Array; batEco: Float64Array; meanBatAvg: Float64Array; meanBowlAvg: Float64Array; meanBatEco: Float64Array }

function buildOppo(d: Data, L: Levels, ok: Uint8Array): Oppo {
  const { fmt } = L.cfg, nT = d.teams.length, N = nT + 1, K = fmt === 0 ? 80 : 160;
  const tested = new Uint16Array(nT).fill(9999);
  for (let m = 0; m < d.nM; m++) if (d.mFmt[m] === 0) for (const t of [d.mT1[m], d.mT2[m]]) if (!NOT_A_COUNTRY.test(d.teams[t])) tested[t] = Math.min(tested[t], d.mYear[m]);
  // teams without Test status share one entry, "the rest"
  const cells: Map<number, [number, number, number]>[] = Array.from({ length: NY }, () => new Map());
  for (let r = 0; r < d.nW; r++) {
    const m = d.wM[r];
    if (d.mFmt[m] !== fmt) continue;
    const y = d.mYear[m], bat = tested[d.wOpp[r]] <= y ? d.wOpp[r] : nT, bowl = tested[d.wTeam[r]] <= y ? d.wTeam[r] : nT;
    const key = bat * N + bowl, c = cells[y - Y0].get(key) ?? [0, 0, 0];
    c[0] += d.wRuns[r]; c[1] += d.wWkts[r]; c[2] += d.wBalls[r]; cells[y - Y0].set(key, c);
  }
  const f = () => new Float64Array(NY * nT).fill(1), g = () => new Float64Array(NY).fill(1);
  const O: Oppo = { nT, batAvg: f(), bowlAvg: f(), batEco: f(), meanBatAvg: g(), meanBowlAvg: g(), meanBatEco: g() };
  for (let i = 0; i < NY; i++) {
    const C: [number, number, number, number, number][] = [];
    for (let k = -2; k <= 2; k++) cells[i + k]?.forEach((v, key) => C.push([Math.floor(key / N), key % N, ...v]));
    if (!C.length) continue;
    const fit = (den: 3 | 4, k: number) => {
      const a = new Float64Array(N).fill(1), b = new Float64Array(N).fill(1);
      for (let it = 0; it < 25; it++) {
        let R = 0, E = 0;
        for (const c of C) { R += c[2]; E += c[den] * a[c[0]] * b[c[1]]; }
        const mu = R / E;
        for (const [x, z, me, ot] of [[a, b, 0, 1], [b, a, 1, 0]] as const) {
          const act = new Float64Array(N), exp = new Float64Array(N);
          for (const c of C) {
            if (den === 3) { act[c[me]] += c[2] / (mu * z[c[ot]]); exp[c[me]] += c[3]; } // wickets those runs should have cost, wickets they did
            else { act[c[me]] += c[2]; exp[c[me]] += c[4] * mu * z[c[ot]]; }
          }
          for (let t = 0; t < N; t++) x[t] = (act[t] + k) / (exp[t] + k);
        }
      }
      return { a, b };
    };
    const av = fit(3, K), ec = fit(4, K * 45);
    for (let t = 0; t < nT; t++) {
      if (NOT_A_COUNTRY.test(d.teams[t])) { O.batAvg[i * nT + t] = O.bowlAvg[i * nT + t] = O.batEco[i * nT + t] = NaN; continue; }
      const s = tested[t] <= i + Y0 ? t : nT;
      O.batAvg[i * nT + t] = av.a[s]; O.bowlAvg[i * nT + t] = av.b[s]; O.batEco[i * nT + t] = ec.a[s];
    }
  }
  // Scale so that the pool's own total is unchanged in every year: the era effect is never counted twice.
  const acc = [g(), g(), g(), g(), g()].map((x) => x.fill(0));
  const last = L.cfg.peers === 'top7' ? 7 : 11;
  for (let r = 0; r < d.nB; r++) {
    const m = d.bM[r];
    if (!ok[m] || d.bPos[r] > last) continue;
    const i = d.mYear[m] - Y0;
    acc[0][i] += d.bRuns[r]; acc[1][i] += d.bRuns[r] / (O.bowlAvg[i * nT + d.bOpp[r]] || 1);
  }
  for (let r = 0; r < d.nW; r++) {
    const m = d.wM[r];
    if (!ok[m]) continue;
    const i = d.mYear[m] - Y0, o = i * nT + d.wOpp[r];
    acc[2][i] += d.wRuns[r]; acc[3][i] += d.wRuns[r] / (O.batAvg[o] || 1); acc[4][i] += d.wRuns[r] / (O.batEco[o] || 1);
  }
  for (let i = 0; i < NY; i++) {
    if (acc[1][i]) O.meanBowlAvg[i] = acc[0][i] / acc[1][i];
    if (acc[3][i]) { O.meanBatAvg[i] = acc[2][i] / acc[3][i]; O.meanBatEco[i] = acc[2][i] / acc[4][i]; }
  }
  return O;
}
