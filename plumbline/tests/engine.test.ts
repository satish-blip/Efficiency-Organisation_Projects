import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { chi2sf3, gammaQ, normCdf, simpson, invertCdf } from '../src/core/stats.ts';
import { calibration, calibrationExact, panelOf, runPool, wideningFactor, honestyTest, pool } from '../src/core/cooke.ts';
import { analyseTail, believe, fitLogNormal, frequencyPosterior, gpdFromQuantiles, gpdSf, layerSeverity, mcmcCost, severityPosterior } from '../src/core/tail.ts';
import { analyse, priorFrom, readRoom } from '../src/core/analyse.ts';
import { runChecks } from '../src/core/checks.ts';
import { BANK } from '../src/core/bank.ts';
import { blankCase, casualty, gulf } from '../src/core/presets.ts';
import type { Question, Triple } from '../src/core/model.ts';

describe('statistics', () => {
  it('chi-squared tail matches published critical values', () => {
    expect(chi2sf3(7.814727903251179)).toBeCloseTo(0.05, 10);
    expect(chi2sf3(11.344866730144373)).toBeCloseTo(0.01, 10);
    expect(chi2sf3(0)).toBe(1);
    // scipy.stats.chi2.sf for bin counts 1, 6, 6, 1
    expect(calibration([1, 6, 6, 1])).toBeCloseTo(0.9681263977904763, 12);
  });
  it('incomplete gamma agrees with integration on both branches', () => {
    for (const [a, x] of [[2.5, 1.2], [2.5, 9], [1, 3], [4, 4.9]])
      expect(gammaQ(a, x)).toBeCloseTo(1 - simpson((t) => t ** (a - 1) * Math.exp(-t), 0, x, 20000) / simpson((t) => t ** (a - 1) * Math.exp(-t), 0, 80, 200000), 6);
  });
  it('normal CDF is right at the usual points', () => {
    expect(normCdf(1.6448536269514722)).toBeCloseTo(0.95, 10);
    expect(normCdf(-4)).toBeCloseTo(3.16712418331e-5, 12);
  });
  it('inverts a piecewise-linear CDF, flat stretches included', () => {
    expect(invertCdf(0.5, [0, 1, 2, 3], [0, 0.4, 0.4, 1])).toBeCloseTo(2 + 0.1 / 0.6, 12);
  });
});

describe('Cooke engine against Anduryl 1.2.2', () => {
  const cases = JSON.parse(readFileSync(new URL('./fixtures/anduryl.json', import.meta.url), 'utf8'));
  const names = { global: 'performance', item: 'item', equal: 'equal' } as const;
  for (const c of cases)
    for (const wt of ['global', 'item', 'equal'] as const)
      it(`${c.name}, ${wt} weights`, () => {
        const answers = Object.fromEntries(c.experts.map((e: string) => [e, Object.fromEntries(Object.entries(c.answers[e]).map(([q, r1]) => [q, { r1 }]))]));
        const seeds = c.questions.filter((q: Question) => q.kind === 'seed');
        const r = runPool(panelOf(c.experts, c.questions, answers), seeds, names[wt]);
        const x = c.expected[wt];
        r.scores.forEach((s, i) => {
          // Anduryl truncates its continued fraction, which costs it up to 2e-6 near a score of one
          expect(Math.abs(s.calibration - x.calibration[i])).toBeLessThan(5e-6);
          expect(s.information).toBeCloseTo(x.information[i], 8);
        });
        // In this one case two panellists tie on mirror-image counts. Anduryl's scores for them differ in the last
        // binary digit, so its cut-off drops one of the pair. Plumbline treats the tie as a tie and keeps both.
        if (c.name === 'random8' && wt !== 'equal') {
          expect(Math.abs(x.calibration[5] - x.calibration[6])).toBeLessThan(1e-15);
          expect(r.weights.x5).toBeGreaterThan(0);
          expect(r.weights.x6).toBeGreaterThan(0);
          return;
        }
        c.questions.forEach((q: Question, i: number) => r.pooled[q.id].triple.forEach((v, j) => expect(Math.abs(v - x.dm[i][j]) / Math.max(1, Math.abs(v))).toBeLessThan(1e-6)));
      });
});

