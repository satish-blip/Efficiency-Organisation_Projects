import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decode, rowsOf, type Fmt } from '../src/core/data.ts';
import { DEFAULTS, type Config } from '../src/core/config.ts';
import { buildLevels, parAverage, parBalls, parBowlAvg, parBowlSR, parEconomy, parStrike, Y0 } from '../src/core/levels.ts';
import { batCareer, bowlCareer, type Career } from '../src/core/career.ts';
import { enough, verdict } from '../src/core/compare.ts';
import { board, innings, listed, LISTED, QUALIFY, ranked, usual } from '../src/core/board.ts';
import { countries, periodPar, spanText, union } from '../src/core/period.ts';
import { workedExample } from '../src/core/example.ts';
import { comparisonBook } from '../src/core/excel.ts';

const z = gunzipSync(readFileSync(new URL('../src/data/scorecards.bin.gz', import.meta.url)));
const d = decode(z.buffer.slice(z.byteOffset, z.byteOffset + z.byteLength) as ArrayBuffer);
const cfg = (p: Partial<Config> = {}): Config => ({ ...DEFAULTS, ...p });
const id = (n: string) => d.players.filter((p) => p.name === n).sort((x, y) => d.bAt[y.id + 1] - d.bAt[y.id] - (d.bAt[x.id + 1] - d.bAt[x.id]))[0].id;
const S = id('Sachin Tendulkar'), K = id('Virat Kohli'), M = id('Glenn McGrath'), B = id('Jasprit Bumrah'), DON = id('Donald Bradman');
const pairOf = (c: Config, kind: 'bat' | 'bowl', a: number, b: number) => { const L = buildLevels(d, c), f = (p: number) => (kind === 'bat' ? batCareer : bowlCareer)(d, L, p)! as Career; return { L, a: f(a), b: f(b) }; };

describe('scorecards match the record books', () => {
  it.each([
    ['Sachin Tendulkar', 0, 15921, 53.78], ['Sachin Tendulkar', 1, 18426, 44.83], ['Donald Bradman', 0, 6996, 99.94], ['Viv Richards', 1, 6721, 47.0], ['Virat Kohli', 0, 9230, 46.85],
  ] as const)('%s, format %i: %i runs', (n, f, runs, avg) => {
    const c = batCareer(d, buildLevels(d, cfg({ fmt: f as Fmt })), id(n))!;
    expect(c.raw.runs).toBe(runs); expect(c.raw.avg).toBeCloseTo(avg, 1);
  });
  /** Matches played, innings, runs or wickets and average as the record books had them on 21 December 2026. */
  it.each([
    ['Sachin Tendulkar', 0, 'bat', 200, 329, 15921, 53.8], ['Sachin Tendulkar', 1, 'bat', 463, 452, 18426, 44.8],
    ['Virat Kohli', 0, 'bat', 123, 210, 9230, 46.9], ['Virat Kohli', 2, 'bat', 125, 117, 4188, 48.7],
    ['Steve Smith', 1, 'bat', 170, 154, 5800, 43.3], ['Steve Smith', 2, 'bat', 67, 55, 1094, 24.9], ['Joe Root', 2, 'bat', 32, 30, 893, 35.7], ['Kane Williamson', 2, 'bat', 93, 90, 2575, 33.4],
    ['Muthiah Muralidaran', 0, 'bowl', 133, 230, 800, 22.7], ['Shane Warne', 0, 'bowl', 145, 273, 708, 25.4], ['Glenn McGrath', 0, 'bowl', 124, 243, 563, 21.6], ['Shaun Pollock', 0, 'bowl', 108, 202, 421, 23.1],
  ] as const)('%s, format %i, %s: %i matches, %i innings', (n, f, k, matches, inns, made, avg) => {
    const c = pairOf(cfg({ fmt: f as Fmt }), k, id(n), id(n)).a;
    expect([c.raw.matches, c.raw.inns, c.kind === 'bat' ? c.raw.runs : c.raw.wkts]).toEqual([matches, inns, made]); expect(c.raw.avg.toFixed(1)).toBe(avg.toFixed(1));
  });
  it('a match with neither bat nor ball counts as played, never as used', () => { const c = pairOf(cfg(), 'bat', S, K).a; expect(c.raw.used).toBe(452); expect(c.raw.matches).toBe(463); expect(c.span).toEqual([1989, 2012]); });
  it.each([['Glenn McGrath', 563, 21.64], ['Shane Warne', 708, 25.41], ['Muthiah Muralidaran', 800, 22.72], ['James Anderson', 704, 26.45]] as const)('%s: %i Test wickets', (n, w, avg) => {
    const c = bowlCareer(d, buildLevels(d, cfg({ fmt: 0 })), id(n))!;
    expect(c.raw.wkts).toBe(w); expect(c.raw.avg).toBeCloseTo(avg, 1);
  });
});

