/** Land masks and map outlines from Natural Earth (world-atlas) and the US Census (us-atlas). */
import { readFileSync, writeFileSync } from 'node:fs';
import { feature, mesh, merge } from 'topojson-client';
import { presimplify, simplify, quantile } from 'topojson-simplify';
const R = new URL('..', import.meta.url).pathname;
const read = (p) => JSON.parse(readFileSync(`${R}node_modules/${p}`, 'utf8'));
const G = { lon0: -100, lat0: 16, nx: 400, ny: 330, step: 0.1 };
const rings = (g) => (g.type === 'Polygon' ? g.coordinates : g.type === 'MultiPolygon' ? g.coordinates.flat() : g.type === 'FeatureCollection' ? g.features.flatMap((f) => rings(f.geometry)) : rings(g.geometry));
function raster(rs) {
  const m = new Uint8Array(G.nx * G.ny);
  for (let j = 0; j < G.ny; j++) {
    const y = G.lat0 + (j + 0.5) * G.step + 1e-7; const xs = [];
    for (const r of rs) for (let i = 1; i < r.length; i++) {
      const [x1, y1] = r[i - 1], [x2, y2] = r[i];
      if ((y1 > y) !== (y2 > y)) xs.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let i = Math.max(0, Math.ceil((xs[k] - G.lon0) / G.step - 0.5)); i < G.nx && G.lon0 + (i + 0.5) * G.step < xs[k + 1]; i++) if (i >= 0) m[j * G.nx + i] = 1;
  }
  return m;
}
const world = read('world-atlas/land-10m.json');
const us = read('us-atlas/states-10m.json');
const lower = us.objects.states.geometries.filter((g) => !['02', '15', '60', '66', '69', '72', '78'].includes(g.id));
const usLand = raster(rings(merge(us, lower)));
const land = raster(rings(feature(world, world.objects.land)));
for (let i = 0; i < land.length; i++) land[i] |= usLand[i];
const bits = (m) => { const b = new Uint8Array(Math.ceil(m.length / 8)); m.forEach((v, i) => { if (v) b[i >> 3] |= 1 << (i & 7); }); return Buffer.from(b).toString('base64'); };
writeFileSync(`${R}src/data/mask.json`, JSON.stringify({ ...G, land: bits(land), us: bits(usLand) }));

// outlines, simplified, clipped to the window, 0.01 degree
const box = [-107, 14, -58, 49];
function lines(topo, obj, filter, q) {
  const s = simplify(presimplify(topo), quantile(presimplify(topo), q));
  const m = mesh(s, obj(s), filter).coordinates; const out = [];
  for (const l of m) {
    let cur = [];
    for (const [x, y] of l) {
      if (x > box[0] && x < box[2] && y > box[1] && y < box[3]) cur.push([Math.round(x * 100), Math.round(y * 100)]);
      else { if (cur.length > 1) out.push(cur); cur = []; }
    }
    if (cur.length > 1) out.push(cur);
  }
  const size = (l) => { const xs = l.map((p) => p[0]), ys = l.map((p) => p[1]); return Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys); };
  return out.filter((l) => size(l) > 12).map((l) => { let px = 0, py = 0; return l.flatMap(([x, y]) => { const r = [x - px, y - py]; px = x; py = y; return r; }); });
}
// filled land: rings kept whole
const landS = simplify(presimplify(world), quantile(presimplify(world), 0.93));
const fill = rings(feature(landS, landS.objects.land)).filter((r) => r.some(([x, y]) => x > box[0] && x < box[2] && y > box[1] && y < box[3]))
  .map((r) => { // clamp far points so that rings stay closed but small
    const o = []; for (const [x, y] of r) { const p = [Math.round(Math.max(-125, Math.min(-50, x)) * 100), Math.round(Math.max(5, Math.min(56, y)) * 100)]; const l = o[o.length - 1]; if (!l || l[0] !== p[0] || l[1] !== p[1]) o.push(p); } return o; })
  .filter((r) => { const xs = r.map((p) => p[0]), ys = r.map((p) => p[1]); return Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys) > 14; })
  .map((l) => { let px = 0, py = 0; return l.flatMap(([x, y]) => { const r = [x - px, y - py]; px = x; py = y; return r; }); });
const borders = lines(us, (s) => ({ type: 'GeometryCollection', geometries: s.objects.states.geometries.filter((g) => lower.some((l) => l.id === g.id)) }), (a, b) => a !== b, 0.9);
writeFileSync(`${R}src/data/map.json`, JSON.stringify({ land: fill, borders }));
console.log('land cells', land.reduce((a, b) => a + b, 0), 'us', usLand.reduce((a, b) => a + b, 0), 'map KB', JSON.stringify({ fill, borders }).length / 1024);
