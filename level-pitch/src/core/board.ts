/** Every qualified player on one level. */
import { batCareer, bowlCareer } from './career.ts';
import { rowsOf, type Data } from './data.ts';
import type { Levels } from './levels.ts';

/** Who is listed: this many innings batted, or this many bowled, in any one format. Test, ODI, T20I. Pars still use everyone. */
export const LISTED = [15, 20, 20] as const;
export function innings(d: Data, pid: number, kind: 'bat' | 'bowl'): [number, number, number] {
  const n: [number, number, number] = [0, 0, 0], at = kind === 'bat' ? d.bAt : d.wAt, rows = kind === 'bat' ? d.bRows : d.wRows, m = kind === 'bat' ? d.bM : d.wM;
  for (let k = at[pid]; k < at[pid + 1]; k++) n[d.mFmt[m[rows[k]]]]++;
  return n;
}
export const listed = (d: Data, pid: number) => !!d.players[pid].name && d.players[pid].name !== 'Name not recorded' && (['bat', 'bowl'] as const).some((k) => innings(d, pid, k).some((n, f) => n >= LISTED[f]));

/** What a ranking asks for over a whole career: runs for batters, wickets for bowlers. Test, ODI, T20I. */
export const QUALIFY = { bat: [3000, 2000, 1000], bowl: [200, 150, 50] } as const;
/** An average divides by dismissals, so batters need some of those as well. */
export const OUTS = [40, 50, 40] as const;
export interface Row { pid: number; raw: number; lev: number; rawRank: number; rank: number; /** runs or wickets counted */ made: number; /** and against everyone, in the same years */ total: number; from: number; to: number }
export type Rank = 'avg' | 'sr' | 'econ' | 'sum';

/** The usual minimum. Twenty years ask for all of it and shorter periods for their share. One country alone asks for half. */
export function usual(kind: 'bat' | 'bowl', f: number, years?: [number, number], oneCountry = false): number {
  const share = (years ? Math.min(1, (years[1] - years[0] + 1) / 20) : 1) * (oneCountry ? 0.5 : 1), step = kind === 'bat' ? 50 : 5;
  return Math.max(kind === 'bat' ? 200 : 15, Math.round((QUALIFY[kind][f] * share) / step) * step);
}
const outsFor = (f: number, min: number) => Math.max(10, Math.min(OUTS[f], Math.round((OUTS[f] * min) / QUALIFY.bat[f])));

export function board(d: Data, L: Levels, kind: 'bat' | 'bowl', metric: Rank, years?: [number, number], min: number = usual(kind, L.cfg.fmt, years)): Row[] {
  const f = L.cfg.fmt, bat = kind === 'bat', outs = outsFor(f, min), out: Row[] = [];
  for (const p of d.players) {
    let rows = rowsOf(d, p.id, f, kind);
    if (rows.length < LISTED[f] || !p.name || p.name === 'Name not recorded') continue;
    if (years) rows = rows.filter((r) => { const y = d.mYear[bat ? d.bM[r] : d.wM[r]]; return y >= years[0] && y <= years[1]; });
    const total = rows.reduce((n, r) => n + (bat ? d.bRuns[r] : d.wWkts[r]), 0);
    if (rows.length < LISTED[f] || total < min) continue;
    const c = bat ? batCareer(d, L, p.id, { years }) : bowlCareer(d, L, p.id, { years });
    if (!c) continue;
    const made = c.kind === 'bat' ? c.raw.runs : c.raw.wkts;
    if (made < min || (c.kind === 'bat' && c.raw.outs < outs)) continue;
    if (c.kind === 'bat' && metric === 'sr' && c.inns.reduce((t, x) => t + (x.balls >= 0 ? x.runs : 0), 0) < 0.8 * c.raw.runs) continue;
    const g = (s: object) => (s as Record<string, number>)[metric === 'sum' ? (bat ? 'runs' : 'wkts') : metric];
    if (!Number.isFinite(g(c.lev))) continue;
    out.push({ pid: p.id, raw: g(c.raw), lev: g(c.lev), rawRank: 0, rank: 0, made, total, from: c.years[0].year, to: c.years.at(-1)!.year });
  }
  return ranked(out, kind, metric);
}
/** Ranks a list from best to worst, as played and on level. Used again after a filter, so places run from one. */
export function ranked(rows: Row[], kind: 'bat' | 'bowl', metric: Rank = 'avg'): Row[] {
  const s = kind === 'bat' || metric === 'sum' ? -1 : 1, out = rows.map((r) => ({ ...r }));
  out.sort((a, b) => s * (a.raw - b.raw)).forEach((r, i) => { r.rawRank = i + 1; });
  out.sort((a, b) => s * (a.lev - b.lev)).forEach((r, i) => { r.rank = i + 1; });
  return out;
}
