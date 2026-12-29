import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import outline from '../data/map.json' with { type: 'json' };
import { points } from '../core/book.ts';
import { nearest, landfall } from '../core/describe.ts';
import type { Case } from '../core/model.ts';
import type { Lead } from '../core/lead.ts';
import { footprint, type Path, rad, type Sib, sibling, type Track, ZERO } from '../core/storms.ts';
import { useStore } from './store.ts';

const my = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * rad) / 2)) / rad; // Mercator, in degrees
const unmy = (y: number) => (2 * Math.atan(Math.exp(y * rad)) - Math.PI / 2) / rad;
const ring = (d: number[], close: boolean) => { let x = 0, y = 0, s = ''; for (let i = 0; i < d.length; i += 2) { x += d[i]; y += d[i + 1]; s += `${i ? 'L' : 'M'}${(x / 100).toFixed(2)} ${(-my(y / 100)).toFixed(3)}`; } return close ? `${s}Z` : s; };
let art: { land: string; borders: string } | null = null;
const paths = () => (art ??= { land: outline.land.map((r) => ring(r, true)).join(''), borders: outline.borders.map((r) => ring(r, false)).join('') });
const CITIES: [string, number, number][] = [['Houston', 29.76, -95.37], ['New Orleans', 29.95, -90.07], ['Mobile', 30.69, -88.04], ['Tampa', 27.95, -82.46], ['Miami', 25.77, -80.19], ['Jacksonville', 30.33, -81.66], ['Atlanta', 33.75, -84.39], ['Charleston', 32.78, -79.93], ['Raleigh', 35.78, -78.64], ['Washington', 38.9, -77.04], ['New York', 40.71, -74.0], ['Boston', 42.36, -71.06], ['Havana', 23.11, -82.37], ['Nassau', 25.05, -77.35], ['San Antonio', 29.42, -98.49], ['Nashville', 36.16, -86.78]];

export interface View { k: number; x0: number; y0: number; w: number; h: number }
/** Frames the schedule together with the storm's strongest approach. */
export function frame(k: Track, c: Case, w: number, h: number): View {
  const lats = [k.lat[k.ref]], lons = [k.lon[k.ref]];
  if (c.kind === 'book') for (const l of c.locs) { lats.push(l.lat); lons.push(l.lon); }
  let a = Math.min(...lats), b = Math.max(...lats), l = Math.min(...lons), r = Math.max(...lons);
  if (b - a > 22 || r - l > 36) { a = 24; b = 45; l = -98; r = -67; }
  const padX = Math.max(2.2, (11 - (r - l)) / 2), padY = Math.max(1.6, (7 - (b - a)) / 2);
  l -= padX; r += padX; a -= padY; b += padY;
  const s = Math.min(w / (r - l), h / (my(b) - my(a)));
  return { k: s, x0: (l + r) / 2 - w / 2 / s, y0: (my(a) + my(b)) / 2 + h / 2 / s, w, h };
}
const px = (v: View, lat: number, lon: number): [number, number] => [(lon - v.x0) * v.k, (v.y0 - my(lat)) * v.k];
const line = (v: View, p: Path) => { let s = '', gap = true; for (let i = 0; i < p.n; i++) { const [x, y] = px(v, p.lat[i], p.lon[i]); if (x < -400 || x > v.w + 400 || y < -400 || y > v.h + 400) { gap = true; continue; } s += `${gap ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`; gap = false; } return s; };

