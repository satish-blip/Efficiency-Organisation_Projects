/** Part two: one player's record, innings by innings, brought to the level year. Nothing here knows who else is on the page, so a figure is the same wherever it is shown. */
import { matchesOf, rowsOf, type Data } from './data.ts';
import { MAXR, NY, Y0, parAverage, parBalls, parBowlSR, parEconomy, parStrike, pooled, sameRarity, type Levels } from './levels.ts';

export interface BatInn { row: number; m: number; year: number; opp: number; runs: number; balls: number; out: number; fA: number; fS: number; fO: number; lRuns: number; srRuns: number }
export interface BatYear { year: number; inns: number; runs: number; outs: number; balls: number; srRuns: number; lRuns: number; lSr: number; par: number; parL: number; parSr: number; parSrL: number; t100: number; t50: number; hs: number }
/** `matches` is every match played, as the record books count them; `used` is those with a bat or a ball in hand. */
export interface BatStats { inns: number; matches: number; used: number; runs: number; outs: number; balls: number; ballsKnown: number; avg: number; sr: number; bpd: number; hundreds: number; fifties: number; hs: number }
export interface BatCareer { kind: 'bat'; pid: number; inns: BatInn[]; years: BatYear[]; span: [number, number]; raw: BatStats; era: BatStats; lev: BatStats; edge: number; edgeSr: number }

export interface BowlInn { row: number; m: number; year: number; opp: number; balls: number; runs: number; wkts: number; lBalls: number; lRuns: number; lWkts: number }
export interface BowlYear { year: number; matches: number; balls: number; runs: number; wkts: number; lBalls: number; lRuns: number; lWkts: number; parE: number; parEL: number; parS: number; parSL: number; parB: number; parBL: number }
export interface BowlStats { matches: number; used: number; inns: number; balls: number; runs: number; wkts: number; avg: number; econ: number; sr: number; wpm: number; fives: number; best: string }
export interface BowlCareer { kind: 'bowl'; pid: number; inns: BowlInn[]; years: BowlYear[]; span: [number, number]; raw: BowlStats; era: BowlStats; lev: BowlStats; edge: number; edgeE: number; edgeS: number }

const div = (a: number, b: number) => (b > 0 ? a / b : NaN);
const own = () => ({ num: new Float64Array(NY), den: new Float64Array(NY) });
/** `first` keeps the first N innings, `years` only those inside a stretch of years. */
export interface Scope { first?: number; years?: [number, number] }

/** Matches played inside the same scope, and the first and last year of them. */
function played(d: Data, L: Levels, pid: number, scope: Scope, lastM: number): { n: number; span: [number, number] } {
  const c = L.cfg, nT = d.teams.length, t = d.players[pid].team;
  let ms = matchesOf(d, pid, c.fmt);
  if (scope.years) ms = ms.filter((m) => d.mYear[m] >= scope.years![0] && d.mYear[m] <= scope.years![1]);
  if (c.onlyPool) ms = ms.filter((m) => L.inPool[(d.mYear[m] - Y0) * nT + (d.mT1[m] === t ? d.mT2[m] : d.mT1[m])]);
  if (scope.first) ms = ms.filter((m) => d.mDay[m] <= d.mDay[lastM]);
  return { n: ms.length, span: [d.mYear[ms[0]], d.mYear[ms.at(-1)!]] };
}

