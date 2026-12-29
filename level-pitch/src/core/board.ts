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
export interface Row { pid: number; raw: number; lev: number; rawRank: number; rank: number; size: number; from: number; to: number; r2: number; l2: number }

export function board(d: Data, L: Levels, kind: 'bat' | 'bowl', metric: 'avg' | 'sr' | 'econ', min?: number): Row[] {
  const f = L.cfg.fmt, need = min ?? QUALIFY[kind][f], out: Row[] = [];
  for (const p of d.players) {
    const rows = rowsOf(d, p.id, f, kind);
    const size = (rs: number[]) => rs.reduce((n, r) => n + (kind === 'bat' ? d.bOut[r] : d.wWkts[r]), 0);
    if (!p.name || p.name === 'Name not recorded' || rows.length < LISTED[f] || size(rows) < need) continue;
    const c = kind === 'bat' ? batCareer(d, L, p.id) : bowlCareer(d, L, p.id);
    if (!c) continue;
    const n = c.kind === 'bat' ? c.raw.outs : c.raw.wkts;
    if (n < need) continue;
    if (c.kind === 'bat' && metric === 'sr' && c.inns.reduce((t, x) => t + (x.balls >= 0 ? x.runs : 0), 0) < 0.8 * c.raw.runs) continue;
    const g = (s: object) => (s as Record<string, number>)[metric], alt = kind === 'bat' ? (metric === 'avg' ? 'sr' : 'avg') : metric === 'avg' ? 'econ' : 'avg', h = (s: object) => (s as Record<string, number>)[alt];
    if (!Number.isFinite(g(c.lev))) continue;
    out.push({ pid: p.id, raw: g(c.raw), lev: g(c.lev), rawRank: 0, rank: 0, size: n, from: c.years[0].year, to: c.years.at(-1)!.year, r2: h(c.raw), l2: h(c.lev) });
  }
  const s = kind === 'bat' ? -1 : 1;
  out.sort((a, b) => s * (a.raw - b.raw)).forEach((r, i) => { r.rawRank = i + 1; });
  out.sort((a, b) => s * (a.lev - b.lev)).forEach((r, i) => { r.rank = i + 1; });
  return out;
}