describe('Cooke engine on its own terms', () => {
  it('perfect calibration scores one', () => expect(calibration([1, 9, 9, 1])).toBeCloseTo(1, 12));
  it('exact p-values sum over the whole multinomial', () => {
    expect(calibrationExact([1, 9, 9, 1])).toBeCloseTo(1, 9);
    // two questions, both above the 95% point: only [2,0,0,0] and [0,0,0,2] are as extreme
    expect(calibrationExact([0, 0, 0, 2])).toBeCloseTo(2 * 0.05 ** 2, 12);
  });
  it('exact and approximate scores converge as questions grow', () => {
    expect(Math.abs(calibration([8, 60, 50, 2]) - calibrationExact([8, 60, 50, 2]))).toBeLessThan(0.02);
  });
  it('a missing answer drops that person from that question only', () => {
    const q: Question = { id: 'q', kind: 'target', text: 'x', unit: '', scale: 'linear' };
    const p = panelOf(['a', 'b'], [q], { a: { q: { r1: [1, 2, 3] } } });
    expect(pool(p, q, { a: 1, b: 1 })!.triple).toEqual([1, 2, 3]);
  });
  it('second-round answers replace first-round answers', () => {
    expect(panelOf([], [], { a: { q: { r1: [1, 2, 3], r2: [2, 3, 4] } } }).get('a', 'q')).toEqual([2, 3, 4]);
  });
  it('widening factor recovers a known answer', () => {
    const items = Array.from({ length: 10 }, (_, i) => ({ q: { id: 'q' + i, kind: 'seed', text: '', unit: '', scale: 'linear', truth: 10 + i } as Question, t: [8, 10, 12] as Triple }));
    expect(wideningFactor(items)).toBe(4);
    expect(wideningFactor(items.slice(0, 3))).toBeNull();
  });
  it('honesty test never sees the held-out answer', () => {
    const seeds = gulf.questions.filter((q) => q.kind === 'seed');
    const p = panelOf(gulf.experts.map((e) => e.id), gulf.questions, gulf.answers);
    const h = honestyTest(p, seeds, 'equal', {})!;
    expect(h.ratio).toBeCloseTo(1, 12);
  });
});

