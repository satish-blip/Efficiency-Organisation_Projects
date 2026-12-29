/**
 * Bayesian tail model above a threshold u.
 *   Frequency: Poisson(lambda) a year.  Severity: generalised Pareto, tail index xi in [0, 1.5].
 * The panel speaks in losses, not parameters: the 1-in-10 and the 1-in-100 loss above u.
 * Because (100^xi - 1) / (10^xi - 1) = 10^xi + 1, those two losses fix the curve exactly.
 */
import { gaussian, mulberry32, weightedQuantiles, Z95 } from './stats.ts';
import type { TailInput, Triple } from './model.ts';

export const XI_MAX = 1.5;
const LN10 = Math.LN10;

export interface LogNormal { mu: number; sd: number; misfit: number; clamped: boolean }

/** Least-squares lognormal through three quantiles, after subtracting an offset (the threshold). */
export function fitLogNormal(t: Triple, offset = 0): LogNormal {
  const floor = offset > 0 ? offset * 0.005 : 1e-9;
  const xs = t.map((v) => Math.log(Math.max(v - offset, floor)));
  const mu = (xs[0] + xs[1] + xs[2]) / 3;
  const sd = Math.max((xs[2] - xs[0]) / (2 * Z95), 1e-3);
  return { mu, sd, misfit: Math.abs(xs[1] - mu) / sd, clamped: t[0] - offset < floor };
}

export const gpdFromQuantiles = (d1: number, d2: number): { sigma: number; xi: number } => {
  const xi = Math.log10(d2 / d1 - 1);
  return { xi, sigma: Math.abs(xi) < 1e-9 ? d1 / LN10 : (xi * d1) / (10 ** xi - 1) };
};
export const sigmaFrom = (a: number, xi: number): number =>
  xi < 1e-9 ? Math.exp(a) / LN10 : (xi * Math.exp(a)) / (10 ** xi - 1);

export const gpdSf = (y: number, sigma: number, xi: number): number =>
  y <= 0 ? 1 : xi < 1e-9 ? Math.exp(-y / sigma) : (1 + (xi * y) / sigma) ** (-1 / xi);

/** Expected loss to a layer per loss above u, closed form. ya and yb are the layer ends measured from u. */
export function layerSeverity(ya: number, yb: number, sigma: number, xi: number): number {
  if (xi < 1e-9) return sigma * (Math.exp(-ya / sigma) - Math.exp(-yb / sigma));
  const ga = 1 + (xi * ya) / sigma;
  const gb = 1 + (xi * yb) / sigma;
  if (Math.abs(xi - 1) < 1e-7) return sigma * Math.log(gb / ga);
  const e = 1 - 1 / xi;
  return (sigma / (1 - xi)) * (ga ** e - gb ** e);
}

/**
 * Large files are thinned before fitting: the 200 largest losses stay exact, the rest are grouped
 * into narrow bins at their mean, with counts. Tested against the ungrouped fit.
 */
export const GROUP_ABOVE = 600;
export function group(ys: number[]): { y: number[]; w: number[]; n: number } {
  if (ys.length <= GROUP_ABOVE) return { y: ys, w: ys.map(() => 1), n: ys.length };
  const s = [...ys].sort((a, b) => b - a);
  const y = s.slice(0, 200), w = y.map(() => 1);
  const rest = s.slice(200), hi = Math.log1p(rest[0]), lo = Math.log1p(rest[rest.length - 1]);
  const sum = new Float64Array(250), count = new Float64Array(250);
  for (const v of rest) { const k = Math.min(249, Math.floor((250 * (Math.log1p(v) - lo)) / (hi - lo || 1))); sum[k] += v; count[k]++; }
  count.forEach((c, k) => { if (c) { y.push(sum[k] / c); w.push(c); } });
  return { y, w, n: ys.length };
}

export function logLik(ys: number[], sigma: number, xi: number, w?: number[], n = ys.length): number {
  let s = 0;
  if (xi < 1e-9) for (let i = 0; i < ys.length; i++) s -= ((w ? w[i] : 1) * ys[i]) / sigma;
  else {
    const c = 1 + 1 / xi;
    const r = xi / sigma;
    for (let i = 0; i < ys.length; i++) s -= (w ? w[i] : 1) * c * Math.log(1 + r * ys[i]);
  }
  return s - n * Math.log(sigma);
}

