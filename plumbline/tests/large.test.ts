import { expect, test } from 'vitest';
import { analyseTail, group, logLik, mcmcCost } from '../src/core/tail.ts';

/** A repeatable GPD sample with known parameters. */
const sample = (n: number, sigma: number, xi: number) => {
  let s = 12345;
  const u = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return (s + 0.5) / 4294967296; };
  return Array.from({ length: n }, () => (sigma * (u() ** -xi - 1)) / xi);
};

test('grouping keeps the count, the total and the log likelihood surface', () => {
  const ys = sample(20000, 6, 0.4);
  const g = group(ys);
  expect(g.y.length).toBeLessThanOrEqual(450);
  expect(g.w.reduce((a, b) => a + b, 0)).toBe(20000);
  expect(g.w.reduce((a, b, i) => a + b * g.y[i], 0)).toBeCloseTo(ys.reduce((a, b) => a + b, 0), 4);
  const at = (s: number, x: number) => logLik(g.y, s, x, g.w, g.n) - logLik(ys, s, x);
  // only differences across the surface matter to the posterior
  for (const [s, x] of [[5.8, 0.38], [6.2, 0.42], [6, 0.45], [6.3, 0.36]]) expect(Math.abs(at(s, x) - at(6, 0.4))).toBeLessThan(0.02);
});

test('20,000 losses recover the curve they came from, and both methods agree', () => {
  const losses = sample(20000, 6, 0.4).map((y) => y + 5);
  const t = { threshold: 5, years: 1000, attach: 50, limit: 50, losses };
  const t0 = performance.now();
  const r = analyseTail(t, null)!;
  const took = performance.now() - t0;
  const layer = losses.reduce((a, x) => a + Math.min(50, Math.max(0, x - 50)), 0) / 1000;
  expect(Math.abs(r.blend.cost / layer - 1)).toBeLessThan(0.06);
  expect(Math.abs(mcmcCost(t, null, 7, 6000).cost / r.blend.cost - 1)).toBeLessThan(0.02);
  expect(took).toBeLessThan(6000);
  console.log(`${Math.round(took)} ms`, r.blend.cost, layer);
});