describe('pars', () => {
  const T = buildLevels(d, cfg({ fmt: 0 })), O = buildLevels(d, cfg({ fmt: 1 }));
  it('bowling average is economy times strike rate over six', () => { for (const y of [1930, 1965, 1999, 2025]) expect(parBowlAvg(T, y)).toBeCloseTo(parEconomy(T, y) * parBowlSR(T, y) / 6, 8); });
  it('ODI strike rate has climbed', () => { expect(parStrike(O, 1985)).toBeLessThan(75); expect(parStrike(O, 2023)).toBeGreaterThan(88); });
  it('only teams that played a match that year can set par', () => {
    for (const L of [T, O]) for (let y = 1990; y <= 2026; y++) for (const t of L.pool[y - Y0]) {
      let n = 0; for (let m = 0; m < d.mYear.length; m++) if (d.mYear[m] === y && d.mFmt[m] === L.cfg.fmt) n++;
      expect(n).toBeGreaterThan(0); expect(L.inPool[(y - Y0) * d.teams.length + t]).toBe(1);
    }
  });
  it('the raw 1996 ODI par equals a direct sum over the scorecards', () => {
    const L = buildLevels(d, cfg({ fmt: 1, smooth: 'raw' })), nT = d.teams.length, i = (1996 - Y0) * nT; let r = 0, o = 0;
    for (let k = 0; k < d.bRuns.length; k++) if (d.mFmt[d.bM[k]] === 1 && d.mYear[d.bM[k]] === 1996 && d.bPos[k] <= 7 && L.inPool[i + d.bTeam[k]] && L.inPool[i + d.bOpp[k]]) { r += d.bRuns[k]; o += d.bOut[k]; }
    expect(parAverage(L, 1996)).toBeCloseTo(r / o, 8);
  });
});

