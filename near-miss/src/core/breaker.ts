import { loss, type Points } from './book.ts';
import { type Lead, sigmaSize, sigmaTrack, sigmaWind } from './lead.ts';
import { MID } from './model.ts';
import { footprint, type Sib, sibling, STORMS, track, type Track } from './storms.ts';

export interface Breaker { storm: number; z: [number, number, number]; d: number; sib: Sib; gross: number }
export const LIMIT = 3.5;
type V3 = [number, number, number];
let shell: { z: V3; d: number }[] | null = null;
/** Grid points in standard units, nearest first. */
function byDistance() {
  if (shell) return shell;
  shell = [];
  const s = 0.35;
  for (let a = -10; a <= 10; a++) for (let b = -10; b <= 10; b++) for (let c = -10; c <= 10; c++) { const d = s * Math.hypot(a, b, c); if (d <= LIMIT + 1e-9) shell.push({ z: [a * s, b * s, c * s], d }); }
  return shell.sort((x, y) => x.d - y.d);
}
export const toSib = (z: V3, lead: Lead, year: number): Sib => ({ shift: z[0] * sigmaTrack(lead), dv: z[1] * sigmaWind(lead), ds: z[2] * sigmaSize(lead, year) });

export function grossAt(p: Points, k: Track, q: Sib, lead: Lead, wind: Float32Array, curve = MID): number {
  footprint(sibling(k, q, lead), p.lat, p.lon, wind);
  return loss(p, wind, curve);
}

/** The nearest sibling whose gross loss passes the target: search outward, then walk back towards the recorded storm. */
export function breaker(p: Points, storm: number, target: number, lead: Lead): Breaker | null {
  const k = track(STORMS[storm]), wind = new Float32Array(p.n), y = k.s.y;
  const g = (z: V3) => grossAt(p, k, toSib(z, lead, y), lead, wind);
  let z: V3 | null = null;
  for (const c of byDistance()) if (g(c.z) > target) { z = c.z; break; }
  if (!z) return null;
  const len = (a: V3) => Math.hypot(...a);
  let d = len(z);
  // other grid points just beyond the first may sit in front of a nearer part of the boundary
  const seeds: V3[] = [z];
  for (const c of byDistance()) { if (c.d <= d + 1e-9 || c.d > d + 0.36) continue; if (seeds.length >= 7) break; if (seeds.every((s) => Math.hypot(s[0] - c.z[0], s[1] - c.z[1], s[2] - c.z[2]) > 0.8) && g(c.z) > target) seeds.push(c.z); }
  for (const seed of seeds) {
    let q = seed, dq = len(q);
    for (let h = 0.25; h > 0.004; h *= 0.6) for (let moved = true, n = 0; moved && n < 12; n++) {
      moved = false;
      const u = len(q) || 1, tries: V3[] = [[q[0] * (1 - h / u), q[1] * (1 - h / u), q[2] * (1 - h / u)]];
      for (let i = 0; i < 3; i++) for (const s of [-1, 1]) {
        const t: V3 = [...q]; t[i] += s * h; tries.push(t);
        const f = (dq - 0.3 * h) / (len(t) || 1); tries.push([t[0] * f, t[1] * f, t[2] * f]);
      }
      for (const t of tries) { const l = len(t); if (l < dq - 1e-4 && g(t) > target) { q = t; dq = l; moved = true; break; } }
    }
    if (dq < d) { d = dq; z = q; }
  }
  const sib = toSib(z, lead, y);
  return { storm, z, d, sib, gross: g(z) };
}
