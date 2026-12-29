/** The worked example on the Method page. It rebuilds par from yearly totals in the open, so the page can show each sum the engine does. */
import { rowsOf, type Data } from './data.ts';
import { DEFAULTS, WEIGHTS, type Config } from './config.ts';
import { batCareer, bowlCareer, type BatCareer, type BatInn, type BowlCareer } from './career.ts';
import { buildLevels, Y0, type Levels } from './levels.ts';
import { verdict, type Verdict } from './compare.ts';

export interface WindowRow { year: number; w: number; runs: number; outs: number; own: number; ownOuts: number }
export interface Window { rows: WindowRow[]; runs: number; outs: number; par: number }
export interface Example { cfg: Config; year: number; window: Window; level: Window; factor: number; inns: BatInn; c: BatCareer; rival: BatCareer; v: Verdict; bowl: BowlCareer; bowlYear: BowlCareer['years'][0] }

function window(d: Data, L: Levels, y: number, out: number[]): Window {
  const w = WEIGHTS[L.cfg.smooth], nT = d.teams.length, rows: WindowRow[] = [];
  for (let k = 1 - w.length; k < w.length; k++) {
    const i = y + k - Y0;
    if (!L.matches[i]) continue;
    let own = 0, ownOuts = 0;
    for (const p of out) for (const r of rowsOf(d, p, L.cfg.fmt, 'bat')) {
      const at = i * nT;
      if (d.mYear[d.bM[r]] === y + k && d.bPos[r] <= 7 && L.inPool[at + d.bTeam[r]] && L.inPool[at + d.bOpp[r]]) { own += d.bRuns[r]; ownOuts += d.bOut[r]; }
    }
    rows.push({ year: y + k, w: w[Math.abs(k)], runs: L.runs[i], outs: L.outs[i], own, ownOuts });
  }
  const runs = rows.reduce((t, r) => t + r.w * (r.runs - r.own), 0), outs = rows.reduce((t, r) => t + r.w * (r.outs - r.ownOuts), 0);
  return { rows, runs, outs, par: runs / outs };
}
/** Tendulkar's 1998 in ODIs, against Kohli; then McGrath's 2001 in Tests for the bowling half. */
export function workedExample(d: Data, ids: { bat: number; rival: number; bowl: number; other: number }, year = 1998, bowlYear = 2001): Example {
  const cfg: Config = { ...DEFAULTS, fmt: 1 }, L = buildLevels(d, cfg), out = [ids.bat, ids.rival];
  const c = batCareer(d, L, ids.bat, { out })!, rival = batCareer(d, L, ids.rival, { out })!;
  const a = window(d, L, year, out), b = window(d, L, cfg.level, out);
  const inns = c.inns.filter((x) => x.year === year).reduce((x, y) => (y.runs > x.runs ? y : x));
  const bowl = bowlCareer(d, buildLevels(d, { ...DEFAULTS, fmt: 0 }), ids.bowl, { out: [ids.bowl, ids.other] })!;
  return { cfg, year, window: a, level: b, factor: b.par / a.par, inns, c, rival, v: verdict(c, rival, L, 'avg'), bowl, bowlYear: bowl.years.find((y) => y.year === bowlYear)! };
}
