import cells from '../data/cells.json' with { type: 'json' };
import calib from '../data/calib.json' with { type: 'json' };
import { type Case, CURVES } from './model.ts';
import { damage } from './wind.ts';

/** Points sorted by latitude, ready for the wind model. */
export interface Points { n: number; lat: Float64Array; lon: Float64Array; tiv: Float64Array; ded: Float64Array; order: Int32Array; scale: number[] }
let coast: Points | null = null;
export function points(c: Pick<Case, 'kind' | 'locs' | 'damage'>): Points {
  if (c.kind === 'coast') {
    const n = cells.lat.length;
    coast ??= { n, lat: Float64Array.from(cells.lat, (x) => x / 100), lon: Float64Array.from(cells.lon, (x) => x / 100), tiv: Float64Array.from(cells.v), ded: new Float64Array(n), order: Int32Array.from({ length: n }, (_, i) => i), scale: [] };
    // each curve carries the scale that makes it fit published losses
    return { ...coast, scale: [calib.low.k, calib.k, calib.high.k].map((k) => k * c.damage) };
  }
  const o = Int32Array.from(c.locs.keys()).sort((a, b) => c.locs[a].lat - c.locs[b].lat);
  const get = (k: 'lat' | 'lon' | 'tiv' | 'ded') => Float64Array.from(o, (i) => c.locs[i][k]);
  return { n: o.length, lat: get('lat'), lon: get('lon'), tiv: get('tiv'), ded: get('ded'), order: o, scale: CURVES.map(() => c.damage) };
}

/** Loss in $m under one curve. */
export function loss(p: Points, wind: Float32Array, curve: number, each?: Float64Array): number {
  let sum = 0;
  const vh = CURVES[curve], k = p.scale[curve], free = p.lat.length > 5000;
  for (let i = 0; i < p.n; i++) {
    const w = wind[i];
    if (!w) { if (each) each[p.order[i]] = 0; continue; }
    const r = damage(w, vh) * k;
    const x = p.tiv[i] * (free ? r : Math.max(0, Math.min(1, r) - p.ded[i]));
    if (each) each[p.order[i]] = x;
    sum += x;
  }
  return sum;
}
