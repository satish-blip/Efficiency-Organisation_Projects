import { type Lead, sigmaSize, sigmaTrack, sigmaWind } from './lead.ts';
import type { Sib } from './storms.ts';

export interface Node extends Sib { w: number }
const GH5 = [[-2.8569700138728, 0.0112574113277], [-1.3556261799743, 0.2220759220056], [0, 0.5333333333333], [1.3556261799743, 0.2220759220056], [2.8569700138728, 0.0112574113277]];
const GH3 = [[-1.7320508075689, 1 / 6], [0, 2 / 3], [1.7320508075689, 1 / 6]];

/** Weighted siblings: evenly spaced in shift, Gauss-Hermite in intensity and log size. */
export function nodes(lead: Lead, year: number, step = 10, dims: 1 | 3 = 3): Node[] {
  const st = sigmaTrack(lead), m = Math.ceil(Math.max(3 * st / step, 15)), h = (3 * st) / m;
  const out: Node[] = [];
  let sum = 0;
  for (let i = -m; i <= m; i++) {
    const a = Math.exp(-0.5 * ((i * h) / st) ** 2);
    for (const [zv, wv] of dims === 3 ? GH5 : [[0, 1]]) for (const [zs, ws] of dims === 3 ? GH3 : [[0, 1]]) {
      const w = a * wv * ws; sum += w;
      out.push({ shift: i * h, dv: zv * sigmaWind(lead), ds: zs * sigmaSize(lead, year), w });
    }
  }
  for (const n of out) n.w /= sum;
  return out;
}
