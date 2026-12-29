/** Small, dependency-free numerical toolkit. Every routine here has an independent cross-check in tests/. */

export const Z95 = 1.6448536269514722;

/** Deterministic random numbers, so a reported Monte Carlo figure can be reproduced exactly. */
export function mulberry32(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gaussian(rng: () => number): number {
  let u = 0;
  while (u === 0) u = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

/** Lanczos log-gamma. */
export function lgamma(x: number): number {
  const g = [
    676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
  const y = x - 1;
  let a = 0.99999999999980993;
  g.forEach((c, i) => (a += c / (y + i + 1)));
  const t = y + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (y + 0.5) * Math.log(t) - t + Math.log(a);
}

/** Regularised upper incomplete gamma Q(a, x): series below a+1, continued fraction above. */
export function gammaQ(a: number, x: number): number {
  if (x <= 0) return 1;
  const front = Math.exp(a * Math.log(x) - x - lgamma(a));
  if (x < a + 1) {
    let term = 1 / a;
    let sum = term;
    for (let n = 1; n < 500; n++) {
      term *= x / (a + n);
      sum += term;
      if (term < sum * 1e-16) break;
    }
    return 1 - front * sum;
  }
  let b = x + 1 - a;
  let c = 1e300;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - a);
    b += 2;
    d = 1 / (an * d + b || 1e-300);
    c = b + an / c || 1e-300;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-15) break;
  }
  return front * h;
}

/** Upper tail of chi-squared with 3 degrees of freedom: erfc(sqrt(x/2)) + sqrt(2x/pi) e^(-x/2). */
export function chi2sf3(x: number): number {
  if (x <= 0) return 1;
  return gammaQ(0.5, x / 2) + Math.sqrt((2 * x) / Math.PI) * Math.exp(-x / 2);
}

export function normCdf(z: number): number {
  const q = 0.5 * gammaQ(0.5, (z * z) / 2);
  return z > 0 ? 1 - q : q;
}

export const sum = (xs: ArrayLike<number>): number => {
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += xs[i];
  return s;
};
export const mean = (xs: ArrayLike<number>): number => (xs.length ? sum(xs) / xs.length : NaN);

export function simpson(f: (x: number) => number, a: number, b: number, n = 2000): number {
  const m = n + (n % 2);
  const h = (b - a) / m;
  let s = f(a) + f(b);
  for (let i = 1; i < m; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
  return (s * h) / 3;
}

/** Linear interpolation of the inverse of a nondecreasing CDF given at breakpoints. */
export function invertCdf(p: number, xs: number[], cdf: number[]): number {
  if (p <= cdf[0]) return xs[0];
  const last = xs.length - 1;
  if (p >= cdf[last]) return xs[last];
  let lo = 0;
  let hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cdf[mid] <= p) lo = mid;
    else hi = mid;
  }
  const rise = cdf[hi] - cdf[lo];
  return rise <= 0 ? xs[lo] : xs[lo] + ((p - cdf[lo]) / rise) * (xs[hi] - xs[lo]);
}

/** Weighted quantiles of values with matching weights. */
export function weightedQuantiles(values: Float64Array, weights: Float64Array, ps: number[]): number[] {
  const idx = Array.from(values.keys()).filter((i) => weights[i] > 0);
  idx.sort((a, b) => values[a] - values[b]);
  const total = idx.reduce((s, i) => s + weights[i], 0);
  const out: number[] = [];
  let k = 0;
  let acc = 0;
  for (const p of ps) {
    while (k < idx.length - 1 && acc + weights[idx[k]] < p * total) acc += weights[idx[k++]];
    out.push(values[idx[k]]);
  }
  return out;
}

/** Wilson 90% interval for a proportion. */
export function wilson(k: number, n: number, z = Z95): [number, number] {
  if (!n) return [0, 1];
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = p + (z * z) / (2 * n);
  const h = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [Math.max(0, (c - h) / d), Math.min(1, (c + h) / d)];
}