describe('levelling', () => {
  it('an innings in the level year is unchanged, but for the runs a player added to par', () => {
    const { a } = pairOf(cfg({ level: 1998, own: 'in' }), 'bat', S, K); if (a.kind !== 'bat') throw 0;
    const x = a.inns.filter((q) => q.year === 1998); expect(x.length).toBe(33);
    for (const q of x) { expect(q.lRuns).toBeCloseTo(q.runs, 9); expect(q.fS).toBeCloseTo(1, 9); }
    const o = pairOf(cfg({ level: 1998 }), 'bat', S, K).a; if (o.kind !== 'bat') throw 0;
    for (const q of o.inns.filter((z) => z.year === 1998)) { expect(q.fA).toBeGreaterThan(1); expect(q.fA).toBeLessThan(1.04); }
  });
  it('every player is brought to the same par', () => {
    const L = buildLevels(d, cfg({ fmt: 0 })), t = parAverage(L, L.cfg.level);
    for (const p of [S, K, DON]) for (const y of batCareer(d, L, p)!.years) expect(y.parL).toBe(t);
    for (const p of [M, B]) for (const y of bowlCareer(d, L, p)!.years) { expect(y.parEL).toBe(parEconomy(L, L.cfg.level)); expect(y.parSL).toBe(parBowlSR(L, L.cfg.level)); }
  });
  it('every innings carries the factor of its own year and never changes the dismissal', () => {
    const { a } = pairOf(cfg(), 'bat', S, K); if (a.kind !== 'bat') throw 0;
    const y = new Map(a.years.map((q) => [q.year, q.parL / q.par]));
    for (const q of a.inns) expect(q.lRuns).toBeCloseTo(q.runs * y.get(q.year)!, 8);
    expect(a.lev.outs).toBe(a.raw.outs);
  });
  it('the gap between two players does not depend on the level year', () => {
    for (const [k, p, q, f] of [['bat', S, K, 1], ['bowl', M, B, 0]] as const) {
      const r = [1960, 1985, 2003, 2025].filter((y) => f === 0 || y >= 1975).map((level) => { const x = pairOf(cfg({ fmt: f, level }), k, p, q); return x.a.lev.avg / x.b.lev.avg; });
      for (const v of r) expect(v).toBeCloseTo(r[0], 6);
    }
  });
  it('bowling identity survives levelling', () => { for (const p of [M, B]) { const c = bowlCareer(d, buildLevels(d, cfg({ fmt: 0 })), p)!; expect(c.lev.avg).toBeCloseTo(c.lev.econ * c.lev.sr / 6, 8); } });
  it('overs per match move with the workload switch only', () => {
    const on = bowlCareer(d, buildLevels(d, cfg({ fmt: 0 })), M)!, off = bowlCareer(d, buildLevels(d, cfg({ fmt: 0, workload: false })), M)!;
    expect(off.lev.balls).toBeCloseTo(off.raw.balls, 6); expect(on.lev.avg).toBeCloseTo(off.lev.avg, 0); expect(parBalls(buildLevels(d, cfg({ fmt: 0 })), 1960)).toBeGreaterThan(0);
  });
  it('taking Bradman out of his own par raises his levelled average', () => {
    const L = (own: 'in' | 'out') => batCareer(d, buildLevels(d, cfg({ fmt: 0, own })), DON)!.lev.avg; expect(L('out')).toBeGreaterThan(L('in') + 1);
  });
  it('headline results hold', () => {
    const o = pairOf(cfg(), 'bat', S, K); expect(o.a.lev.avg).toBeCloseTo(52.0, 1); expect(o.b.lev.avg).toBeCloseTo(60.2, 0); expect(o.a.lev.sr).toBeCloseTo(107.9, 1);
    const t = pairOf(cfg({ fmt: 0 }), 'bowl', M, B); expect(t.a.lev.avg).toBeCloseTo(20.1, 1); expect(t.b.lev.avg).toBeCloseTo(20.3, 1);
  });
  it('no setting yields a missing or negative number', () => {
    const alt: Partial<Config>[] = [{ pool: 10 }, { pool: 'all' }, { peers: 'all' }, { smooth: 'raw' }, { smooth: 'near' }, { own: 'in' }, { opposition: true }, { onlyPool: true }, { strikeRate: 'points' }, { economy: 'compressed' }, { byType: true }, { workload: false }, { wickets: 'asBowled' }];
    for (const f of [0, 1] as const) for (const a of alt) for (const [k, p, q] of [['bat', S, K], ['bowl', M, B]] as const) {
      const x = pairOf(cfg({ fmt: f, ...a }), k, p, q); for (const c of [x.a, x.b]) for (const m of ['avg', 'sr'] as const) { expect(c.lev[m]).toBeGreaterThan(0); expect(Number.isFinite(c.lev[m])).toBe(true); }
    }
  }, 60000);
});

describe('verdicts never outrun the evidence', () => {
  it('a player against themself is a tie at even odds', () => { const x = pairOf(cfg(), 'bat', S, S), v = verdict(x.a, x.b, x.L, 'avg'); expect(v.call).toBe('tie'); expect(v.p).toBeCloseTo(0.5, 1); });
  it('swapping the two players swaps the answer', () => {
    const x = pairOf(cfg(), 'bat', S, K), v = verdict(x.a, x.b, x.L, 'sr'), w = verdict(x.b, x.a, x.L, 'sr');
    expect(v.call).toBe('clear'); expect(w.call).toBe('clear'); expect(v.ahead).toBe('a'); expect(w.ahead).toBe('b');
  });
  it('a handful of matches gets no verdict', () => {
    const L = buildLevels(d, cfg({ fmt: 0 })), p = d.players.find((q) => { const c = rowsOf(d, q.id, 0, 'bat'); return c.length === 3; })!;
    const c = batCareer(d, L, p.id)!; expect(enough(c, 'avg')).toBe(false); expect(verdict(c, batCareer(d, L, S)!, L, 'avg').call).toBe('none');
  });
  it('the band holds the point estimate', () => { const x = pairOf(cfg(), 'bat', S, K), v = verdict(x.a, x.b, x.L, 'avg'); expect(v.a.lo).toBeLessThan(x.a.lev.avg); expect(v.a.hi).toBeGreaterThan(x.a.lev.avg); });
  it('weakly evidenced bowling figures a decade apart are never "clear"', () => { const x = pairOf(cfg({ fmt: 1 }), 'bowl', id('Joel Garner'), id('Jason Holder')), v = verdict(x.a, x.b, x.L, 'sr'); expect(v.call).not.toBe('clear'); });
});