export interface PanelPrior { q90: LogNormal; q99: LogNormal; freq: LogNormal | null }

/** Log prior density in the grid coordinates a = ln(d1) and xi, Jacobian included. */
export function logPrior(p: PanelPrior, a: number, xi: number): number {
  const b = a + Math.log(10 ** xi + 1);
  const z1 = (a - p.q90.mu) / p.q90.sd;
  const z2 = (b - p.q99.mu) / p.q99.sd;
  // lognormal densities carry 1/d1 and 1/d2; the Jacobian is d1^2 10^xi ln 10
  return -0.5 * (z1 * z1 + z2 * z2) - a - b + 2 * a + xi * LN10;
}

export interface GridSpec { a0: number; a1: number; x0: number; x1: number; n: number }
export interface Severity { a: Float64Array; xi: Float64Array; sigma: Float64Array; w: Float64Array; spec: GridSpec }

/** Posterior weights on an n x n midpoint grid. */
export function gridPosterior(spec: GridSpec, ys: number[], prior: PanelPrior | null): Severity {
  const { a0, a1, x0, x1, n } = spec;
  const N = n * n;
  const a = new Float64Array(N);
  const xi = new Float64Array(N);
  const sigma = new Float64Array(N);
  const w = new Float64Array(N);
  const g = group(ys);
  let top = -Infinity;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const k = i * n + j;
      a[k] = a0 + ((i + 0.5) / n) * (a1 - a0);
      xi[k] = x0 + ((j + 0.5) / n) * (x1 - x0);
      sigma[k] = sigmaFrom(a[k], xi[k]);
      w[k] = (ys.length ? logLik(g.y, sigma[k], xi[k], g.w, g.n) : 0) + (prior ? logPrior(prior, a[k], xi[k]) : 0);
      if (w[k] > top) top = w[k];
    }
  let total = 0;
  for (let k = 0; k < N; k++) total += w[k] = Math.exp(w[k] - top);
  for (let k = 0; k < N; k++) w[k] /= total;
  return { a, xi, sigma, w, spec };
}

/** Coarse pass over a wide box, then a fine pass over the region that carries the weight. */
export function severityPosterior(ys: number[], prior: PanelPrior | null, n = 110): Severity {
  const centres: number[] = [];
  if (ys.length) {
    const m = ys.reduce((s, y) => s + y, 0) / ys.length;
    centres.push(Math.log(m) - 5, Math.log(m) + 5);
  }
  if (prior) centres.push(prior.q90.mu - 6 * prior.q90.sd, prior.q90.mu + 6 * prior.q90.sd);
  let spec: GridSpec = { a0: Math.min(...centres), a1: Math.max(...centres), x0: 0, x1: XI_MAX, n: 60 };
  for (let pass = 0; pass < 3; pass++) {
    const g = gridPosterior(spec, ys, prior);
    const top = g.w.reduce((m, v) => Math.max(m, v), 0);
    let a0 = Infinity, a1 = -Infinity, x0 = Infinity, x1 = -Infinity;
    for (let k = 0; k < g.w.length; k++)
      if (g.w[k] > top * 1e-7) {
        a0 = Math.min(a0, g.a[k]); a1 = Math.max(a1, g.a[k]);
        x0 = Math.min(x0, g.xi[k]); x1 = Math.max(x1, g.xi[k]);
      }
    const da = (spec.a1 - spec.a0) / spec.n;
    const dx = (spec.x1 - spec.x0) / spec.n;
    spec = { a0: a0 - da, a1: a1 + da, x0: Math.max(0, x0 - dx), x1: Math.min(XI_MAX, x1 + dx), n: pass === 2 ? n : 60 };
  }
  return gridPosterior(spec, ys, prior);
}

export interface Frequency { l: Float64Array; w: Float64Array; mean: number; meanLog: number; varLog: number }

