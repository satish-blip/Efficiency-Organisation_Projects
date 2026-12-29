/** Every core number, computed a second way. Shown live on the Method screen and re-run in the tests. */
import type { Case } from './model.ts';
import { seedsOf } from './model.ts';
import { calibration, calibrationExact, relativeInformation, toT, fromT, bounds, panelOf } from './cooke.ts';
import { gpdSf, layerSeverity, mcmcCost } from './tail.ts';
import { mulberry32, simpson } from './stats.ts';
import { priorFrom, type Analysis } from './analyse.ts';
import { num, pct } from './format.ts';

export type Status = 'PASS' | 'WARN' | 'FAIL';
export interface Check { id: string; group: 'Arithmetic' | 'Judgement'; name: string; a: string; b: string; how: string; tolerance: string; status: Status; note?: string }

const grade = (gap: number, pass: number, warn: number): Status => (gap <= pass ? 'PASS' : gap <= warn ? 'WARN' : 'FAIL');
const rel = (a: number, b: number) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-12);

export function runChecks(c: Case, an: Analysis): Check[] {
  const out: Check[] = [];
  const add = (x: Check) => out.push(x);
  const seeds = seedsOf(c);
  const scored = an.pool.scores.filter((s) => s.n > 0);

  const total = Object.values(an.pool.weights).reduce((a, b) => a + b, 0);
  if (c.experts.length && total > 0)
    add({ id: 'weights', group: 'Arithmetic', name: 'Panel weights add up to one', a: num(total, 6), b: '1', how: 'Sum of the published weights.', tolerance: '1e-9', status: grade(Math.abs(total - 1), 1e-9, 1e-6) });

  if (scored.length) {
    const best = scored.reduce((m, s) => (s.calibration > m.calibration ? s : m));
    const x = 2 * best.n * relativeInformation(best.counts);
    // density of chi-squared(3), substituting t = s^2 to remove the square-root cusp at zero
    const tail = 1 - simpson((s) => (2 * s * s * Math.exp(-s * s / 2)) / Math.sqrt(2 * Math.PI), 0, Math.sqrt(x), 4000);
    add({ id: 'chi2', group: 'Arithmetic', name: 'Best calibration score', a: num(best.calibration, 6), b: num(tail, 6), how: 'Closed form against Simpson integration of the chi-squared density.', tolerance: '1e-8', status: grade(Math.abs(best.calibration - tail), 1e-8, 1e-6) });
  }

  const q = c.questions.find((k) => k.role === 'q99' && an.pool.pooled[k.id]);
  if (q) {
    const p = panelOf(c.experts.map((e) => e.id), c.questions, c.answers);
    const pooled = an.pool.pooled[q.id];
    const b = bounds(p, q)!;
    // sample the mixture directly: choose an expert, then a point inside that expert's own density
    const rng = mulberry32(99);
    const rows = c.experts.map((e) => ({ e: e.id, t: p.get(e.id, q.id) })).filter((r) => r.t);
    const w = rows.map((r) => weightOn(c, an, r.e, q.id));
    const W = w.reduce((s, v) => s + v, 0);
    const N = 200000;
    const xs = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      let u = rng() * W;
      let k = 0;
      while (k < rows.length - 1 && u > w[k]) u -= w[k++];
      const t = rows[k].t!.map((v) => toT(q, v));
      const v = rng();
      const y = rng();
      xs[i] = v < 0.05 ? b[0] + y * (t[0] - b[0]) : v < 0.5 ? t[0] + y * (t[1] - t[0]) : v < 0.95 ? t[1] + y * (t[2] - t[1]) : t[2] + y * (b[1] - t[2]);
    }
    xs.sort();
    const mc = fromT(q, xs[N / 2]);
    add({ id: 'pool', group: 'Arithmetic', name: 'Pooled median, 1-in-100 loss', a: num(pooled.triple[1], 5), b: num(mc, 5), how: 'Exact inversion of the mixture against 200,000 random draws from it.', tolerance: '1.5%', status: grade(rel(pooled.triple[1], mc), 0.015, 0.04) });
  }

  const T = an.tail;
  if (T) {
    const { sigma, xi } = T.params;
    const ya = c.tail.attach - c.tail.threshold;
    const closed = layerSeverity(ya, ya + c.tail.limit, sigma, xi);
    const quad = simpson((y) => gpdSf(y, sigma, xi), ya, ya + c.tail.limit, 2000);
    add({ id: 'layer', group: 'Arithmetic', name: 'Loss to the layer, per large loss', a: num(closed, 6), b: num(quad, 6), how: 'Closed form against numerical integration of the survival curve, at the average blended parameters.', tolerance: '1e-6', status: grade(rel(closed, quad), 1e-6, 1e-4) });

    const mc = mcmcCost(c.tail, priorFrom(c, an.pool));
    add({ id: 'cost', group: 'Arithmetic', name: 'Expected annual loss to the layer, $m', a: num(T.blend.cost, 5), b: `${num(mc.cost, 5)} ± ${num(2 * mc.se, 2)}`, how: `Grid integration against ${mc.draws.toLocaleString('en-GB')} Markov chain draws. The two share no integration code.`, tolerance: '2%', status: grade(rel(T.blend.cost, mc.cost), 0.02 + (2 * mc.se) / mc.cost, 0.06) });

    if (T.panel) {
      if (T.conflict !== null)
        add({ id: 'conflict', group: 'Judgement', name: 'Do the experience and the panel agree?', a: `${num(T.conflict, 2)} sd apart`, b: 'under 1.5', how: 'Gap between the two log costs, in combined standard deviations.', tolerance: '1.5, then 2.5', status: grade(T.conflict, 1.5, 2.5), note: T.conflict > 1.5 ? 'The panel and the experience tell different stories. Find out why before you average them.' : undefined });
      add({ id: 'misfit', group: 'Judgement', name: 'Does a smooth curve honour the panel’s three numbers?', a: `${num(T.misfit, 2)} sd`, b: 'under 0.35', how: 'Distance from the pooled median to the fitted lognormal median.', tolerance: '0.35, then 0.8', status: grade(T.misfit, 0.35, 0.8), note: T.misfit > 0.35 ? 'The pooled view is lopsided, and the smooth curve loses some of that.' : undefined });
      add({ id: 'cut', group: 'Judgement', name: 'Panel belief outside the model', a: pct(T.priorCut, 1), b: 'under 15%', how: 'Share of the pooled view that implies a tail lighter than exponential, or ξ above 1.5. The model discards it.', tolerance: '15%, then 35%', status: grade(T.priorCut, 0.15, 0.35) });
      if (T.clamped)
        add({ id: 'clamp', group: 'Judgement', name: 'Answers below the threshold', a: 'yes', b: 'none', how: 'A loss above the threshold cannot be smaller than the threshold.', tolerance: 'none', status: 'WARN', note: 'The pooled 5% point sits at or below the threshold. Ask the panel to look at the question again.' });
    }
    add({ id: 'data', group: 'Judgement', name: 'Losses above the threshold', a: String(T.n), b: 'at least 10', how: 'With fewer than 3 the experience is not fitted on its own.', tolerance: '10, then 3', status: T.n >= 10 ? 'PASS' : T.n >= 3 ? 'WARN' : 'FAIL', note: T.n < 3 ? 'There is too little experience to fit. The answer is almost all judgement.' : undefined });
  }

  if (c.experts.length) {
    const exact = scored.length ? Math.max(...scored.map((s) => Math.abs(calibration(s.counts) - calibrationExact(s.counts)))) : 0;
    add({ id: 'seeds', group: 'Judgement', name: 'Seed questions with known answers', a: String(seeds.length), b: 'at least 10', how: 'Scores on fewer questions are mostly noise.', tolerance: '10, then 5', status: seeds.length >= 10 ? 'PASS' : seeds.length >= 5 || an.pool.rule === 'equal' ? 'WARN' : 'FAIL' });
    if (scored.length)
      add({ id: 'exact', group: 'Judgement', name: 'Calibration scores, approximate against exact', a: `largest gap ${num(exact, 2)}`, b: 'under 0.15', how: 'The chi-squared approximation against a full count of every possible outcome.', tolerance: '0.15, then 0.3', status: grade(exact, 0.15, 0.3), note: exact > 0.15 ? 'With this few seeds, treat the scores as a ranking and not as probabilities.' : undefined });
    if (an.honesty && an.pool.rule !== 'equal')
      add({ id: 'honesty', group: 'Judgement', name: 'Does weighting beat a plain average?', a: `${num(an.honesty.ratio, 3)} of its error`, b: 'below 1', how: `Each of ${an.honesty.n} seeds forecast with weights built from the others. Pinball loss.`, tolerance: '1, then 1.25', status: grade(an.honesty.ratio, 1, 1.25), note: an.honesty.ratio > 1 ? 'On this panel, equal weights predicted held-out seeds better. Consider using them.' : undefined });
  }
  return out;
}

function weightOn(c: Case, an: Analysis, expert: string, question: string): number {
  if (an.pool.rule !== 'item') return an.pool.weights[expert] ?? 0;
  const s = an.pool.scores.find((x) => x.id === expert)!;
  if (!(s.calibration >= an.pool.cutoff)) return 0;
  const p = panelOf(c.experts.map((e) => e.id), c.questions, c.answers);
  const q = c.questions.find((x) => x.id === question)!;
  const b = bounds(p, q)!;
  const t = p.get(expert, question)!.map((v) => toT(q, v));
  const e = [b[0], ...t, b[1]];
  const info = Math.log(b[1] - b[0]) + [0.05, 0.45, 0.45, 0.05].reduce((a, m, i) => a + m * Math.log(m / (e[i + 1] - e[i])), 0);
  return s.calibration * info;
}
