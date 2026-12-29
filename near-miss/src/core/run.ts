import { loss, type Points } from './book.ts';
import type { Lead } from './lead.ts';
import { CURVES } from './model.ts';
import { nodes } from './nodes.ts';
import { footprint, sibling, STORMS, track, ZERO } from './storms.ts';

/** Every storm's siblings, priced gross. `gross[curve][storm x nodes]`, in $m. */
export interface Matrix { lead: Lead; from: number; storms: number[]; m: number; w: Float64Array; gross: Float32Array[]; actual: Float32Array[] }
export const inPeriod = (from: number): number[] => STORMS.map((s, i) => (s.y >= from ? i : -1)).filter((i) => i >= 0);
export const weights = (lead: Lead): Float64Array => Float64Array.from(nodes(lead, 2010), (n) => n.w);

export function runStorms(p: Points, idx: number[], lead: Lead, curves = CURVES.map((_, i) => i)): { gross: Float32Array[]; actual: Float32Array[] } {
  const m = weights(lead).length;
  const gross = curves.map(() => new Float32Array(idx.length * m)), actual = curves.map(() => new Float32Array(idx.length));
  const wind = new Float32Array(p.n);
  idx.forEach((id, a) => {
    const k = track(STORMS[id]);
    footprint(k, p.lat, p.lon, wind);
    curves.forEach((c, j) => { actual[j][a] = loss(p, wind, c); });
    nodes(lead, k.s.y).forEach((q, b) => {
      footprint(sibling(k, q, lead), p.lat, p.lon, wind);
      let any = false;
      for (let i = 0; i < p.n; i++) if (wind[i]) { any = true; break; }
      if (any) curves.forEach((c, j) => { gross[j][a * m + b] = loss(p, wind, c); });
    });
  });
  return { gross, actual };
}

export function assemble(from: number, lead: Lead, parts: { idx: number[]; out: ReturnType<typeof runStorms> }[]): Matrix {
  const storms = inPeriod(from), at = new Map(storms.map((s, i) => [s, i])), w = weights(lead), m = w.length;
  const curves = parts[0]?.out.gross.length ?? 1;
  const gross = Array.from({ length: curves }, () => new Float32Array(storms.length * m)), actual = Array.from({ length: curves }, () => new Float32Array(storms.length));
  for (const { idx, out } of parts) idx.forEach((s, a) => {
    const i = at.get(s);
    if (i === undefined) return;
    for (let c = 0; c < curves; c++) { gross[c].set(out.gross[c].subarray(a * m, (a + 1) * m), i * m); actual[c][i] = out.actual[c][a]; }
  });
  return { lead, from, storms, m, w, gross, actual };
}
export { ZERO };