describe('tail model', () => {
  it('two quantiles fix the curve exactly', () => {
    for (const [s, x] of [[6, 0.5], [2, 0.05], [10, 1.2]]) {
      const d = (p: number) => (s * (p ** -x - 1)) / x;
      const g = gpdFromQuantiles(d(0.1), d(0.01));
      expect(g.xi).toBeCloseTo(x, 10);
      expect(g.sigma).toBeCloseTo(s, 9);
    }
  });
  it('layer severity equals the integral of the survival curve, including the special cases', () => {
    for (const xi of [0, 1e-10, 0.02, 0.5, 1, 1.0000001, 1.4])
      expect(layerSeverity(10, 60, 7, xi)).toBeCloseTo(simpson((y) => gpdSf(y, 7, xi), 10, 60, 4000), 7);
  });
  it('experience-only frequency is the conjugate gamma', () => {
    const f = frequencyPosterior(22, 12, null, true);
    expect(f.mean).toBeCloseTo(22.5 / 12, 4);
    // variance of ln(gamma(a)) is trigamma(a), about 1/a + 1/(2a^2) + 1/(6a^3)
    expect(f.varLog).toBeCloseTo(1 / 22.5 + 1 / (2 * 22.5 ** 2) + 1 / (6 * 22.5 ** 3), 5);
  });
  it('zero losses still gives a proper frequency', () => expect(frequencyPosterior(0, 10, null, true).mean).toBeCloseTo(0.05, 3));
  it('lognormal fit reproduces its own quantiles', () => {
    const f = fitLogNormal([Math.exp(1 - 1.6448536269514722 * 0.4) + 5, Math.exp(1) + 5, Math.exp(1 + 1.6448536269514722 * 0.4) + 5], 5);
    expect(f.mu).toBeCloseTo(1, 10); expect(f.sd).toBeCloseTo(0.4, 10); expect(f.misfit).toBeLessThan(1e-9);
  });
  it('panel-only severity returns the panel’s own quantiles', () => {
    const prior = { q90: { mu: 3, sd: 0.2, misfit: 0, clamped: false }, q99: { mu: 4.6, sd: 0.25, misfit: 0, clamped: false }, freq: null };
    const s = severityPosterior([], prior, 160);
    let a = 0, b = 0;
    for (let k = 0; k < s.w.length; k++) { a += s.w[k] * s.a[k]; b += s.w[k] * (s.a[k] + Math.log(10 ** s.xi[k] + 1)); }
    expect(a).toBeCloseTo(3, 2); expect(b).toBeCloseTo(4.6, 2);
  });
  it('the grid has converged', () => {
    for (const c of [gulf, casualty]) {
      const prior = priorFrom(c, analyse(c, false).pool);
      const a = analyseTail(c.tail, prior, false, 110)!.blend.cost;
      const b = analyseTail(c.tail, prior, false, 260)!.blend.cost;
      expect(Math.abs(a / b - 1)).toBeLessThan(0.002);
    }
  });
  it('grid and Markov chain agree within 1% on both cases, with and without the panel', () => {
    for (const c of [gulf, casualty]) {
      const prior = priorFrom(c, analyse(c, false).pool);
      const g = analyseTail(c.tail, prior, false)!;
      const m = mcmcCost(c.tail, prior, 5, 60000);
      expect(Math.abs(g.blend.cost / m.cost - 1)).toBeLessThan(0.01);
      const d = mcmcCost(c.tail, null, 5, 60000);
      expect(Math.abs(g.data!.cost / d.cost - 1)).toBeLessThan(0.03);
    }
  });
  it('experience matters less the further out you go', () => {
    const curve = analyse(gulf).tail!.curve;
    expect(curve[0].share!).toBeGreaterThan(curve.at(-1)!.share! + 0.2);
    for (const p of curve) { expect(p.share!).toBeGreaterThanOrEqual(0); expect(p.share!).toBeLessThanOrEqual(1); }
  });
  it('works with no losses at all, and says nothing when there is nothing', () => {
    const c = { ...gulf, tail: { ...gulf.tail, losses: [] } };
    const t = analyse(c).tail!;
    expect(t.data).toBeNull(); expect(t.dataShare).toBe(0); expect(t.blend.cost).toBeGreaterThan(0);
    expect(analyse(blankCase('z')).tail).toBeNull();
  });
  it('recovers known parameters from a large sample', () => {
    const n = 4000;
    const ys = Array.from({ length: n }, (_, i) => (6 * (((i + 0.5) / n) ** -0.4 - 1)) / 0.4);
    const b = believe(ys, 100, null, true);
    let x = 0; for (let k = 0; k < b.sev.w.length; k++) x += b.sev.w[k] * b.sev.xi[k];
    expect(x).toBeCloseTo(0.4, 1);
  });
});

