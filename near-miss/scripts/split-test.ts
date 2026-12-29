/** The panel's pre-agreed test. See docs/SPLIT_TEST.md. Writes src/data/split.json. */
import { writeFileSync } from 'node:fs';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { footprint, sibling, STORMS, track } from '../src/core/storms.ts';
import { nodes } from '../src/core/nodes.ts';
import { LEADS } from '../src/core/lead.ts';
const COAST = [[25.96,-97.15],[27.0,-97.38],[27.85,-97.03],[28.6,-95.95],[29.3,-94.75],[29.7,-93.85],[29.6,-92.6],[29.4,-91.3],[29.1,-90.2],[29.3,-89.3],[30.3,-88.7],[30.25,-87.6],[30.3,-86.2],[29.7,-85.2],[30.0,-84.1],[29.2,-83.1],[28.2,-82.8],[27.3,-82.6],[26.4,-82.0],[25.3,-81.1],[25.2,-80.4],[26.1,-80.1],[27.2,-80.2],[28.5,-80.55],[29.6,-81.2],[30.7,-81.45],[31.8,-81.1],[32.7,-79.9],[33.6,-79.0],[33.9,-78.0],[34.6,-76.6],[35.2,-75.55],[36.6,-75.9],[37.9,-75.4],[39.0,-74.8],[40.4,-74.0],[40.8,-72.7],[41.3,-71.4],[41.7,-70.0],[42.7,-70.7],[43.7,-70.1],[44.4,-68.2],[44.8,-67.0]];
const pts: number[][] = []; let carry = 0;
for (let i = 1; i < COAST.length; i++) { const [a, b] = COAST[i - 1], [c, d] = COAST[i]; const L = Math.hypot((c - a) * 60, (d - b) * 60 * Math.cos(a * Math.PI / 180)); let x = carry; for (; x < L; x += 50) pts.push([a + (c - a) * x / L, b + (d - b) * x / L]); carry = x - L; }
pts.sort((a, b) => a[0] - b[0]);
const lat = pts.map((p) => p[0]), lon = pts.map((p) => p[1]), G = pts.length;
const years = Array.from({ length: 126 }, (_, i) => 1900 + i);
const blank = () => years.map(() => new Float64Array(G));
const raw = blank(), rew = Object.fromEntries(LEADS.map((l) => [l, blank()]));
const out = new Float32Array(G);
if (!isMainThread) {
  const { l, part } = workerData as { l: 24; part: number }, m = blank();
  STORMS.forEach((s, i) => { if (i % 2 === part) for (const q of nodes(l, s.y)) { footprint(sibling(track(s), q, l), lat, lon, out, 50); for (let g = 0; g < G; g++) if (out[g] >= 64) m[s.y - 1900][g] += q.w; } });
  parentPort!.postMessage(m);
} else {
await Promise.all(LEADS.flatMap((l) => [0, 1].map((part) => new Promise<void>((ok) => { new Worker(new URL(import.meta.url), { workerData: { l, part } }).on('message', (m: Float64Array[]) => { m.forEach((r, y) => r.forEach((x, g) => (rew[l][y][g] += x))); ok(); }); }))));
for (const s of STORMS) {
  const k = track(s), y = s.y - 1900;
  footprint(k, lat, lon, out, 50); for (let g = 0; g < G; g++) if (out[g] >= 64) raw[y][g]++;
}
let seed = 20261229; const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const res = LEADS.map((l) => ({ lead: l, wins: 0, gain: 0 })), N = 200; let base = 0; const flat = { wins: 0, gain: 0 };
for (let r = 0; r < N; r++) {
  const o = years.map((_, i) => i); for (let i = o.length - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [o[i], o[j]] = [o[j], o[i]]; }
  const A = o.slice(0, 63), B = o.slice(63);
  const rate = (m: Float64Array[], ys: number[], g: number) => ys.reduce((a, y) => a + m[y][g], 0) / ys.length;
  const truth = lat.map((_, g) => rate(raw, B, g));
  const mse = (m: Float64Array[]) => truth.reduce((a, t, g) => a + (rate(m, A, g) - t) ** 2, 0) / G;
  const e0 = mse(raw); base += e0;
  LEADS.forEach((l, i) => { const e = mse(rew[l]); res[i].gain += 1 - e / e0; if (e < e0) res[i].wins++; });
  const all = lat.reduce((a, _, g) => a + rate(raw, A, g), 0) / G, ef = truth.reduce((a, t) => a + (all - t) ** 2, 0) / G; flat.gain += 1 - ef / e0; if (ef < e0) flat.wins++;
}
const tot = (m: Float64Array[]) => m.reduce((a, r) => a + r.reduce((x, y) => x + y, 0), 0);
const rep = { gates: G, splits: N, rule: 0.9, rows: res.map((r) => ({ lead: r.lead, wins: r.wins / N, gain: +(r.gain / N).toFixed(3) })), flat: { wins: flat.wins / N, gain: +(flat.gain / N).toFixed(3) }, bias: Object.fromEntries(LEADS.map((l) => [l, +(tot(rew[l]) / tot(raw)).toFixed(3)])) };
console.log(JSON.stringify(rep, null, 1), 'raw count', tot(raw));
if (process.argv[2] === 'write') writeFileSync(new URL('../src/data/split.json', import.meta.url), JSON.stringify(rep));
}