/** Poisson likelihood with the panel's lognormal, or with the Jeffreys prior when the panel gave no view. */
export function frequencyPosterior(n: number, years: number, prior: LogNormal | null, useData: boolean, m = 800): Frequency {
  const useN = useData ? n : 0;
  const useT = useData ? years : 0;
  let lo: number, hi: number;
  if (prior) {
    lo = prior.mu - 6 * prior.sd; hi = prior.mu + 6 * prior.sd;
    if (useData) { lo = Math.min(lo, Math.log((n + 0.5) / years) - 6); hi = Math.max(hi, Math.log((n + 5) / years) + 2); }
  } else { lo = Math.log((n + 0.5) / years) - 14; hi = Math.log((n + 5) / years) + 2.5; }
  const logw = (x: number) => {
    const l = Math.exp(x);
    const p = prior ? -0.5 * ((x - prior.mu) / prior.sd) ** 2 : 0.5 * x;
    return p + useN * x - l * useT;
  };
  for (let pass = 0; pass < 2; pass++) {
    let top = -Infinity;
    const pts = Array.from({ length: 400 }, (_, i) => lo + ((i + 0.5) / 400) * (hi - lo));
    const v = pts.map(logw);
    v.forEach((x) => (top = Math.max(top, x)));
    const keep = pts.filter((_, i) => v[i] > top - 18);
    const h = (hi - lo) / 400;
    lo = keep[0] - h; hi = keep[keep.length - 1] + h;
  }
  const l = new Float64Array(m);
  const w = new Float64Array(m);
  let top = -Infinity;
  for (let i = 0; i < m; i++) { const x = lo + ((i + 0.5) / m) * (hi - lo); l[i] = Math.exp(x); w[i] = logw(x); top = Math.max(top, w[i]); }
  let total = 0;
  for (let i = 0; i < m; i++) total += w[i] = Math.exp(w[i] - top);
  let mean = 0, ml = 0, m2 = 0;
  for (let i = 0; i < m; i++) { w[i] /= total; const x = Math.log(l[i]); mean += w[i] * l[i]; ml += w[i] * x; m2 += w[i] * x * x; }
  return { l, w, mean, meanLog: ml, varLog: Math.max(0, m2 - ml * ml) };
}

export interface LayerResult {
  /** Expected annual loss to the layer. */
  cost: number;
  lo: number;
  hi: number;
  varLog: number;
  meanLog: number;
  /** Chance of at least one loss into the layer in a year. */
  attachChance: number;
}
export interface Belief { sev: Severity; freq: Frequency }

export function priceLayer(b: Belief, u: number, attach: number, limit: number, withRange = true): LayerResult {
  const { sigma, xi, w } = b.sev;
  const N = w.length;
  const ya = attach - u;
  const yb = ya + limit;
  const sev = new Float64Array(N);
  let m = 0, ml = 0, m2 = 0;
  const bins = 60;
  const sf = new Float64Array(N);
  for (let k = 0; k < N; k++) {
    if (w[k] < 1e-12) continue;
    const s = Math.max(layerSeverity(ya, yb, sigma[k], xi[k]), 1e-300);
    sev[k] = s;
    const x = Math.log(s);
    m += w[k] * s; ml += w[k] * x; m2 += w[k] * x * x;
    if (withRange) sf[k] = gpdSf(ya, sigma[k], xi[k]);
  }
  const { l, w: wf, mean, meanLog, varLog } = b.freq;
  let lo = NaN, hi = NaN, attachChance = NaN;
  if (withRange) {
    // product of two independent posteriors, each compressed to equal-probability points
    const ps = Array.from({ length: bins * 3 }, (_, i) => (i + 0.5) / (bins * 3));
    const qs = weightedQuantiles(sev, w, ps);
    const ql = weightedQuantiles(l, wf, ps);
    const prod = new Float64Array(ps.length ** 2);
    let k = 0;
    for (const s of qs) for (const f of ql) prod[k++] = s * f;
    prod.sort();
    lo = prod[Math.floor(0.05 * prod.length)];
    hi = prod[Math.floor(0.95 * prod.length)];
    attachChance = 0;
    const qf = weightedQuantiles(sf, w, ps);
    for (const s of qf) for (const f of ql) attachChance += 1 - Math.exp(-s * f);
    attachChance /= ps.length ** 2;
  }
  return { cost: m * mean, lo, hi, meanLog: ml + meanLog, varLog: Math.max(0, m2 - ml * ml) + varLog, attachChance };
}

