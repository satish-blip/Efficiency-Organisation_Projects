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

export const QUALIFY = { bat: [40, 50, 40], bowl: [100, 100, 50] } as const; // dismissals; wickets
export interface Row { pid: number; raw: number; lev: number; rawRank: number; rank: number; size: number; from: number; to: number }

/** Inside a chosen stretch of years there is less cricket to go on, so half the dismissals or wickets will do. The innings limit stays whole. */
export const needed = (kind: 'bat' | 'bowl', f: number, years?: [number, number]) => QUALIFY[kind][f] / (years ? 2 : 1);

export function board(d: Data, L: Levels, kind: 'bat' | 'bowl', metric: 'avg' | 'sr' | 'econ', years?: [number, number]): Row[] {
  const f = L.cfg.fmt, need = needed(kind, f, years), out: Row[] = [];
  for (const p of d.players) {
    let rows = rowsOf(d, p.id, f, kind);
    if (rows.length < LISTED[f] || !p.name || p.name === 'Name not recorded') continue;
    if (years) rows = rows.filter((r) => { const y = d.mYear[kind === 'bat' ? d.bM[r] : d.wM[r]]; return y >= years[0] && y <= years[1]; });
    if (rows.length < LISTED[f] || rows.reduce((n, r) => n + (kind === 'bat' ? d.bOut[r] : d.wWkts[r]), 0) < need) continue;
    const c = kind === 'bat' ? batCareer(d, L, p.id, { years }) : bowlCareer(d, L, p.id, { years });
    if (!c) continue;
    const n = c.kind === 'bat' ? c.raw.outs : c.raw.wkts;
    if (n < need) continue;
    if (c.kind === 'bat' && metric === 'sr' && c.inns.reduce((t, x) => t + (x.balls >= 0 ? x.runs : 0), 0) < 0.8 * c.raw.runs) continue;
    const g = (s: object) => (s as Record<string, number>)[metric];
    if (!Number.isFinite(g(c.lev))) continue;
    out.push({ pid: p.id, raw: g(c.raw), lev: g(c.lev), rawRank: 0, rank: 0, size: n, from: c.years[0].year, to: c.years.at(-1)!.year });
  }
  return ranked(out, kind);
}
/** Ranks a list from best to worst, as played and on level. Used again after a filter, so places run from one. */
export function ranked(rows: Row[], kind: 'bat' | 'bowl'): Row[] {
  const s = kind === 'bat' ? -1 : 1, out = rows.map((r) => ({ ...r }));
  out.sort((a, b) => s * (a.raw - b.raw)).forEach((r, i) => { r.rawRank = i + 1; });
  out.sort((a, b) => s * (a.lev - b.lev)).forEach((r, i) => { r.rank = i + 1; });
  return out;
}