it('the board is ordered, finite and led by Bradman', () => {
  const r = board(d, buildLevels(d, cfg({ fmt: 0 })), 'bat', 'avg');
  expect(d.players[r[0].pid].name).toBe('Donald Bradman');
  for (let i = 1; i < r.length; i++) { expect(Number.isFinite(r[i].lev)).toBe(true); expect(r[i].lev).toBeLessThanOrEqual(r[i - 1].lev); }
});

describe('Excel workbook', () => {
  /** Recalculates every formula from the inputs alone, using the uncached workbook. */
  const recalc = (bytes: Uint8Array) => {
    const txt = new TextDecoder('latin1').decode(bytes), sheets = [...txt.matchAll(/<sheetData>([\s\S]*?)<\/sheetData>/g)].map((m) => m[1]);
    const book = sheets.map((s) => new Map([...s.matchAll(/<c r="([A-Z]+\d+)"[^>]*?(?:\/>|>([\s\S]*?)<\/c>)/g)].map((m) => [m[1], m[2] ?? ''])));
    const names = [...txt.matchAll(/<sheet name="([^"]+)"/g)].map((m) => m[1]);
    const val = (s: number, a: string): number => {
      const c = book[s].get(a) ?? '', f = /<f>([\s\S]*?)<\/f>/.exec(c);
      if (!f) return Number(/<v>([\s\S]*?)<\/v>/.exec(c)?.[1] ?? 0);
      let e = f[1].replaceAll('&apos;', "'").replaceAll('&#39;', "'").replaceAll('$', '');
      e = e.replace(/SUM\(([A-Z]+)(\d+):[A-Z]+(\d+)\)/g, (_, col, x, y) => { let t = 0; for (let i = +x; i <= +y; i++) t += val(s, col + i); return `(${t})`; });
      e = e.replace(/'([^']+)'!([A-Z]+\d+)/g, (_, n, r) => `(${val(names.indexOf(n), r)})`).replace(/\b([A-Z]+\d+)\b/g, (r) => `(${val(s, r)})`);
      if (/[^0-9eE+\-*/(). ]/.test(e)) throw new Error(`cannot read ${e}`);
      return Function(`return ${e}`)() as number;
    };
    return { book, val };
  };
  it.each([['bat', S, K, 1, {}], ['bowl', M, B, 0, {}], ['bat', S, K, 1, { strikeRate: 'points', opposition: true }], ['bowl', M, B, 0, { economy: 'compressed', opposition: true, workload: false }]] as const)('%s formulas reproduce the engine (%#)', (k, p, q, fmt, extra) => {
    const x = pairOf(cfg({ fmt, ...extra } as Partial<Config>), k, p, q), { val } = recalc(comparisonBook(x.a, x.b, ['One', 'Two'], x.L.cfg, [], false));
    const want = k === 'bat' ? ['raw.avg', 'lev.avg', 'raw.sr', 'lev.sr'] : ['raw.avg', 'lev.avg', 'raw.econ', 'lev.econ', 'raw.sr', 'lev.sr'];
    want.forEach((w, i) => { const [s, m] = w.split('.') as ['raw', 'avg']; expect(val(0, `B${5 + i}`)).toBeCloseTo(x.a[s][m], 5); expect(val(0, `C${5 + i}`)).toBeCloseTo(x.b[s][m], 5); });
  });
});

