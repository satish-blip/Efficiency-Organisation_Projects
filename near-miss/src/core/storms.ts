import raw from '../data/storms.json' with { type: 'json' };
import maskRaw from '../data/mask.json' with { type: 'json' };
import { NM, radiusAt, shape as prof, V0, vortex } from './wind.ts';

export interface RawStorm {
  id: string; n: string; y: number; t0: number; r: number[]; t: number[]; la: number[]; lo: number[]; v: number[]; l: number[]; x: number[];
  r34?: number[]; r50?: number[]; r64?: number[]; rm?: number[];
}
export const STORMS = raw.storms as RawStorm[];
export const SEA = raw.sea;
export const LAST_YEAR = 2025;

function unpack(b64: string, n: number): Uint8Array {
  const s = atob(b64), out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = (s.charCodeAt(i >> 3) >> (i & 7)) & 1;
  return out;
}
const { lon0, lat0, nx, ny } = maskRaw;
const LAND = unpack(maskRaw.land, nx * ny), US = unpack(maskRaw.us, nx * ny);
const at = (m: Uint8Array, lat: number, lon: number) => {
  // recorded positions sit on exact tenths of a degree, so look slightly off the cell edge
  const i = Math.floor((lon - lon0) * 10 + 0.031), j = Math.floor((lat - lat0) * 10 + 0.031);
  return i < 0 || j < 0 || i >= nx || j >= ny ? 0 : m[j * nx + i];
};
export const onLand = (lat: number, lon: number) => at(LAND, lat, lon) === 1;
export const onUS = (lat: number, lon: number) => at(US, lat, lon) === 1;

export const VB = 26.7, ALPHA = 0.095; // Kaplan and DeMaria (1995): kt, per hour
export const DT = 0.5; // hours
export const rad = Math.PI / 180;

/** A storm interpolated to half hours, with its position relative to land worked out once. */
export interface Track {
  s: RawStorm; n: number; ref: number; hits: boolean;
  lat: Float64Array; lon: Float64Array; v: Float64Array; land: Uint8Array; size: Float64Array;
  /** Unit vector to the right of the heading at the reference hour, in n mi east and north. */
  ex: number; ny: number;
}

/** Recorded radii as a multiple of the profile's own, using the innermost threshold with enough quadrants. NaN if none. */
export function sizeFactor(s: RawStorm, i: number): number {
  const v = s.v[i], lat = s.la[i] / 10;
  for (const [kt, r] of [[64, s.r64], [50, s.r50], [34, s.r34]] as const) {
    if (r && r[i] > 0 && v > kt * 1.08) return (r[i] * NM) / radiusAt(vortex(v, lat), kt / v);
  }
  return NaN;
}

const cache = new Map<string, Track>();
export function track(s: RawStorm): Track {
  const hit = cache.get(s.id);
  if (hit) return hit;
  const n = Math.floor(s.t[s.t.length - 1] / DT) + 1;
  const lat = new Float64Array(n), lon = new Float64Array(n), v = new Float64Array(n), land = new Uint8Array(n), size = new Float64Array(n);
  const sz = s.t.map((_, i) => sizeFactor(s, i));
  let last = sz.find((x) => x > 0) ?? 1;
  for (let i = 0; i < sz.length; i++) { if (sz[i] > 0) last = Math.min(3, Math.max(0.35, sz[i])); sz[i] = last; }
  for (let i = 0, k = 0; i < n; i++) {
    const t = i * DT;
    while (k < s.t.length - 2 && s.t[k + 1] < t) k++;
    const span = s.t[k + 1] - s.t[k], f = span > 0 ? Math.min(1, Math.max(0, (t - s.t[k]) / span)) : 1;
    const mix = (a: number[]) => a[k] + f * (a[k + 1] - a[k]);
    lat[i] = mix(s.la) / 10; lon[i] = mix(s.lo) / 10; v[i] = mix(s.v); size[i] = mix(sz);
    land[i] = onLand(lat[i], lon[i]) ? 1 : 0;
  }
  const ref = Math.min(n - 1, Math.round(s.r[0] / DT));
  const a = Math.max(0, ref - 12), b = Math.min(n - 1, ref + 12);
  const dx = (lon[b] - lon[a]) * Math.cos(lat[ref] * rad), dy = lat[b] - lat[a], d = Math.hypot(dx, dy) || 1;
  const out: Track = { s, n, ref, hits: s.r[1] === 1, lat, lon, v, land, size, ex: dy / d, ny: -dx / d };
  cache.set(s.id, out);
  return out;
}

/** One alternative: shift in n mi to the right of the heading, intensity in kt, log size. All are zero at the rewind and reach full strength at the reference hour. */
export interface Sib { shift: number; dv: number; ds: number }
export const ZERO: Sib = { shift: 0, dv: 0, ds: 0 };

const sea = (lat: number, a: number[]) => {
  const x = Math.min(SEA.lat.length - 1.001, Math.max(0, (lat - 17.5) / 5)), i = Math.floor(x);
  return a[i] + (x - i) * (a[i + 1] - a[i]);
};
export const seaCap = (lat: number) => sea(lat, SEA.cap);
export const seaRate = (lat: number) => sea(lat, SEA.rate);

