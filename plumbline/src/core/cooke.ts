/**
 * Cooke's classical model for structured expert judgement (R. M. Cooke, Experts in Uncertainty, 1991).
 * Quantiles are fixed at 5%, 50% and 95%, which gives four bins and three degrees of freedom.
 */
import { chi2sf3, invertCdf, lgamma } from './stats.ts';
import type { Answers, Question, RuleKind, Triple } from './model.ts';

export const PS = [0.05, 0.5, 0.95];
export const BINS = [0.05, 0.45, 0.45, 0.05];
export const OVERSHOOT = 0.1;

export interface Panel {
  experts: string[];
  questions: Question[];
  get: (expert: string, question: string) => Triple | undefined;
}

export const panelOf = (experts: string[], questions: Question[], answers: Answers): Panel => ({
  experts,
  questions,
  get: (e, q) => {
    const a = answers[e]?.[q];
    return a?.r2 ?? a?.r1;
  },
});

export const toT = (q: Question, x: number): number => (q.scale === 'log' ? Math.log(x) : x);
export const fromT = (q: Question, t: number): number => (q.scale === 'log' ? Math.exp(t) : t);

export const binOf = (t: Triple, truth: number): number => (truth <= t[0] ? 0 : truth <= t[1] ? 1 : truth <= t[2] ? 2 : 3);

/** Kullback-Leibler divergence of the observed bin shares from the shares a perfect forecaster would show. */
export function relativeInformation(counts: number[]): number {
  const n = counts.reduce((a, b) => a + b, 0);
  if (!n) return 0;
  return counts.reduce((acc, c, i) => (c ? acc + (c / n) * Math.log(c / n / BINS[i]) : acc), 0);
}

/** Calibration score: the p-value of "this forecaster is calibrated", by the usual chi-squared approximation. */
export function calibration(counts: number[]): number {
  const n = counts.reduce((a, b) => a + b, 0);
  return n ? chi2sf3(2 * n * relativeInformation(counts)) : NaN;
}

/** The same p-value by adding up every possible outcome of the multinomial. No approximation. */
export function calibrationExact(counts: number[]): number {
  const n = counts.reduce((a, b) => a + b, 0);
  if (!n) return NaN;
  const observed = relativeInformation(counts) - 1e-12;
  const logs = BINS.map(Math.log);
  const ln = Array.from({ length: n + 1 }, (_, i) => lgamma(i + 1));
  let p = 0;
  for (let a = 0; a <= n; a++)
    for (let b = 0; a + b <= n; b++)
      for (let c = 0; a + b + c <= n; c++) {
        const d = n - a - b - c;
        if (relativeInformation([a, b, c, d]) >= observed)
          p += Math.exp(ln[n] - ln[a] - ln[b] - ln[c] - ln[d] + a * logs[0] + b * logs[1] + c * logs[2] + d * logs[3]);
      }
  return Math.min(1, p);
}

/** Intrinsic range on the working scale: all 5% and 95% points and the truth, stretched by 10% each side. */
export function bounds(p: Panel, q: Question): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (const e of p.experts) {
    const t = p.get(e, q.id);
    if (!t) continue;
    lo = Math.min(lo, toT(q, t[0]));
    hi = Math.max(hi, toT(q, t[2]));
  }
  if (lo === Infinity) return null;
  if (q.kind === 'seed' && q.truth !== undefined) {
    lo = Math.min(lo, toT(q, q.truth));
    hi = Math.max(hi, toT(q, q.truth));
  }
  const pad = OVERSHOOT * (hi - lo);
  return [lo - pad, hi + pad];
}

export function information(q: Question, t: Triple, [L, U]: [number, number]): number {
  const e = [L, ...t.map((v) => toT(q, v)), U];
  return Math.log(U - L) + BINS.reduce((acc, p, i) => acc + p * Math.log(p / (e[i + 1] - e[i])), 0);
}