export function batCareer(d: Data, L: Levels, pid: number, scope: Scope = {}): BatCareer | null {
  const c = L.cfg, nT = d.teams.length, last = c.peers === 'top7' ? 7 : 11;
  let rows = rowsOf(d, pid, c.fmt, 'bat');
  const poolRow = (r: number) => { const i = (d.mYear[d.bM[r]] - Y0) * nT; return !!(L.inPool[i + d.bTeam[r]] && L.inPool[i + d.bOpp[r]]); };
  const oA = own(), oS = own();
  const oH = c.own === 'out' ? new Float64Array(NY * MAXR) : undefined;
  if (oH) for (const r of rows) {
    if (!poolRow(r) || d.bPos[r] > last) continue;
    const y = d.mYear[d.bM[r]], i = y - Y0;
    oA.num[i] += d.bRuns[r]; oA.den[i] += d.bOut[r]; oH[i * MAXR + Math.min(MAXR - 1, d.bRuns[r])]++;
    if (d.bBalls[r] >= 0 && !(c.fmt === 0 && y < 1985)) { oS.num[i] += d.bRuns[r]; oS.den[i] += d.bBalls[r]; }
  }
  if (scope.years) rows = rows.filter((r) => d.mYear[d.bM[r]] >= scope.years![0] && d.mYear[d.bM[r]] <= scope.years![1]);
  if (c.onlyPool) rows = rows.filter((r) => L.inPool[(d.mYear[d.bM[r]] - Y0) * nT + d.bOpp[r]]);
  if (scope.first) rows = rows.slice(0, scope.first);
  if (!rows.length) return null;
  const pA = (y: number) => pooled(L, L.runs, L.outs, y, 1, 0, oA), pS = (y: number) => 100 * pooled(L, L.srRuns, L.srBalls, y, 1, 0, oS);
  // the year played leaves the player out; the level year is one target that everybody shares, so no figure depends on who else is on the page
  const tA = parAverage(L, c.level), tS = parStrike(L, c.level), years = new Map<number, BatYear>(), inns: BatInn[] = [];
  const canon = c.fmt !== 2;
  for (const r of rows) {
    const m = d.bM[r], year = d.mYear[m];
    let Y = years.get(year);
    if (!Y) years.set(year, Y = { year, inns: 0, runs: 0, outs: 0, balls: 0, srRuns: 0, lRuns: 0, lSr: 0, par: pA(year), parL: tA, parSr: pS(year), parSrL: tS, t100: canon ? sameRarity(L, year, c.level, 100, oH) : 100, t50: sameRarity(L, year, c.level, 50, oH), hs: 0 });
    const O = L.oppo, i = year - Y0, runs = d.bRuns[r], balls = d.bBalls[r];
    const fA = tA / Y.par, fO = O ? O.meanBowlAvg[i] / O.bowlAvg[i * nT + d.bOpp[r]] || 1 : 1, fS = tS / Y.parSr;
    const srRuns = balls < 0 ? 0 : c.strikeRate === 'points' ? runs + (balls * (tS - Y.parSr)) / 100 : runs * fS;
    const x: BatInn = { row: r, m, year, opp: d.bOpp[r], runs, balls, out: d.bOut[r], fA, fS, fO, lRuns: runs * fA * fO, srRuns };
    inns.push(x);
    Y.inns++; Y.runs += runs; Y.outs += x.out; Y.lRuns += x.lRuns; Y.hs = Math.max(Y.hs, runs);
    if (balls >= 0) { Y.balls += balls; Y.srRuns += runs; Y.lSr += srRuns; }
  }
  const sum = (f: (x: BatInn) => number) => inns.reduce((a, x) => a + f(x), 0);
  const outs = sum((x) => x.out), known = inns.filter((x) => x.balls >= 0), balls = known.reduce((a, x) => a + x.balls, 0);
  const used = new Set(inns.map((x) => x.m)).size, { n: matches, span } = played(d, L, pid, scope, inns.at(-1)!.m);
  const mk = (run: (x: BatInn) => number, sr: (x: BatInn) => number, h: (x: BatInn, t: 100 | 50) => boolean): BatStats => {
    const runs = sum(run), avg = div(runs, outs), s = Math.max(0, 100 * div(known.reduce((a, x) => a + sr(x), 0), balls)), hundreds = inns.filter((x) => h(x, 100)).length;
    return { inns: inns.length, matches, used, runs, outs, balls, ballsKnown: known.length / inns.length, avg, sr: s, bpd: (100 * avg) / s, hundreds, fifties: inns.filter((x) => h(x, 50)).length - hundreds, hs: Math.max(...inns.map(run)) };
  };
  const rare = (x: BatInn, t: 100 | 50) => x.runs >= years.get(x.year)![t === 100 ? 't100' : 't50'] - 1e-9;
  const raw = mk((x) => x.runs, (x) => x.runs, (x, t) => x.runs >= t);
  const era = mk((x) => x.runs * x.fA, (x) => x.srRuns, rare), lev = mk((x) => x.lRuns, (x) => x.srRuns, rare);
  return { kind: 'bat', pid, inns, years: [...years.values()].sort((a, b) => a.year - b.year), span, raw, era, lev, edge: lev.avg / tA, edgeSr: lev.sr / tS };
}