export interface Path { n: number; lat: Float64Array; lon: Float64Array; v: Float64Array; size: Float64Array }
/** The sibling's own path. Its strength follows the coast it meets, not the coast the recorded storm met. */
export function sibling(k: Track, q: Sib, lead: number): Path {
  const { n, ref } = k;
  if (!q.shift && !q.dv && !q.ds) return k;
  const lat = new Float64Array(n), lon = new Float64Array(n), v = new Float64Array(n), size = new Float64Array(n);
  let vs = k.v[0], prev = 0;
  for (let i = 0; i < n; i++) {
    const ramp = Math.max(0, 1 + ((i - ref) * DT) / lead);
    const g = Math.min(1.5, ramp);
    lat[i] = k.lat[i] + (q.shift * g * k.ny) / 60;
    lon[i] = k.lon[i] + (q.shift * g * k.ex) / (60 * Math.cos(k.lat[i] * rad));
    size[i] = k.size[i] * Math.exp(q.ds * Math.min(1, ramp));
    const here = onLand(lat[i], lon[i]);
    if (ramp <= 0) vs = k.v[i]; // before the rewind there is only the recorded storm
    else if (i) {
      const vo = k.v[i - 1], dvo = k.v[i] - vo;
      const add = q.dv * (Math.min(1, ramp) - Math.min(1, prev));
      if (here && !k.land[i]) vs += Math.min(vs > VB ? -ALPHA * (vs - VB) * DT : 0, dvo * (vs / vo));
      else if (!here && k.land[i]) vs *= Math.exp(Math.min(0, seaRate(lat[i])) * DT);
      else vs += dvo * (vs / vo) + (here ? 0 : add);
      if (vs > k.v[i]) vs = Math.max(k.v[i], Math.min(vs, seaCap(lat[i])));
      vs = Math.max(Math.min(15, k.v[i]), vs);
    }
    v[i] = vs; prev = ramp;
  }
  return { n, lat, lon, v, size };
}

const RSTEP = 2; // km
interface Prof { rm: number; top: number; tab: Float32Array }
const profiles = new Map<number, Prof>();
/** Profile tables on a 1 kt by 1 degree grid, built when first needed. Shape changes far too slowly for the rounding to matter. */
function profile(v: number, lat: number): Prof {
  const kv = Math.round(v + 0.013), kl = Math.round(lat + 0.013), key = kv * 100 + kl;
  let p = profiles.get(key);
  if (!p) {
    const w = vortex(kv, kl), far = radiusAt(w, 0.12), n = Math.ceil(far / RSTEP) + 3, tab = new Float32Array(n);
    for (let i = 0; i < n; i++) tab[i] = prof(w, i * RSTEP);
    p = { rm: w.rm, top: Math.ceil(w.rm / RSTEP), tab };
    profiles.set(key, p);
  }
  return p;
}
/** Highest one-minute wind at each point, in kt. Points must be sorted by latitude. Winds of 50 kt or less are left at zero. */
export function footprint(p: Path, lat: ArrayLike<number>, lon: ArrayLike<number>, out: Float32Array, floor = V0): Float32Array {
  out.fill(0);
  const m = lat.length;
  if (!m) return out;
  let west = 999, east = -999;
  for (let i = 0; i < m; i++) { if (lon[i] < west) west = lon[i]; if (lon[i] > east) east = lon[i]; }
  const south = lat[0], north = lat[m - 1];
  for (let i = 0; i < p.n; i++) {
    const v = p.v[i];
    if (v <= floor) continue;
    const la = p.lat[i], lo = p.lon[i], c = 60 * Math.cos(la * rad);
    const reach0 = 260 * p.size[i];
    if (la + reach0 / 60 < south || la - reach0 / 60 > north || lo + reach0 / c < west || lo - reach0 / c > east) continue;
    const a = Math.max(0, i - 1), b = Math.min(p.n - 1, i + 1);
    const ux = ((p.lon[b] - p.lon[a]) * c) / ((b - a) * DT), uy = ((p.lat[b] - p.lat[a]) * 60) / ((b - a) * DT);
    const f = Math.min(40, Math.hypot(ux, uy)) || 1e-6, fx = ux / Math.hypot(ux, uy) || 0, fy = uy / Math.hypot(ux, uy) || 0;
    const sym = Math.max(v * 0.6, v - f / 2);
    const need = (floor - f / 2) / sym;
    if (need >= 1) continue;
    const { rm: rk, top, tab } = profile(v, la), z = p.size[i] / NM; // km to n mi, stretched
    let lo2 = top, hi2 = tab.length - 2;
    while (lo2 < hi2) { const m2 = (lo2 + hi2) >> 1; if (tab[m2] > need) lo2 = m2 + 1; else hi2 = m2; }
    const step = RSTEP * z, reach = lo2 * step, rm = rk * z, r2 = reach * reach, dLat = reach / 60;
    let j = lower(lat, la - dLat);
    for (; j < m && lat[j] <= la + dLat; j++) {
      const x = (lon[j] - lo) * c, y = (lat[j] - la) * 60, d2 = x * x + y * y;
      if (d2 >= r2) continue;
      const d = Math.sqrt(d2), q = d / step, h = q | 0;
      // forward motion adds most to the right of the heading, near the eyewall
      const w1 = sym * (tab[h] + (q - h) * (tab[h + 1] - tab[h])) + ((rm * (x * fy - y * fx)) / (rm * rm + d2)) * f;
      if (w1 > out[j]) out[j] = w1;
    }
  }
  for (let j = 0; j < m; j++) if (out[j] <= floor) out[j] = 0;
  return out;
}
function lower(a: ArrayLike<number>, x: number): number {
  let lo = 0, hi = a.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < x) lo = m + 1; else hi = m; }
  return lo;
}
