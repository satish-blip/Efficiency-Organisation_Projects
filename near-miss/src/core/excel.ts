import { money } from './format.ts';
import type { Case } from './model.ts';
import { career, type Record } from './record.ts';
import type { Matrix } from './run.ts';
import { LAST_YEAR, STORMS } from './storms.ts';
import { title } from './describe.ts';
import { type Cell, col, type Sheet } from './xlsx.ts';
import { layerLoss } from './model.ts';

const sig = (x: number) => Number(x.toPrecision(6));
export function sheets(c: Case, x: Matrix, r: Record): Sheet[] {
  const k = Math.min(1, x.gross.length - 1), last = col(x.m + 1);
  // storms none of whose siblings come within a tenth of the attachment add nothing and are left out
  const keep = r.rows.map((row, i) => ({ row, i })).filter(({ row, i }) => { let hi = row.actual; for (let b = 0; b < x.m; b++) hi = Math.max(hi, x.gross[k][i * x.m + b]); return hi > 0 && hi >= c.attach / 10; });
  const n = keep.length, S0 = 5, end = S0 + n - 1;
  const A = 'Summary!$B$6', L = 'Summary!$B$7';
  const storms: Cell[][] = keep.map(({ row, i }, j) => {
    const e = S0 + j, g = `Siblings!$C$${e}:$${last}$${e}`, w = `Siblings!$C$4:$${last}$4`, act = `C${e}`;
    let mean = 0, at = 0;
    for (let b = 0; b < x.m; b++) { const v = sig(x.gross[k][i * x.m + b]); mean += x.w[b] * layerLoss(v, c.attach, c.limit); if (v > c.attach) at += x.w[b]; }
    return [title(STORMS[row.storm]), STORMS[row.storm].y, { v: sig(row.actual), s: 'input' },
      { f: `MAX(0,MIN(${L},${act}-${A}))`, v: layerLoss(sig(row.actual), c.attach, c.limit), s: 'num' },
      { f: `SUMPRODUCT(${w},(${g}>${A})*(${g}-${A})-(${g}>${A}+${L})*(${g}-${A}-${L}))`, v: mean, s: 'num' },
      { f: `SUMPRODUCT(${w},--(${g}>${A}))`, v: at, s: 'pct' },
      { f: `LN(MAX(1E-12,1-F${e}))`, v: Math.log(Math.max(1e-12, 1 - at)), s: 'num' }];
  });
  const years = Array.from({ length: r.years }, (_, i): Cell[] => {
    const e = S0 + i, y = r.byYear[i], rng = (q: string) => `Storms!$${q}$${S0}:$${q}$${end}`;
    return [y.y, { f: `SUMIF(${rng('B')},A${e},${rng('D')})`, v: y.paid, s: 'num' }, { f: `SUMIF(${rng('B')},A${e},${rng('E')})`, v: y.rewound, s: 'num' }, { f: `EXP(SUMIF(${rng('B')},A${e},${rng('G')}))`, v: y.quiet, s: 'pct' }];
  });
  const yEnd = S0 + r.years - 1, yr = (q: string) => `Years!${q}${S0}:${q}${yEnd}`, q = career(r, 12);
  const summary: Cell[][] = [
    [{ v: `Near Miss: ${c.name}`, s: 'title' }], [{ v: 'Wind only. Not a technical price. $m throughout. Blue cells are inputs; everything else is calculated from them.', s: 'note' }], [], [{ v: 'Inputs', s: 'head' }, { v: '', s: 'head' }],
    ['First and last season', `${x.from} to ${LAST_YEAR}`], ['Attachment', { v: c.attach, s: 'input' }], ['Limit', { v: c.limit, s: 'input' }], ['Career length, years', { v: 12, s: 'input' }], ['Rewind, hours', c.lead], ['Damage factor', c.damage], [],
    [{ v: 'Results', s: 'head' }, { v: '', s: 'head' }],
    ['Burn as it happened, a year', { f: `AVERAGE(${yr('B')})`, v: r.paid, s: 'key' }],
    ['Rewound burn, a year', { f: `AVERAGE(${yr('C')})`, v: r.rewound, s: 'key' }],
    ['Chance of a layer loss in a year, rewound', { f: `1-AVERAGE(${yr('D')})`, v: r.hit, s: 'pct' }],
    ['Chance a career never sees one, rewound', { f: '(1-B15)^B8', v: q.rewound, s: 'pct' }],
    ['Years with a layer loss, as it happened', { f: `COUNTIF(${yr('B')},">0")`, v: r.byYear.filter((y) => y.paid > 0).length, s: 'int' }], [],
    [{ v: `Storms left out, because no sibling reaches a tenth of the attachment (${money(c.attach / 10)}): ${r.rows.length - n}. If you lower the attachment a long way, export again.`, s: 'note' }],
  ];
  const head = (h: string[]): Cell[] => h.map((v) => ({ v, s: 'head' as const }));
  return [
    { name: 'Summary', widths: [44, 20], rows: summary },
    { name: 'Storms', widths: [32, 8, 16, 16, 18, 18, 14], rows: [[{ v: 'Each storm, as recorded and rewound', s: 'title' }], [{ v: 'Column E weighs the layer loss of every sibling on the Siblings sheet.', s: 'note' }], [], head(['Storm', 'Year', 'Recorded loss', 'Layer, as it happened', 'Layer, rewound average', 'Siblings reaching layer', 'Log of the rest']), ...storms] },
    { name: 'Years', widths: [10, 18, 18, 22], rows: [[{ v: 'By season', s: 'title' }], [], [], head(['Year', 'As it happened', 'Rewound', 'Chance of no layer loss']), ...years] },
    { name: 'Siblings', widths: [32, 8], rows: [[{ v: 'Gross loss of every sibling, $m', s: 'title' }], [{ v: 'Row 4 holds the weights. Losses come from the wind model and are values, not formulas.', s: 'note' }], [], [{ v: 'Weight', s: 'head' }, { v: '', s: 'head' }, ...Array.from(x.w, (v): Cell => v)],
      ...keep.map(({ row, i }): Cell[] => [title(STORMS[row.storm]), STORMS[row.storm].y, ...Array.from(x.gross[k].subarray(i * x.m, (i + 1) * x.m), sig)])] },
  ];
}