describe('whole case', () => {
  it('no arithmetic check fails on either worked example', () => {
    for (const c of [gulf, casualty]) {
      const ks = runChecks(c, analyse(c));
      expect(ks.filter((k) => k.group === 'Arithmetic').map((k) => k.name + ' ' + k.status)).toEqual(ks.filter((k) => k.group === 'Arithmetic').map((k) => k.name + ' PASS'));
      expect(ks.some((k) => k.status === 'FAIL')).toBe(false);
    }
  });
  it('arithmetic checks pass under every pooling rule', () => {
    for (const kind of ['equal', 'item', 'own'] as const) {
      const c = { ...gulf, rule: { kind, own: { e2: 2, e3: 1 }, reason: 'x' } };
      expect(runChecks(c, analyse(c)).filter((k) => k.group === 'Arithmetic' && k.status !== 'PASS')).toEqual([]);
    }
  });
  it('the casualty panel shows weighting failing its own test', () => expect(analyse(casualty).honesty!.ratio).toBeGreaterThan(1));
  it('reads movement toward the lead', () => {
    const r = readRoom(gulf);
    expect(r).toHaveLength(3);
    expect(r[1].spreadAfter).toBeLessThan(r[1].spreadBefore);
    expect(r[1].moves.find((m) => m.expert === 'e4')!.towardLead).toBeCloseTo(Math.log(25 / 20) / Math.log(28 / 20), 10);
  });
});

describe('practice bank', () => {
  it('has unique ids, positive answers and a source for every published figure', () => {
    expect(new Set(BANK.map((b) => b.id)).size).toBe(BANK.length);
    for (const b of BANK) { expect(b.truth).toBeGreaterThan(0); expect(b.because.length).toBeGreaterThan(4); if (b.topic !== 'Tail intuition') expect(b.url).toMatch(/^https:/); }
  });
  it('computed answers survive a second derivation', () => {
    const t = Object.fromEntries(BANK.map((b) => [b.id, b.truth]));
    const sf = (z: number) => 1 - normCdf(z);
    const near = (a: number, b: number, d = 3) => expect(a / b).toBeCloseTo(1, d);
    const binom = (n: number, p: number) => { let s = 0, c = 1; for (let k = 1; k <= n; k++) { c = (c * (n - k + 1)) / k; s += c * p ** k * (1 - p) ** (n - k); } return s; };
    const pareto = (a: number, lo: number, hi: number) => simpson((x) => Math.exp(x) * a * Math.exp(-a * x), lo, hi, 20000);
    near(t.m01, 100 * binom(10, 0.01)); near(t.m09, 100 * binom(50, 0.01)); near(t.m20, 100 * binom(20, 0.005));
    near(0.99 ** t.m02, 0.5); near(t.m03 ** -1.5, 0.1);
    near(t.m04, (100 * pareto(1.5, Math.log(0.2) / -1.5, 60)) / pareto(1.5, 0, 60));
    near(Math.exp(-20 * t.m05), 0.05);
    expect(1 - 0.99 ** t.m06).toBeGreaterThanOrEqual(0.95); expect(1 - 0.99 ** (t.m06 - 1)).toBeLessThan(0.95);
    const layer = (k: number) => simpson((x) => (x / k) ** -1.5, 10, 20); near(t.m07, 100 * (layer(1.1) / layer(1) - 1));
    const lnMean = (s: number, from: number) => simpson((z) => Math.exp(s * z - z * z / 2) / Math.sqrt(2 * Math.PI), from, s + 9, 20000);
    near(t.m08, lnMean(2, -9)); near(t.m13, (100 * lnMean(2, 2.3263478740408408)) / lnMean(2, -9));
    near(t.m10, Math.log(100) + 0.5772156649 + 1 / 200, 4); near(t.m11, 100 * Math.exp(12 * Math.log(0.9)));
    near(t.m12, (31.6227766 - 1) / 9); near(t.m14, Math.exp(10 * Math.log(1.07))); near(t.m15, 1.9607843);
    near(t.m16, 1 / sf(4)); near(t.m17, 100 * (1 - Math.exp(-0.5) - 0.5 * Math.exp(-0.5)));
    near(t.m18, (100 * pareto(2, Math.log(10), 40)) / pareto(2, 0, 40)); near(t.m19, 100 * Math.sqrt(lnMean(2, -9) / lnMean(1, -9) ** 2 - 1), 3);
  });
});
