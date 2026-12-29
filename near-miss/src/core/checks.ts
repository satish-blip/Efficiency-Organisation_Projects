import { nodes } from './nodes.ts';
import { loss, type Points } from './book.ts';
import { breaker, grossAt, toSib } from './breaker.ts';
import { damage } from './wind.ts';
import { layerLoss, MID } from './model.ts';
import type { Lead } from './lead.ts';
import { sigmaTrack } from './lead.ts';
import { careerBySimulation, career, record, rng, rowOf } from './record.ts';
import type { Matrix } from './run.ts';
import { footprint, sibling, STORMS, track } from './storms.ts';
import { change, title } from './describe.ts';

export interface Check { name: string; how: string; a: number; b: number; unit: 'm' | '%' | 'x'; tol: string; status: 'PASS' | 'WARN' | 'FAIL' }
export const normal = (u: () => number): number => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
const grade = (gap: number, ok: number, warn: number): Check['status'] => (gap <= ok ? 'PASS' : gap <= warn ? 'WARN' : 'FAIL');

/** The storm with most to say about this layer: the largest expected layer loss that is not a certainty. */
export function subject(x: Matrix, attach: number, limit: number): number {
  let b = 0, best = -1;
  const c = Math.min(MID, x.gross.length - 1);
  x.storms.forEach((_, i) => { const r = rowOf(x, i, attach, limit, c); if (r.meanPaid > best && r.attach < 0.95) { best = r.meanPaid; b = i; } });
  return b;
}

export function runChecks(p: Points, x: Matrix, attach: number, limit: number, lead: Lead, draws: number): Check[] {
  const out: Check[] = [], c = Math.min(MID, x.gross.length - 1), i = subject(x, attach, limit), storm = x.storms[i], k = track(STORMS[storm]);
  const row = rowOf(x, i, attach, limit, c), wind = new Float32Array(p.n), u = rng(4711), nm = title(k.s);
  let s = 0, s2 = 0, hit = 0;
  for (let d = 0; d < draws; d++) {
    const g = grossAt(p, k, toSib([normal(u), normal(u), normal(u)], lead, k.s.y), lead, wind), l = layerLoss(g, attach, limit);
    s += l; s2 += l * l; if (g > attach) hit++;
  }
  const mean = s / draws, se = Math.sqrt(Math.max(0, s2 / draws - mean * mean) / draws) + 0.005 * limit, h = hit / draws, sh = Math.sqrt((h * (1 - h)) / draws) + 0.005;
  out.push({ name: `Layer loss, averaged over the siblings of ${nm}`, how: `Weighted grid of ${x.m} siblings against ${draws.toLocaleString('en-GB')} drawn at random`, a: row.meanPaid, b: mean, unit: 'm', tol: 'within 3 standard errors', status: grade(Math.abs(row.meanPaid - mean) / se, 3, 5) });
  out.push({ name: `Share of the siblings of ${nm} that reach the layer`, how: 'The same grid against the same random draws', a: row.attach, b: h, unit: '%', tol: 'within 3 standard errors', status: grade(Math.abs(row.attach - h) / sh, 3, 5) });
  const r = record(x, attach, limit, c, 1), q = career(r, 12).rewound, n = 20000, sim = careerBySimulation(x, attach, 12, n);
  out.push({ name: 'Chance that a 12-year career never sees the layer pay', how: `One formula against ${n.toLocaleString('en-GB')} simulated careers`, a: q, b: sim, unit: '%', tol: 'within 1.5 points', status: grade(Math.abs(q - sim), 0.015, 0.03) });
  const act = x.actual[c][i], target = act > attach ? act * 1.25 : attach, br = breaker(p, storm, target, lead);
  if (br) {
    let near = 9;
    for (let d = 0; d < draws; d++) {
      const z: [number, number, number] = [normal(u), normal(u), normal(u)], l = Math.hypot(...z), to = br.d * 1.25 * Math.cbrt(u());
      const y: typeof z = [z[0] / l * to, z[1] / l * to, z[2] / l * to];
      if (to < near && grossAt(p, k, toSib(y, lead, k.s.y), lead, wind) > target) near = to;
    }
    out.push({ name: `Nearest version of ${nm} that breaks the target`, how: `Directed search against ${draws.toLocaleString('en-GB')} random tries around it. Found: ${change(k, br.sib)}`, a: br.d, b: near, unit: 'x', tol: 'no random try more than 0.1 nearer', status: near >= br.d - 0.1 ? 'PASS' : near >= br.d - 0.25 ? 'WARN' : 'FAIL' });
  }
  footprint(k, p.lat, p.lon, wind); const g0 = loss(p, wind, c);
  footprint(sibling(k, { shift: 1e-9, dv: 0, ds: 0 }, lead), p.lat, p.lon, wind); const g1 = loss(p, wind, c);
  out.push({ name: 'A rewind that changes nothing returns the storm as recorded', how: 'Recorded path against the sibling engine at zero change', a: g0, b: g1, unit: 'm', tol: 'within 0.01%', status: grade(Math.abs(g0 - g1) / (g0 || 1), 1e-4, 1e-3) });
  // one point priced the long way round, straight from the published formulas
  const e = (x3: number) => x3 / (1 + x3);
  out.push({ name: 'Damage at 120 kt', how: 'Damage routine against the formula worked by hand: ((120 − 50) ÷ (145 − 50)) cubed, over one plus itself', a: damage(120, 145), b: e(((120 - 25.7 / 0.514444) / (145 - 25.7 / 0.514444)) ** 3), unit: '%', tol: 'exact', status: grade(Math.abs(damage(120, 145) - e(((120 - 25.7 / 0.514444) / (145 - 25.7 / 0.514444)) ** 3)), 1e-12, 1e-6) });
  let vv = 0; x.w.forEach((w, b) => { const sd = shiftAt(b, lead); vv += w * sd * sd; });
  out.push({ name: 'Spread of the sibling tracks', how: 'Standard deviation of the grid, in n mi, against the published forecast error converted to one direction', a: Math.sqrt(vv), b: sigmaTrack(lead), unit: 'x', tol: 'within 3%', status: grade(Math.abs(Math.sqrt(vv) / sigmaTrack(lead) - 1), 0.03, 0.06) });
  return out;
}
let memo: { l: Lead; s: number[] } | null = null;
const shiftAt = (b: number, l: Lead) => { if (memo?.l !== l) memo = { l, s: nodes(l, 2010).map((n) => n.shift) }; return memo.s[b]; };
