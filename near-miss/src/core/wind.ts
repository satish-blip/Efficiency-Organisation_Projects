/** Willoughby, Darling and Rahn (2006) dual-exponential vortex, eqs 1, 4, 7a and 10a-c. Speeds in kt, distances in n mi outside this file's internals. */
export const KT = 0.514444; // m/s per kt
export const NM = 1.852; // km per n mi
const X2 = 25, WIDTH = 25; // km
/** The published profile describes winds aloft. These two terms bring it to the surface: fitted to recorded 34, 50 and 64 kt radii in even seasons 2004-2024, checked on odd ones. */
export const OUTER = 1.55, STEEP = 0.25;

const bell = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x ** 5 * (126 + x * (-420 + x * (540 + x * (-315 + 70 * x)))));

export interface Vortex { rm: number; n: number; a: number; x1: number; r1: number }

export const rMax = (vKt: number, lat: number): number => 46.4 * Math.exp(-0.0155 * vKt * KT + 0.0169 * lat);

export function vortex(vKt: number, lat: number): Vortex {
  const v = vKt * KT;
  const rm = rMax(vKt, lat);
  const x0 = 317.1 - 2.026 * v + 1.915 * lat, x1 = OUTER * x0;
  const n = Math.max(0.3, 0.4067 + 0.0144 * v - 0.0038 * lat);
  const a = Math.min(0.9, Math.max(0, 0.0696 + 0.0049 * v - 0.0064 * lat + STEEP));
  const g = n * ((1 - a) * x1 + a * X2);
  const target = g / (g + rm);
  let lo = 0, hi = 1;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (bell(m) < target) lo = m; else hi = m; }
  return { rm, n, a, x1, r1: Math.max(0, rm - ((lo + hi) / 2) * WIDTH) };
}

/** Wind at r km as a share of the maximum. */
export function shape(p: Vortex, r: number): number {
  const inner = (r / p.rm) ** p.n;
  if (r <= p.r1) return inner;
  const d = r - p.rm;
  const outer = (1 - p.a) * Math.exp(-d / p.x1) + p.a * Math.exp(-d / X2);
  if (r >= p.r1 + WIDTH) return outer;
  const w = bell((r - p.r1) / WIDTH);
  return inner * (1 - w) + outer * w;
}

/** Radius in km, outside the eyewall, at which the profile falls to a given share of the maximum. */
export function radiusAt(p: Vortex, share: number): number {
  let lo = p.rm, hi = 2500;
  if (share >= shape(p, lo)) return lo;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (shape(p, m) > share) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

/** Emanuel (2011) damage ratio for a maximum one-minute wind. */
export const V0 = 25.7 / KT; // 50 kt
export function damage(vKt: number, vHalfKt: number): number {
  if (vKt <= V0) return 0;
  const x = ((vKt - V0) / (vHalfKt - V0)) ** 3;
  return x / (1 + x);
}
