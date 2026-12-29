/** Fits the half-damage wind and the index-to-dollar scale to published normalised losses. Writes src/data/calib.json. */
import { writeFileSync } from 'node:fs';
import pub from '../src/data/published.json' with { type: 'json' };
import c from '../src/data/cells.json' with { type: 'json' };
import { footprint, STORMS, track } from '../src/core/storms.ts';
import { damage, KT } from '../src/core/wind.ts';
const lat = Float64Array.from(c.lat, (x) => x / 100), lon = Float64Array.from(c.lon, (x) => x / 100);
const NAMED: Record<string, string> = { 'Galveston1900': 'AL011900', 'Galveston1915': 'AL021915', 'Great Miami1926': 'AL071926', 'Lake Okeechobee1928': 'AL041928', 'New England1938': 'AL061938', 'Great Atlantic1944': 'AL071944', 'Fort Lauderdale1947': 'AL041947' };
const rows = pub.rows.map(([n, y, loss, water]) => {
  const s = STORMS.find((x) => x.id === NAMED[`${n}${y}`] || (x.n === n && x.y === y))!;
  if (!s) throw Error(`${n} ${y}`);
  return { n: n as string, y: y as number, id: s.id, loss: loss as number, water: water === 1, f: footprint(track(s), lat, lon, new Float32Array(lat.length)) };
});
const index = (f: Float32Array, vh: number) => { let x = 0; for (let i = 0; i < f.length; i++) if (f[i]) x += c.v[i] * damage(f[i], vh); return x / 1000; };
const fitRows = rows.filter((r) => !r.water);
const solve = (rs: typeof rows, vh: number) => { const e = rs.map((r) => Math.log(r.loss / index(r.f, vh))); const mu = e.reduce((a, b) => a + b) / e.length; return { k: Math.exp(mu), sd: Math.sqrt(e.reduce((a, b) => a + (b - mu) ** 2, 0) / (e.length - 2)), sse: e.reduce((a, b) => a + (b - mu) ** 2, 0) }; };
for (let vh = 90; vh <= 230; vh += 20) { const s = solve(fitRows, vh); console.log(vh, (vh * KT).toFixed(0) + ' m/s', 'k', s.k.toFixed(2), 'sd', s.sd.toFixed(3)); }
// The error is flat in the half-damage wind, so losses cannot choose it. The published 74.7 m/s stands, and only the scale is fitted.
const VH = 145, b = { vh: VH, ...solve(fitRows, VH) };
const out = rows.map((r) => { const g = r.water ? b : solve(fitRows.filter((x) => x !== r), VH); return { n: r.n, y: r.y, id: r.id, water: r.water, published: r.loss, held: +(g.k * index(r.f, VH)).toPrecision(3) }; });
console.table(out);
const loo = out.filter((r) => !r.water).map((r) => Math.log(r.held / r.published));
const rms = Math.sqrt(loo.reduce((a, x) => a + x * x, 0) / loo.length);
const rank = (a: number[]) => a.map((x) => a.filter((y) => y < x).length);
const rho = (rs: typeof out) => { const p = rank(rs.map((r) => r.published)), q = rank(rs.map((r) => r.held)); const n = p.length; return 1 - (6 * p.reduce((s, x, i) => s + (x - q[i]) ** 2, 0)) / (n * (n * n - 1)); };
console.log(b, 'LOO rms ln', rms, 'factor', Math.exp(rms), 'rank corr', rho(out.filter((r) => !r.water)), 'all', rho(out));
if (process.argv[2] === 'write') writeFileSync(new URL('../src/data/calib.json', import.meta.url), JSON.stringify({ vHalf: b.vh, k: +b.k.toPrecision(4), low: { vHalf: 170, k: +solve(fitRows, 170).k.toPrecision(4) }, high: { vHalf: 120, k: +solve(fitRows, 120).k.toPrecision(4) }, rms: +rms.toFixed(3), rho: +rho(out.filter((r) => !r.water)).toFixed(2), rows: out }));