const STEP = 5;
const SCALE = [[50, 0.14], [64, 0.27], [83, 0.41], [96, 0.55], [113, 0.7], [137, 0.84]] as const;
export const WIND_KEY = ['50', '64', '83', '96', '113', '137'].map((k, i) => [k, SCALE[i][1]] as const);
function paint(cv: HTMLCanvasElement, v: View, p: Path, tint: string) {
  const nx = Math.ceil(v.w / STEP) + 1, ny = Math.ceil(v.h / STEP) + 1, n = nx * ny;
  const lat = new Float32Array(n), lon = new Float32Array(n), out = new Float32Array(n);
  for (let j = 0; j < ny; j++) { const la = unmy(v.y0 - ((ny - 1 - j) * STEP) / v.k); for (let i = 0; i < nx; i++) { lat[j * nx + i] = la; lon[j * nx + i] = v.x0 + (i * STEP) / v.k; } }
  footprint(p, lat, lon, out);
  // storms are sampled hourly: a light blur, then interpolation, removes the beading before the bands are cut
  const at = (i: number, j: number) => out[Math.max(0, Math.min(ny - 1, ny - 1 - j)) * nx + Math.max(0, Math.min(nx - 1, i))];
  const soft = new Float32Array(n);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let s = 0; for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) s += at(i + a, j + b) * (2 - Math.abs(a)) * (2 - Math.abs(b)); soft[j * nx + i] = s / 16; }
  const m = tint.match(/\w\w/g)!.map((x) => parseInt(x, 16)), F = 3, W = (nx - 1) * F, H = (ny - 1) * F, img = new ImageData(W, H);
  for (let j = 0; j < H; j++) { const y = j / F, j0 = y | 0, fy = y - j0; for (let i = 0; i < W; i++) {
    const x = i / F, i0 = x | 0, fx = x - i0, o0 = j0 * nx + i0;
    const w = (soft[o0] * (1 - fx) + soft[o0 + 1] * fx) * (1 - fy) + (soft[o0 + nx] * (1 - fx) + soft[o0 + nx + 1] * fx) * fy; if (w < 50) continue;
    let a = 0; for (const [kt, al] of SCALE) if (w >= kt) a = al;
    const o = (j * W + i) * 4; img.data[o] = m[0]; img.data[o + 1] = m[1]; img.data[o + 2] = m[2]; img.data[o + 3] = a * 255;
  } }
  const small = document.createElement('canvas'); small.width = W; small.height = H; small.getContext('2d')!.putImageData(img, 0, 0);
  const d = Math.min(2, devicePixelRatio || 1); cv.width = v.w * d; cv.height = v.h * d;
  const g = cv.getContext('2d')!; g.scale(d, d); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(small, 0, 0, (nx - 1) * STEP, (ny - 1) * STEP);
}