describe('the worked example on the Method page', () => {
  const e = workedExample(d, { bat: S, rival: K, bowl: M }), Y = e.c.years.find((y) => y.year === e.year)!;
  it('rebuilds the same par and factor as the engine', () => {
    expect(e.window.par).toBeCloseTo(Y.par, 9); expect(e.level.par).toBeCloseTo(Y.parL, 9); expect(e.inns.runs * e.factor).toBeCloseTo(e.inns.lRuns, 9);
  });
  it('adds up to the career figures', () => {
    expect(e.c.years.reduce((t, y) => t + y.lRuns, 0) / e.c.raw.outs).toBeCloseTo(e.c.lev.avg, 9);
    const q = e.bowlYear; expect((q.runs / q.wkts) * (q.parEL / q.parE) * (q.parSL / q.parS)).toBeCloseTo(q.lRuns / q.lWkts, 9);
  });
  it('still says what its sentences say', () => {
    expect([e.v.call, e.v.ahead]).toEqual(['lean', 'b']); expect(e.level.rows.length).toBe(4); expect(e.factor).toBeGreaterThan(1);
    const q = e.bowlYear; expect(q.parEL).toBeGreaterThan(q.parE); expect(q.parSL).toBeLessThan(q.parS); const f = (q.parEL * q.parSL) / (q.parE * q.parS); expect(f).toBeLessThan(1); expect(f).toBeGreaterThan(0.88);
  });
});

describe('who is listed', () => {
  const pass = (k: 'bat' | 'bowl') => { const n = [0, 0, 0]; for (const p of d.players) innings(d, p.id, k).forEach((x, f) => { if (x >= LISTED[f]) n[f]++; }); return n; };
  it('counts innings batted and bowled, not matches', () => {
    expect(LISTED).toEqual([15, 20, 20]); expect(pass('bat')).toEqual([1466, 1077, 1058]); expect(pass('bowl')).toEqual([851, 778, 778]);
    expect(d.players.filter((p) => listed(d, p.id)).length).toBe(2907);
  });
  it('keeps the greats and leaves out the one-innings wonders', () => {
    for (const p of [S, K, M, B, DON]) expect(listed(d, p)).toBe(true);
    for (const [f, k, m] of [[0, 'bat', 'sr'], [1, 'bat', 'sr'], [2, 'bat', 'sr'], [0, 'bowl', 'avg'], [2, 'bowl', 'econ']] as const)
      for (const r of board(d, buildLevels(d, cfg({ fmt: f })), k, m).slice(0, 50)) { expect(innings(d, r.pid, k)[f]).toBeGreaterThanOrEqual(LISTED[f]); expect(r.made).toBeGreaterThanOrEqual(QUALIFY[k][f]); expect(r.total).toBeGreaterThanOrEqual(r.made); }
  });
});

