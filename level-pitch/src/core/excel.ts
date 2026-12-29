/** The comparison as a workbook whose levelled figures are live formulas, so an assumption can be overtyped. */
import type { Career } from './career.ts';
import type { Config } from './config.ts';
import { ref, workbook, type Cell, type Sheet } from './xlsx.ts';

const h = (v: string): Cell => ({ v, s: 'head' });
const inp = (v: number): Cell => ({ v: Number.isFinite(v) ? v : 0, s: 'input' });

function sheet(c: Career, name: string): { sheet: Sheet; out: Record<string, string>; vals: Record<string, number> } {
  const rows: Cell[][] = [[{ v: name, s: 'title' }], [{ v: 'Shaded cells are inputs taken from the scorecards or the par. Everything else is a formula.', s: 'note' }], []], n = c.years.length, r0 = 4, r1 = r0 + n - 1;
  const S = (k: number) => `SUM(${ref(r0, k)}:${ref(r1, k)})`, at = (r: number, k: number) => ref(r, k);
  const tab = `'${name.replaceAll("'", "''").slice(0, 31)}'!`;
  const out: Record<string, string> = {}, vals: Record<string, number> = {};
  if (c.kind === 'bat') {
    rows.push(['Year', 'Innings', 'Runs', 'Dismissals', 'Par average', 'Par average, level year', 'Era factor', 'Opposition effect', 'Runs on level', 'Balls recorded', 'Runs off those balls', 'Par strike rate', 'Par strike rate, level year', 'Strike-rate runs on level'].map(h));
    c.years.forEach((y, i) => {
      const r = r0 + i, op = y.runs ? y.lRuns / (y.runs * (y.parL / y.par)) : 1, adj = y.lSr - y.srRuns * (y.parSrL / y.parSr);
      rows.push([y.year, inp(y.inns), inp(y.runs), inp(y.outs), inp(y.par), inp(y.parL), { f: `${at(r, 5)}/${at(r, 4)}`, v: y.parL / y.par, s: 'num' }, inp(op), { f: `${at(r, 2)}*${at(r, 6)}*${at(r, 7)}`, v: y.lRuns, s: 'num' }, inp(y.balls), inp(y.srRuns), inp(y.parSr), inp(y.parSrL),
        { f: Math.abs(adj) > 1e-6 ? `${at(r, 10)}+${at(r, 9)}*(${at(r, 12)}-${at(r, 11)})/100` : `${at(r, 10)}*${at(r, 12)}/${at(r, 11)}`, v: y.lSr, s: 'num' }]);
    });
    const L = c.lev, R = c.raw;
    rows.push([]);
    const line = (t: string, f: string, v: number) => { const r = rows.length; rows.push([{ v: t, s: 'head' }, { f, v, s: 'key' }]); out[t] = `${tab}${ref(r, 1)}`; vals[t] = v; };
    line('Average as played', `${S(2)}/${S(3)}`, R.avg); line('Average on level', `${S(8)}/${S(3)}`, L.avg);
    if (c.raw.ballsKnown > 0) { line('Strike rate as played', `100*${S(10)}/${S(9)}`, R.sr); line('Strike rate on level', `100*${S(13)}/${S(9)}`, L.sr); }
    return { sheet: { name, widths: [26, ...Array(13).fill(13)], rows }, out, vals };
  }
  rows.push(['Year', 'Matches', 'Balls', 'Runs', 'Wickets', 'Par economy', 'Par economy, level year', 'Par strike rate', 'Par strike rate, level year', 'Par balls per side', 'Par balls per side, level year', 'Runs effect, other settings', 'Wickets effect, other settings', 'Balls on level', 'Runs on level', 'Wickets on level'].map(h));
  c.years.forEach((y, i) => {
    const r = r0 + i, v = y.lBalls / (y.balls || 1), bL = Math.abs(v - 1) < 1e-9 ? y.parB : y.parBL, eR = y.runs ? y.lRuns / ((y.runs * v * y.parEL) / y.parE) : 1, eW = y.wkts ? y.lWkts / ((y.wkts * v * y.parS) / y.parSL) : 1;
    rows.push([y.year, inp(y.matches), inp(y.balls), inp(y.runs), inp(y.wkts), inp(y.parE), inp(y.parEL), inp(y.parS), inp(y.parSL), inp(y.parB), inp(bL), inp(eR), inp(eW),
      { f: `${at(r, 2)}*${at(r, 10)}/${at(r, 9)}`, v: y.lBalls, s: 'num' }, { f: `${at(r, 3)}*${at(r, 10)}/${at(r, 9)}*${at(r, 6)}/${at(r, 5)}*${at(r, 11)}`, v: y.lRuns, s: 'num' }, { f: `${at(r, 4)}*${at(r, 10)}/${at(r, 9)}*${at(r, 7)}/${at(r, 8)}*${at(r, 12)}`, v: y.lWkts, s: 'num' }]);
  });
  rows.push([]);
  const line = (t: string, f: string, v: number) => { const r = rows.length; rows.push([{ v: t, s: 'head' }, { f, v, s: 'key' }]); out[t] = `${tab}${ref(r, 1)}`; vals[t] = v; };
  line('Average as played', `${S(3)}/${S(4)}`, c.raw.avg); line('Average on level', `${S(14)}/${S(15)}`, c.lev.avg);
  line('Economy as played', `6*${S(3)}/${S(2)}`, c.raw.econ); line('Economy on level', `6*${S(14)}/${S(13)}`, c.lev.econ);
  line('Strike rate as played', `${S(2)}/${S(4)}`, c.raw.sr); line('Strike rate on level', `${S(13)}/${S(15)}`, c.lev.sr);
  return { sheet: { name, widths: [26, ...Array(15).fill(13)], rows }, out, vals };
}

export function comparisonBook(a: Career, b: Career, names: [string, string], cfg: Config, notes: string[], cache = true): Uint8Array<ArrayBuffer> {
  const nm = names[0] === names[1] ? [names[0].slice(0, 27), `${names[1].slice(0, 27)} (2)`] : names.map((n) => n.replace(/[\\/?*[\]:]/g, '').slice(0, 31));
  const x = sheet(a, nm[0]), y = sheet(b, nm[1]);
  const rows: Cell[][] = [[{ v: 'Level Pitch comparison', s: 'title' }], [{ v: `Both records brought to ${cfg.level}. ${notes.length ? notes.join('. ') : 'Default settings'}.`, s: 'note' }], [], [h('Statistic'), h(names[0]), h(names[1])]];
  for (const k of Object.keys(x.out)) if (y.out[k]) rows.push([k, { f: x.out[k], v: x.vals[k], s: 'num' }, { f: y.out[k], v: y.vals[k], s: 'num' }]);
  rows.push([], [{ v: 'Shows standing against contemporaries. It does not predict what either player would do today.', s: 'note' }]);
  return workbook([{ name: 'Comparison', widths: [30, 24, 24], rows }, x.sheet, y.sheet], cache);
}