interface Props { c: Case; k: Track; q: Sib; lead: Lead; each?: Float64Array | null; onShift?: (nmi: number) => void; fan?: Path[]; max?: number; still?: boolean; label: string }
export function StormMap({ c, k, q, lead, each, onShift, fan, max = 200, still, label }: Props) {
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<[number, number]>([0, 0]);
  const { design, mode, minimal } = useStore();
  useLayoutEffect(() => {
    const e = box.current!; const f = () => { const r = e.getBoundingClientRect(); if (r.width) setSize((s) => (Math.abs(s[0] - r.width) < 1 && Math.abs(s[1] - r.height) < 1 ? s : [Math.round(r.width), Math.round(r.height)])); };
    f(); const o = new ResizeObserver(f); o.observe(e); return () => o.disconnect();
  }, []);
  const [w, h] = size;
  const v = useMemo(() => (w ? frame(k, c, w, h) : null), [k, c.locs, c.kind, w, h]);
  const path = useMemo(() => sibling(k, q, lead), [k, q.shift, q.dv, q.ds, lead]);
  useEffect(() => { if (!v || !cv.current) return; const id = requestAnimationFrame(() => cv.current && paint(cv.current, v, path, getComputedStyle(document.documentElement).getPropertyValue('--accent').trim().slice(1))); return () => cancelAnimationFrame(id); }, [v, path, design, mode, minimal]);
  const pts = useMemo(() => points({ kind: 'book', locs: c.kind === 'book' ? c.locs : [], damage: 1 }), [c.locs, c.kind]);
  const big = useMemo(() => Math.max(1e-9, ...c.locs.map((l) => l.tiv)), [c.locs]);
  const drag = useRef<{ x: number; y: number; s: number } | null>(null);
  const moved = q !== ZERO && (q.shift !== 0 || q.dv !== 0 || q.ds !== 0);
  const down = (e: PointerEvent) => { if (!onShift || !v || e.button) return; drag.current = { x: e.clientX, y: e.clientY, s: q.shift }; (e.currentTarget as Element).setPointerCapture(e.pointerId); };
  const move = (e: PointerEvent) => {
    if (!drag.current || !v) return;
    const c0 = Math.cos(k.lat[k.ref] * rad), nm = (60 * c0) / v.k; // n mi per pixel at this latitude
    const dx = (e.clientX - drag.current.x) * nm, dy = -(e.clientY - drag.current.y) * nm;
    onShift!(Math.max(-max, Math.min(max, drag.current.s + dx * k.ex + dy * k.ny)));
  };
  const up = () => { drag.current = null; };
  const key = (e: KeyboardEvent) => {
    if (!onShift) return;
    const d: Record<string, [number, number]> = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }; const a = d[e.key]; if (!a) return;
    const along = a[0] * k.ex + a[1] * k.ny; if (Math.abs(along) < 0.2) return;
    e.preventDefault(); onShift(Math.max(-max, Math.min(max, q.shift + Math.sign(along) * (e.shiftKey ? 20 : 4))));
  };
  const hit = v ? landfall(path) : null, at = hit && v ? px(v, hit.lat, hit.lon) : null;
  const spot = hit ? nearest(hit.lat, hit.lon) : null;
  const handle = v ? px(v, path.lat[k.ref], path.lon[k.ref]) : null, ang = v ? Math.atan2(-k.ny, k.ex) / rad : 0;
  const sites = useMemo(() => (v && c.kind === 'book' && pts.n < 1500 ? Array.from(pts.lat, (la, i) => px(v, la, pts.lon[i])) : []), [v, pts]);
  const cities = v ? CITIES.flatMap(([n, a, b]) => {
    const p = px(v, a, b), len = n.length * 7; if (p[0] < 12 || p[0] > v.w - 12 || p[1] < 18 || p[1] > v.h - 14) return [];
    const free = (d: 1 | -1) => { const l = d > 0 ? p[0] + 2 : p[0] - 6 - len, r = l + len + 6; return l > 4 && r < v.w - 4 && !(l < 520 && p[1] > v.h - 56) && !sites.some(([x, y]) => x > l - 5 && x < r + 5 && Math.abs(y - p[1]) < 12) && !(at && at[1] - p[1] < 34 && at[1] - p[1] > -16 && Math.abs(at[0] - (l + r) / 2) < 230); };
    const d = free(1) ? 1 : free(-1) ? -1 : 0; return d ? [{ n, p, d }] : [];
  }) : [];
  const right = at && v ? at[0] < v.w - 190 : true;
  return (
    <div class={`map${onShift ? ' live' : ''}`} ref={box} tabIndex={onShift ? 0 : undefined} role={onShift ? 'application' : 'img'} aria-label={label} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}>
      {v && <>
        <svg width={w} height={h} aria-hidden="true"><g transform={`translate(${-v.x0 * v.k} ${v.y0 * v.k}) scale(${v.k})`}><path class="land" d={paths().land} /></g></svg>
        <canvas ref={cv} style={{ width: w, height: h }} aria-hidden="true" />
        <svg width={w} height={h} aria-hidden="true">
          <g transform={`translate(${-v.x0 * v.k} ${v.y0 * v.k}) scale(${v.k})`}><path class="borders" d={paths().borders} /></g>
          {fan?.map((p) => <path class="ghost" d={line(v, p)} />)}
          {cities.map(({ n, p, d }) => <g class="city"><circle cx={p[0]} cy={p[1]} r="1.8" /><text x={p[0] + 6 * d} y={p[1] + 4} text-anchor={d > 0 ? 'start' : 'end'}>{n}</text></g>)}
          {c.kind === 'book' && Array.from(pts.order, (o, i) => { const [x, y] = px(v, pts.lat[i], pts.lon[i]); const f = each ? each[o] / pts.tiv[i] : 0; return <circle class={`site${f > 0 ? ' hurt' : ''}`} cx={x} cy={y} r={2.4 + 3.6 * Math.sqrt(pts.tiv[i] / big)} style={f > 0 ? { fillOpacity: Math.min(1, 0.35 + 2.2 * f) } : undefined} />; }).slice(0, 1500)}
          <path class="track real" d={line(v, k)} />
          {moved && <path class="track mine" d={line(v, path)} />}
          {handle && onShift && <g class="handle" transform={`translate(${handle[0]} ${handle[1]}) rotate(${ang})`}><circle r="12" /><path d="M19 0h15m-6-6 6 6-6 6M-19 0h-15m6-6-6 6 6 6" /></g>}
          {at && spot && <g class="fall"><circle cx={at[0]} cy={at[1]} r="3.5" /><text x={at[0] + (right ? 1 : -1) * (onShift && Math.hypot(at[0] - handle![0], at[1] - handle![1]) < 30 ? 32 : 12)} y={at[1] - 12} text-anchor={right ? 'start' : 'end'}>{spot.d < 22 ? spot.name : `${Math.round(spot.d * 1.15)} mi from ${spot.name}`}, {Math.round(hit!.v)} kt</text></g>}
        </svg>
      </>}
      {onShift && !moved && <p class="map-hint" aria-hidden="true">Drag to move the storm</p>}
      {!still && <ul class="map-key" aria-hidden="true"><li><i class="k-real" />As recorded</li><li><i class="k-mine" />This version</li>{fan && <li><i class="k-ghost" />Siblings</li>}<li class="ramp">{WIND_KEY.map(([, a]) => <i style={{ opacity: a }} />)}<span>50 to 137+ kt</span></li></ul>}
    </div>
  );
}