describe('par over the years played, and periods', () => {
  const L0 = () => buildLevels(d, cfg({ fmt: 0 }));
  it('joins careers that overlap and keeps a gap between those that do not', () => {
    expect(union([[1989, 2013], [2011, 2026]])).toEqual([[1989, 2026]]); expect(spanText(union([[2010, 2026], [1928, 1948]]))).toBe('1928 to 1948 and 2010 to 2026');
  });
  it('is the pooled average of the pool matches, with own records out', () => {
    const L = L0(), own = new Set(rowsOf(d, S, 0, 'bat')); let a = 0, b = 0;
    for (let r = 0; r < d.nB; r++) { const m = d.bM[r], y = d.mYear[m]; if (d.mFmt[m] !== 0 || y < 1989 || y > 2013 || d.bPos[r] > 7 || own.has(r)) continue; const at = (y - Y0) * d.teams.length; if (!L.inPool[at + d.bTeam[r]] || !L.inPool[at + d.bOpp[r]]) continue; a += d.bRuns[r]; b += d.bOut[r]; }
    expect(periodPar(d, L, 'bat', [[1989, 2013]], [S]).avg).toBeCloseTo(a / b, 9);
    expect(periodPar(d, L, 'bat', [[1928, 1948]], [DON]).avg).toBeLessThan(periodPar(d, L, 'bat', [[1928, 1948]]).avg);
  });
  it('bowling: average is economy times strike rate over six, and types can be split', () => {
    const p = periodPar(d, L0(), 'bowl', [[1993, 2007]], [M], 0); expect(p.avg).toBeCloseTo((p.econ * p.sr) / 6, 9); expect(periodPar(d, L0(), 'bowl', [[1993, 2007]], [M], 1).avg).not.toBeCloseTo(p.avg, 2);
  });
  it('the par line never moves a levelled figure', () => {
    const x = pairOf(cfg({ fmt: 0 }), 'bat', S, K), y = pairOf(cfg({ fmt: 0, parYears: 'all' }), 'bat', S, K); expect(y.a.lev).toEqual(x.a.lev); expect(y.b.lev).toEqual(x.b.lev);
  });
  it('a period board counts only what happened inside it', () => {
    const rows = board(d, L0(), 'bat', 'avg', [1990, 1999]); expect(rows.length).toBeGreaterThan(40);
    for (const r of rows) { expect(r.from).toBeGreaterThanOrEqual(1990); expect(r.to).toBeLessThanOrEqual(1999); expect(r.made).toBeGreaterThanOrEqual(1500); }
    const s = rows.find((r) => r.pid === S)!; let n = 0, o = 0; for (const r of rowsOf(d, S, 0, 'bat')) if (d.mYear[d.bM[r]] >= 1990 && d.mYear[d.bM[r]] <= 1999) { n += d.bRuns[r]; o += d.bOut[r]; }
    expect(o).toBeGreaterThan(80); expect(Math.abs(s.raw - n / o)).toBeLessThan(4);
    const ind = ranked(rows.filter((r) => d.players[r.pid].team === d.teams.indexOf('India')), 'bat'); expect(ind[0].rank).toBe(1); expect(ind.map((r) => r.rank)).toEqual(ind.map((_, i) => i + 1));
  });
  it('country lines add up to the innings on file', () => {
    const L = buildLevels(d, cfg({ fmt: 1 })), t = d.teams.indexOf('India'), c = countries(d, L, 'bowl', [2010, 2019], false).find((x) => x.team === t)!; let a = 0, w = 0;
    for (let r = 0; r < d.nW; r++) { const m = d.wM[r]; if (d.mFmt[m] === 1 && d.wTeam[r] === t && d.mYear[m] >= 2010 && d.mYear[m] <= 2019) { a += d.wRuns[r]; w += d.wWkts[r]; } }
    expect(c.raw.avg).toBeCloseTo(a / w, 9); expect(c.lev.avg).toBeCloseTo((c.lev.econ * c.lev.sr) / 6, 9);
  });
});

describe('the minimum on the all-time tables', () => {
  it('is 3,000 / 2,000 / 1,000 runs or 200 / 150 / 50 wickets, in proportion for a period or a country', () => {
    expect([0, 1, 2].map((f) => usual('bat', f))).toEqual([3000, 2000, 1000]); expect([0, 1, 2].map((f) => usual('bowl', f))).toEqual([200, 150, 50]);
    expect(usual('bowl', 0, [1990, 1999])).toBe(100); expect(usual('bowl', 0, [1980, 2009])).toBe(200); expect(usual('bowl', 0, [1990, 1999], true)).toBe(50); expect(usual('bat', 0, [2005, 2005])).toBe(200); expect(usual('bowl', 2, [2024, 2024])).toBe(15);
  });
  it('keeps short careers from sitting above Muralidaran', () => {
    const mur = id('Muthiah Muralidaran'), at = (onlyPool: boolean, min?: number) => board(d, buildLevels(d, cfg({ fmt: 0, onlyPool })), 'bowl', 'avg', undefined, min).find((r) => r.pid === mur)!;
    expect(at(true)).toMatchObject({ made: 628, total: 800 }); expect(at(false)).toMatchObject({ made: 800, total: 800 });
    expect(at(true).rank).toBeLessThan(at(true, 100).rank); expect(at(false).rank).toBe(7);
  });
  it('ranked by total, the most wickets and the most runs come first', () => {
    const L = buildLevels(d, cfg({ fmt: 0 })), w = board(d, L, 'bowl', 'sum'), b = board(d, L, 'bat', 'sum');
    expect(d.players[w.find((r) => r.rawRank === 1)!.pid].name).toBe('Muthiah Muralidaran'); expect(b.find((r) => r.rawRank === 1)!.pid).toBe(S);
    for (const t of [w, b]) for (let i = 1; i < t.length; i++) expect(t[i - 1].lev).toBeGreaterThanOrEqual(t[i].lev);
  });
});