export interface CurvePoint { x: number; share: number | null; data: number | null; panel: number | null; blend: number }
export interface TailResult {
  n: number;
  excesses: number[];
  data: LayerResult | null;
  panel: LayerResult | null;
  blend: LayerResult;
  /** Share of precision that comes from the experience at the layer's attachment, 0 to 1. */
  dataShare: number;
  /** Judgement widened the answer instead of narrowing it. */
  widened: boolean;
  /** Distance between the two views in combined standard deviations, on the log scale. */
  conflict: number | null;
  curve: CurvePoint[];
  exceed: { x: number; data: number | null; panel: number | null; blend: number }[];
  params: { sigma: number; xi: number; lambda: number };
  priorCut: number;
  misfit: number;
  clamped: boolean;
}

export const MIN_DATA = 3;

export function believe(excesses: number[], years: number, prior: PanelPrior | null, useData: boolean, n = 110): Belief {
  return {
    sev: severityPosterior(useData ? excesses : [], prior, n),
    freq: frequencyPosterior(excesses.length, years, prior?.freq ?? null, useData || !prior?.freq),
  };
}

/** Share of the panel's own prior that implies a tail lighter than exponential, and is therefore cut off. */
export function priorMassCut(p: PanelPrior, seed = 7, n = 20000): number {
  const rng = mulberry32(seed);
  let cut = 0;
  for (let i = 0; i < n; i++) {
    const d1 = p.q90.mu + p.q90.sd * gaussian(rng);
    const d2 = p.q99.mu + p.q99.sd * gaussian(rng);
    if (d2 - d1 < Math.LN2 || Math.exp(d2 - d1) - 1 > 10 ** XI_MAX) cut++;
  }
  return cut / n;
}

export const shareFromData = (blend: LayerResult, data: LayerResult | null): number =>
  data ? Math.min(1, Math.max(0, blend.varLog / data.varLog)) : 0;

export function analyseTail(t: TailInput, prior: PanelPrior | null, detail = true, n = 110): TailResult | null {
  const excesses = t.losses.filter((x) => x > t.threshold).map((x) => x - t.threshold);
  const hasData = excesses.length >= MIN_DATA;
  if (!hasData && !prior) return null;
  const dataB = hasData ? believe(excesses, t.years, null, true, n) : null;
  const panelB = prior ? believe(excesses, t.years, prior, false, n) : null;
  const blendB = prior ? believe(excesses, t.years, prior, true, n) : dataB!;
  const price = (b: Belief | null, a: number, range: boolean) => (b ? priceLayer(b, t.threshold, a, t.limit, range) : null);
  const data = price(dataB, t.attach, true);
  const panel = price(panelB, t.attach, true);
  const blend = price(blendB, t.attach, true)!;

  const curve: CurvePoint[] = [];
  const exceed: TailResult['exceed'] = [];
  if (detail) {
    const top = Math.max(t.attach * 4, t.threshold * 20, t.attach + 2 * t.limit);
    const pts = 40;
    for (let i = 0; i < pts; i++) {
      const x = t.threshold * (top / t.threshold) ** (i / (pts - 1));
      const d = price(dataB, x, false);
      const p = price(panelB, x, false);
      const b = price(blendB, x, false)!;
      curve.push({ x, share: prior ? shareFromData(b, d) : 1, data: d?.cost ?? null, panel: p?.cost ?? null, blend: b.cost });
      const sf = (q: Belief | null) => {
        if (!q) return null;
        let s = 0;
        for (let k = 0; k < q.sev.w.length; k++) if (q.sev.w[k] > 1e-12) s += q.sev.w[k] * gpdSf(x - t.threshold, q.sev.sigma[k], q.sev.xi[k]);
        return s * q.freq.mean;
      };
      exceed.push({ x, data: sf(dataB), panel: sf(panelB), blend: sf(blendB)! });
    }
  }
  let ms = 0, mx = 0;
  for (let k = 0; k < blendB.sev.w.length; k++) { ms += blendB.sev.w[k] * blendB.sev.sigma[k]; mx += blendB.sev.w[k] * blendB.sev.xi[k]; }
  return {
    n: excesses.length, excesses, data, panel, blend,
    dataShare: prior ? shareFromData(blend, data) : 1,
    widened: !!(data && prior && blend.varLog > data.varLog),
    conflict: data && panel ? Math.abs(data.meanLog - panel.meanLog) / Math.sqrt(data.varLog + panel.varLog) : null,
    curve, exceed,
    params: { sigma: ms, xi: mx, lambda: blendB.freq.mean },
    priorCut: prior ? priorMassCut(prior) : 0,
    misfit: prior ? Math.max(prior.q90.misfit, prior.q99.misfit, prior.freq?.misfit ?? 0) : 0,
    clamped: !!prior && (prior.q90.clamped || prior.q99.clamped),
  };
}