export function bowlCareer(d: Data, L: Levels, pid: number, scope: Scope = {}): BowlCareer | null {
  const c = L.cfg, nT = d.teams.length, ty = c.byType ? d.players[pid].type : 0;
  let rows = rowsOf(d, pid, c.fmt, 'bowl');
  const oR = new Float64Array(NY), oB = new Float64Array(NY), oW = new Float64Array(NY);
  if (c.own === 'out') for (const r of rows) {
    const i = d.mYear[d.wM[r]] - Y0;
    if (!(L.inPool[i * nT + d.wTeam[r]] && L.inPool[i * nT + d.wOpp[r]])) continue;
    oR[i] += d.wRuns[r]; oB[i] += d.wBalls[r]; oW[i] += d.wWkts[r];
  }
  if (scope.years) rows = rows.filter((r) => d.mYear[d.wM[r]] >= scope.years![0] && d.mYear[d.wM[r]] <= scope.years![1]);
  if (c.onlyPool) rows = rows.filter((r) => L.inPool[(d.mYear[d.wM[r]] - Y0) * nT + d.wOpp[r]]);
  if (scope.first) rows = rows.slice(0, scope.first);
  if (!rows.length || !rows.some((r) => d.wBalls[r])) return null;
  const pE = (y: number) => 6 * pooled(L, L.wR, L.wB, y, 3, ty, { num: oR, den: oB }) || parEconomy(L, y), pS = (y: number) => pooled(L, L.wB, L.wW, y, 3, ty, { num: oB, den: oW }) || parBowlSR(L, y);
  const tE = parEconomy(L, c.level, ty), tS = parBowlSR(L, c.level, ty), tB = parBalls(L, c.level), years = new Map<number, BowlYear>(), inns: BowlInn[] = [], eraInns: { b: number; r: number; w: number }[] = [];
  for (const r of rows) {
    const m = d.wM[r], year = d.mYear[m], i = year - Y0;
    let Y = years.get(year);
    if (!Y) years.set(year, Y = { year, matches: 0, balls: 0, runs: 0, wkts: 0, lBalls: 0, lRuns: 0, lWkts: 0, parE: pE(year), parEL: tE, parS: pS(year), parSL: tS, parB: parBalls(L, year), parBL: tB });
    const balls = d.wBalls[r], runs = d.wRuns[r], wkts = d.wWkts[r], v = c.workload ? tB / Y.parB : 1;
    const g = Math.sqrt(tE / Y.parE);
    const eR = c.economy === 'compressed' ? (balls * tE) / 6 + (runs - (balls * Y.parE) / 6) * g : (runs * tE) / Y.parE, eW = c.wickets === 'asBowled' ? wkts : (wkts * Y.parS) / tS;
    let oE = 1, oS = 1;
    if (L.oppo) {
      const o = i * nT + d.wOpp[r], a = L.oppo.batAvg[o] / L.oppo.meanBatAvg[i] || 1;
      oE = L.oppo.batEco[o] / L.oppo.meanBatEco[i] || 1; oS = a / oE;
    }
    const x: BowlInn = { row: r, m, year, opp: d.wOpp[r], balls, runs, wkts, lBalls: balls * v, lRuns: (eR * v) / oE, lWkts: eW * v * oS };
    inns.push(x); eraInns.push({ b: balls * v, r: eR * v, w: eW * v });
    Y.balls += balls; Y.runs += runs; Y.wkts += wkts; Y.lBalls += x.lBalls; Y.lRuns += x.lRuns; Y.lWkts += x.lWkts;
  }
  for (const Y of years.values()) Y.matches = new Set(inns.filter((x) => x.year === Y.year).map((x) => x.m)).size;
  const used = new Set(inns.map((x) => x.m)).size, { n: matches, span } = played(d, L, pid, scope, inns.at(-1)!.m), top = inns.reduce((a, x) => (x.wkts > a.wkts || (x.wkts === a.wkts && x.runs < a.runs) ? x : a));
  const fives = inns.filter((x) => x.wkts >= 5).length;
  const mk = (b: number, r: number, w: number): BowlStats => ({ matches, used, inns: inns.length, balls: b, runs: r, wkts: w, avg: Math.max(0, div(r, w)), econ: Math.max(0, 6 * div(r, b)), sr: div(b, w), wpm: w / matches, fives, best: `${top.wkts}/${top.runs}` });
  const s = <T,>(a: T[], f: (x: T) => number) => a.reduce((t, x) => t + f(x), 0);
  const raw = mk(s(inns, (x) => x.balls), s(inns, (x) => x.runs), s(inns, (x) => x.wkts));
  const era = mk(s(eraInns, (x) => x.b), s(eraInns, (x) => x.r), s(eraInns, (x) => x.w)), lev = mk(s(inns, (x) => x.lBalls), s(inns, (x) => x.lRuns), s(inns, (x) => x.lWkts));
  return { kind: 'bowl', pid, inns, years: [...years.values()].sort((a, b) => a.year - b.year), span, raw, era, lev, edge: lev.avg / ((tE * tS) / 6), edgeE: lev.econ / tE, edgeS: lev.sr / tS };
}
export type Career = BatCareer | BowlCareer;
export const career = (d: Data, L: Levels, pid: number, kind: 'bat' | 'bowl', scope?: Scope): Career | null => (kind === 'bat' ? batCareer(d, L, pid, scope) : bowlCareer(d, L, pid, scope));
/** Share of a career's innings that came against teams outside the pool. */
export const weakShare = (d: Data, L: Levels, c: Career) => (c.inns as { year: number; opp: number }[]).filter((x) => !L.inPool[(x.year - Y0) * d.teams.length + x.opp]).length / c.inns.length;
/** Hundreds counted at a threshold a little lower and a little higher than the fitted one. */
export const hundredsRange = (c: BatCareer): [number, number] => { const t = new Map(c.years.map((y) => [y.year, y.t100])), n = (e: number) => c.inns.filter((x) => x.runs >= t.get(x.year)! + e).length; return [n(3), n(-3)]; };