export interface Score {
  id: string;
  n: number;
  counts: number[];
  calibration: number;
  information: number;
  combined: number;
  /** Percentile at which each truth fell inside the stated range, for the plumb strip. */
  hits: { q: string; at: number; bin: number }[];
}

/** Where the truth fell, as a cumulative probability under the forecaster's own distribution. */
export function landing(q: Question, t: Triple, truth: number, range: [number, number]): number {
  const xs = [range[0], ...t.map((v) => toT(q, v)), range[1]];
  const x = toT(q, truth);
  const cs = [0, ...PS, 1];
  for (let i = 0; i < 4; i++) if (x <= xs[i + 1]) return cs[i] + ((x - xs[i]) / (xs[i + 1] - xs[i])) * (cs[i + 1] - cs[i]);
  return 1;
}

export function scoreTriples(p: Panel, seeds: Question[], id: string, get: (q: Question) => Triple | undefined): Score {
  const counts = [0, 0, 0, 0];
  const hits: Score['hits'] = [];
  let info = 0;
  for (const q of seeds) {
    const t = get(q);
    const b = bounds(p, q);
    if (!t || !b) continue;
    const bin = binOf(t, q.truth!);
    counts[bin]++;
    info += information(q, t, b);
    hits.push({ q: q.id, at: landing(q, t, q.truth!, b), bin });
  }
  const n = hits.length;
  // trimmed to 13 figures so that mirror-image counts tie exactly at the cut-off
  const cal = n ? Number(calibration(counts).toPrecision(13)) : NaN;
  const inf = n ? info / n : NaN;
  return { id, n, counts, calibration: cal, information: inf, combined: n ? cal * inf : 0, hits };
}

export interface Pooled {
  /** CDF breakpoints on the working scale. */
  xs: number[];
  cdf: number[];
  triple: Triple;
}

/** Linear pool of minimum-information densities: exact, because every expert CDF is piecewise linear. */
export function pool(p: Panel, q: Question, weights: Record<string, number>): Pooled | null {
  const b = bounds(p, q);
  if (!b) return null;
  const rows = p.experts
    .map((e) => ({ w: weights[e] ?? 0, t: p.get(e, q.id) }))
    .filter((r): r is { w: number; t: Triple } => !!r.t);
  let total = rows.reduce((s, r) => s + r.w, 0);
  if (total <= 0) {
    rows.forEach((r) => (r.w = 1));
    total = rows.length;
  }
  const xs = [...new Set([b[0], ...rows.flatMap((r) => r.t.map((v) => toT(q, v))), b[1]])].sort((m, n) => m - n);
  const cs = [0, ...PS, 1];
  const cdf = xs.map((x) => {
    let acc = 0;
    for (const r of rows) {
      const e = [b[0], ...r.t.map((v) => toT(q, v)), b[1]];
      let i = 0;
      while (i < 3 && x > e[i + 1]) i++;
      acc += (r.w / total) * (cs[i] + ((x - e[i]) / (e[i + 1] - e[i])) * (cs[i + 1] - cs[i]));
    }
    return acc;
  });
  return { xs, cdf, triple: PS.map((v) => fromT(q, invertCdf(v, xs, cdf))) as Triple };
}

export interface PoolResult {
  rule: RuleKind;
  /** Normalised weights, averaged over questions for the item rule. */
  weights: Record<string, number>;
  cutoff: number;
  scores: Score[];
  self: Score;
  pooled: Record<string, Pooled>;
}

function weightsFor(p: Panel, q: Question, rule: RuleKind, scores: Score[], cutoff: number, own: Record<string, number>) {
  const w: Record<string, number> = {};
  for (const s of scores) {
    if (rule === 'equal') w[s.id] = 1;
    else if (rule === 'own') w[s.id] = Math.max(0, own[s.id] ?? 0);
    else if (!s.n || !(s.calibration >= cutoff)) w[s.id] = 0;
    else if (rule === 'performance') w[s.id] = s.combined;
    else {
      const t = p.get(s.id, q.id);
      const b = bounds(p, q);
      w[s.id] = t && b ? s.calibration * information(q, t, b) : 0;
    }
  }
  return w;
}