export interface McResult { cost: number; se: number; draws: number }

/**
 * Independent route to the blended cost: random-walk Metropolis on (ln sigma, xi, ln lambda).
 * It shares no integration code with the grid. The change of variables is done by finite differences.
 */
export function mcmcCost(t: TailInput, prior: PanelPrior | null, seed = 20261, draws = 24000): McResult {
  const ys = t.losses.filter((x) => x > t.threshold).map((x) => x - t.threshold);
  const g = group(ys);
  const quant = (ls: number, xi: number, p: number) => {
    const s = Math.exp(ls);
    return xi < 1e-9 ? -s * Math.log(p) : (s * (p ** -xi - 1)) / xi;
  };
  const lnpdf = (x: number, f: LogNormal) => -Math.log(x * f.sd) - 0.5 * ((Math.log(x) - f.mu) / f.sd) ** 2;
  const target = (ls: number, xi: number, ll: number) => {
    if (xi <= 0 || xi >= XI_MAX) return -Infinity;
    const s = Math.exp(ls);
    let v = 0;
    for (let i = 0; i < g.y.length; i++) v += g.w[i] * (-ls - (1 / xi + 1) * Math.log1p((xi * g.y[i]) / s));
    if (prior) {
      const h = 1e-5;
      const d1 = quant(ls, xi, 0.1);
      const d2 = quant(ls, xi, 0.01);
      const a = (quant(ls + h, xi, 0.1) - d1) / h, b = (quant(ls, xi + h, 0.1) - d1) / h;
      const c = (quant(ls + h, xi, 0.01) - d2) / h, d = (quant(ls, xi + h, 0.01) - d2) / h;
      v += lnpdf(d1, prior.q90) + lnpdf(d2, prior.q99) + Math.log(Math.abs(a * d - b * c));
    }
    const lam = Math.exp(ll);
    v += ys.length * ll - lam * t.years;
    v += prior?.freq ? -0.5 * ((ll - prior.freq.mu) / prior.freq.sd) ** 2 : 0.5 * ll;
    return v;
  };
  const means: number[] = [];
  const chains = 8;
  for (let c = 0; c < chains; c++) {
    const rng = mulberry32(seed + 101 * c);
    let x = [ys.length ? Math.log(ys.reduce((q, y) => q + y, 0) / ys.length) - 0.5 : prior!.q90.mu - 1, 0.3 + 0.08 * c, Math.log((ys.length + 0.5) / t.years)];
    let v = target(x[0], x[1], x[2]);
    let step = [0.3, 0.2, 0.3];
    let acc = 0, tot = 0;
    const burn = 3000;
    for (let i = 0; i < burn + draws; i++) {
      const y = x.map((q, d) => q + step[d] * gaussian(rng));
      const vy = target(y[0], y[1], y[2]);
      if (Math.log(rng() || 1e-300) < vy - v) { x = y; v = vy; acc++; }
      if (i < burn && i % 200 === 199) { const r = acc / 200; step = step.map((s) => s * (r > 0.3 ? 1.2 : r < 0.2 ? 0.8 : 1)); acc = 0; }
      if (i >= burn) tot += Math.exp(x[2]) * layerSeverity(t.attach - t.threshold, t.attach - t.threshold + t.limit, Math.exp(x[0]), x[1]);
    }
    means.push(tot / draws);
  }
  const m = means.reduce((a, b) => a + b, 0) / chains;
  const sd = Math.sqrt(means.reduce((a, b) => a + (b - m) ** 2, 0) / (chains - 1));
  return { cost: m, se: sd / Math.sqrt(chains), draws: draws * chains };
}