export function runPool(p: Panel, seeds: Question[], rule: RuleKind, own: Record<string, number> = {}): PoolResult {
  const scores = p.experts.map((e) => scoreTriples(p, seeds, e, (q) => p.get(e, q.id)));
  const usable = scores.filter((s) => s.n > 0);
  const effective: RuleKind = (rule === 'performance' || rule === 'item') && !usable.length ? 'equal' : rule;
  const scored = effective === 'performance' || effective === 'item';
  const cutoffs = scored ? [...new Set(usable.map((s) => s.calibration))].sort((a, b) => a - b) : [0];

  let best: { cutoff: number; self: Score; worth: number } | null = null;
  for (const cutoff of cutoffs) {
    const self = scoreTriples(p, seeds, 'pool', (q) => pool(p, q, weightsFor(p, q, effective, scores, cutoff, own))?.triple);
    // Cooke's criterion is the weight the pool itself would earn as a panellist, so it must also clear the cut-off.
    const worth = scored && self.calibration < cutoff ? 0 : self.combined;
    if (!best || worth > best.worth) best = { cutoff, self, worth };
  }
  const { cutoff, self } = best!;
  const pooled: Record<string, Pooled> = {};
  const avg: Record<string, number> = Object.fromEntries(p.experts.map((e) => [e, 0]));
  let k = 0;
  for (const q of p.questions) {
    const w = weightsFor(p, q, effective, scores, cutoff, own);
    const r = pool(p, q, w);
    if (!r) continue;
    pooled[q.id] = r;
    const total = Object.values(w).reduce((a, b) => a + b, 0) || 1;
    for (const e of p.experts) avg[e] += w[e] / total;
    k++;
  }
  if (k) for (const e of p.experts) avg[e] /= k;
  return { rule: effective, weights: avg, cutoff, scores, self, pooled };
}

/** Pinball loss averaged over the three quantiles. Lower is better. */
export function pinball(q: Question, t: Triple, truth: number): number {
  const y = toT(q, truth);
  return PS.reduce((acc, p, i) => {
    const e = y - toT(q, t[i]);
    return acc + (e >= 0 ? p * e : (p - 1) * e);
  }, 0) / PS.length;
}

export interface HonestyTest { n: number; weighted: number; equal: number; ratio: number }

/** Leave one seed out, rebuild the weights without it, then forecast it. Scaled by each question's range. */
export function honestyTest(p: Panel, seeds: Question[], rule: RuleKind, own: Record<string, number>): HonestyTest | null {
  if (seeds.length < 4) return null;
  let weighted = 0;
  let equal = 0;
  let n = 0;
  for (const held of seeds) {
    const rest = seeds.filter((s) => s !== held);
    const target: Question = { ...held, kind: 'target', truth: undefined };
    const sub: Panel = { ...p, questions: [target] };
    const a = runPool(sub, rest, rule, own).pooled[held.id];
    const b = runPool(sub, rest, 'equal').pooled[held.id];
    const r = bounds(p, held);
    if (!a || !b || !r) continue;
    weighted += pinball(held, a.triple, held.truth!) / (r[1] - r[0]);
    equal += pinball(held, b.triple, held.truth!) / (r[1] - r[0]);
    n++;
  }
  return n ? { n, weighted: weighted / n, equal: equal / n, ratio: weighted / equal } : null;
}

/** How much wider ranges must be, on the working scale, for nine in ten to contain the truth. */
export function wideningFactor(items: { q: Question; t: Triple }[]): number | null {
  if (items.length < 5) return null;
  const ks = items
    .map(({ q, t }) => {
      const [l, m, u] = t.map((v) => toT(q, v));
      const x = toT(q, q.truth!);
      return x >= m ? (x - m) / (u - m) : (m - x) / (m - l);
    })
    .sort((a, b) => a - b);
  return ks[Math.ceil(0.9 * ks.length) - 1];
}
