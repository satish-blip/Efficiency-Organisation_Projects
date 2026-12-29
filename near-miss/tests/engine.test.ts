import { beforeAll, describe, expect, it } from 'vitest';
import { loss, points } from '../src/core/book.ts';
import { breaker, grossAt, LIMIT, toSib } from '../src/core/breaker.ts';
import { runChecks } from '../src/core/checks.ts';
import { change, landfall, title, where } from '../src/core/describe.ts';
import { sigmaTrack, sigmaWind } from '../src/core/lead.ts';
import { CURVES, layerLoss } from '../src/core/model.ts';
import { nodes } from '../src/core/nodes.ts';
import { preset, PRESETS } from '../src/core/presets.ts';
import { career, record, rng, rowOf } from '../src/core/record.ts';
import { assemble, inPeriod, type Matrix, runStorms } from '../src/core/run.ts';
import { DT, footprint, LAST_YEAR, onUS, sibling, STORMS, track, ZERO } from '../src/core/storms.ts';
import { damage, radiusAt, rMax, shape, vortex } from '../src/core/wind.ts';
import { exhibit, exhibitMd, PASSED } from '../src/core/words.ts';

const find = (n: string, y: number) => STORMS.findIndex((s) => s.n === n && s.y === y);
const c = preset('atlantic-condos'), p = points(c);
let x: Matrix;
beforeAll(() => { const idx = inPeriod(1980); x = assemble(1980, 48, [{ idx, out: runStorms(p, idx, 48) }]); }, 60000);

describe('data', () => {
  it('holds every season and known storms', () => {
    expect(STORMS.length).toBe(573); expect(LAST_YEAR).toBe(2025);
    const a = STORMS[find('Andrew', 1992)], k = track(a);
    expect(Math.max(...k.v)).toBeGreaterThanOrEqual(145);
    expect(where(k)).toMatch(/Homestead|Miami/);
    expect(where(track(STORMS[find('Katrina', 2005)]))).toMatch(/Louisiana|Mississippi/);
  });
  it('knows land from sea', () => { expect(onUS(33.75, -84.39)).toBe(true); expect(onUS(28, -90)).toBe(false); expect(onUS(23.1, -82.4)).toBe(false); });
});

describe('wind and damage', () => {
  it('peaks at the radius of maximum wind and falls away on both sides', () => {
    const v = vortex(110, 28), rm = rMax(110, 28);
    const near = shape(v, rm); expect(near).toBeGreaterThan(0.97);
    for (const f of [1.5, 2, 4, 8]) expect(shape(v, rm * f)).toBeLessThan(shape(v, rm * f * 0.75) + 1e-9);
    expect(shape(v, rm * 0.3)).toBeLessThan(near);
  });
  it('finds the radius of a given wind share', () => { const v = vortex(110, 28), r = radiusAt(v, 0.5); expect(shape(v, r)).toBeCloseTo(0.5, 2); });
  it('has no damage below 50 kt, half at the half-damage wind, and never exceeds the whole', () => {
    expect(damage(49, 145)).toBe(0); expect(damage(145, 145)).toBeCloseTo(0.5, 9); expect(damage(400, 145)).toBeLessThan(1);
    for (let v = 50; v < 200; v++) expect(damage(v + 1, 145)).toBeGreaterThan(damage(v, 145));
  });
  it('orders the three curves', () => { const w = new Float32Array(p.n).fill(100); const g = CURVES.map((_, i) => loss(p, w, i)); expect(g[0]).toBeLessThan(g[1]); expect(g[1]).toBeLessThan(g[2]); });
  it('takes the deductible off each location and caps at its value', () => {
    const q = points({ kind: 'book', damage: 5, locs: [{ name: 'a', lat: 30, lon: -88, tiv: 100, ded: 0.02 }] });
    expect(loss(q, Float32Array.of(160), 1)).toBeCloseTo(98, 6); expect(loss(q, Float32Array.of(52), 1)).toBe(0);
  });
});

describe('siblings', () => {
  it('returns every recorded storm unchanged when nothing changes', () => {
    const a = new Float32Array(p.n), b = new Float32Array(p.n);
    for (const s of STORMS) { const k = track(s); footprint(k, p.lat, p.lon, a); footprint(sibling(k, { shift: 1e-9, dv: 0, ds: 0 }, 48), p.lat, p.lon, b); const g = loss(p, a, 1); expect(Math.abs(loss(p, b, 1) - g)).toBeLessThanOrEqual(1e-3 * (g + 1e-3)); }
  });
  it('shares the past, then moves by the full shift at the reference hour', () => {
    const k = track(STORMS[find('Hugo', 1989)]), s = sibling(k, { shift: 60, dv: 0, ds: 0 }, 48);
    const d = (i: number) => Math.hypot((s.lat[i] - k.lat[i]) * 60, (s.lon[i] - k.lon[i]) * 60 * Math.cos((k.lat[i] * Math.PI) / 180));
    expect(d(k.ref - 48 / DT)).toBeLessThan(0.01); expect(d(k.ref - 24 / DT)).toBeCloseTo(30, 0); expect(d(k.ref)).toBeCloseTo(60, 0);
  });
  it('weights add to one and carry the published spreads', () => {
    for (const l of [24, 48, 72, 120] as const) { const n = nodes(l, 2010); const s = (f: (q: (typeof n)[0]) => number) => n.reduce((a, q) => a + q.w * f(q), 0);
      expect(s(() => 1)).toBeCloseTo(1, 10); expect(s((q) => q.shift)).toBeCloseTo(0, 8); expect(Math.sqrt(s((q) => q.shift ** 2)) / sigmaTrack(l)).toBeCloseTo(1, 1); expect(Math.sqrt(s((q) => q.dv ** 2)) / sigmaWind(l)).toBeCloseTo(1, 3); }
  });
  it('weakens inland and stays under the cap at sea', () => {
    const k = track(STORMS[find('Andrew', 1992)]), s = sibling(k, { shift: 0, dv: 80, ds: 0 }, 48);
    expect(Math.max(...s.v)).toBeLessThan(200); for (const v of s.v) expect(Number.isFinite(v) && v >= 0).toBe(true);
    const h = track(STORMS[find('Hugo', 1989)]), f = landfall(h)!; expect(h.v[f.i + 12 / DT]).toBeLessThan(f.v);
  });
});

describe('nearest version that pays', () => {
  it('is over the target, and nothing on a fine independent grid is nearer', () => {
    for (const [n, y, t] of [['Hugo', 1989, 30], ['Diana', 1984, 30], ['Fran', 1996, 45]] as const) {
      const i = find(n, y), k = track(STORMS[i]), w = new Float32Array(p.n), b = breaker(p, i, t, 48)!;
      expect(b.gross).toBeGreaterThan(t); expect(Math.hypot(...b.z)).toBeCloseTo(b.d, 6);
      expect(grossAt(p, k, b.sib, 48, w)).toBeCloseTo(b.gross, 3);
      let near = 9; const s = 0.22;
      for (let q = -9; q <= 9; q++) for (let r = -9; r <= 9; r++) for (let u = -9; u <= 9; u++) { const d = s * Math.hypot(q, r, u); if (d < Math.min(near, b.d) && grossAt(p, k, toSib([q * s, r * s, u * s], 48, y), 48, w) > t) near = d; }
      expect(near).toBeGreaterThan(b.d - 0.1);
    }
  }, 60000);
  it('says so when nothing within reach pays', () => { expect(breaker(p, find('Andrew', 1992), 1e6, 48)).toBeNull(); expect(LIMIT).toBe(3.5); });
});

describe('record', () => {
  it('adds up by hand', () => {
    const r = record(x, 30, 40);
    let raw = 0, re = 0; x.storms.forEach((_, i) => { raw += layerLoss(x.actual[1][i], 30, 40); for (let b = 0; b < x.m; b++) re += x.w[b] * layerLoss(x.gross[1][i * x.m + b], 30, 40); });
    expect(r.paid).toBeCloseTo(raw / r.years, 9); expect(r.rewound).toBeCloseTo(re / r.years, 9); expect(r.lo).toBeLessThan(r.rewound); expect(r.hi).toBeGreaterThan(r.rewound);
    expect(r.years).toBe(46); expect(r.byYear.length).toBe(46);
    expect(r.hit).toBeCloseTo(1 - r.byYear.reduce((a, y) => a + y.quiet, 0) / 46, 12);
  });
  it('moves the right way', () => {
    const r = (a: number, l: number, k = 1) => record(x, a, l, k).rewound;
    expect(r(20, 40)).toBeGreaterThan(r(30, 40)); expect(r(30, 80)).toBeGreaterThan(r(30, 40)); expect(r(30, 40, 2)).toBeGreaterThan(r(30, 40, 1)); expect(r(30, 20) + r(50, 20)).toBeCloseTo(r(30, 40), 8);
    const q = record(x, 30, 40); expect(career(q, 0).rewound).toBe(1); expect(career(q, 20).rewound).toBeLessThan(career(q, 10).rewound); expect(career(q, 12).lo).toBeLessThan(career(q, 12).hi);
  });
  it('gives the same numbers split across workers', () => {
    const idx = inPeriod(1980).slice(-30), a = assemble(1980, 48, [{ idx, out: runStorms(p, idx, 48) }]), o = idx.filter((_, i) => i % 2), e = idx.filter((_, i) => !(i % 2));
    const b = assemble(1980, 48, [{ idx: o, out: runStorms(p, o, 48) }, { idx: e, out: runStorms(p, e, 48) }]); expect(b.gross[1]).toEqual(a.gross[1]);
  });
  it('counts the storms that cost more', () => { const r = rowOf(x, x.storms.indexOf(find('Hugo', 1989)), 30, 40, 1); expect(r.worse).toBeGreaterThan(0.1); expect(r.worse).toBeLessThan(0.9); expect(r.attach).toBeLessThanOrEqual(1); });
  it('is repeatable', () => { expect(record(x, 30, 40)).toEqual(record(x, 30, 40)); const a = rng(3), b = rng(3); expect([a(), a()]).toEqual([b(), b()]); });
  it('copes with an empty book', () => { const r = record(assemble(1950, 48, []), 10, 10); expect(r.rewound).toBe(0); expect(r.hit).toBe(0); expect(career(r, 12).rewound).toBe(1); });
});

describe('checks and words', () => {
  it('passes every two-method check', () => { for (const k of runChecks(p, x, 30, 40, 48, 3000)) expect(k.status, k.name).toBe('PASS'); }, 60000);
  it('fails a check when the engine is wrong', () => { const bad = { ...x, gross: x.gross.map((g) => g.map((v) => v * 1.4)) }; expect(runChecks(p, bad, 30, 40, 48, 3000).some((k) => k.status !== 'PASS')).toBe(true); }, 60000);
  it('writes the exhibit without jargon or broken numbers', () => {
    const r = record(x, 30, 40), b = [breaker(p, find('Hugo', 1989), 30, 48)!], md = exhibitMd({ ...c, from: 1980 }, r, b);
    expect(md).toContain('Wind only. Not a technical price.'); expect(md).toContain('Hugo, 1989'); expect(md).not.toMatch(/NaN|undefined|Infinity|—/); expect(exhibit(c, r, []).lead).toMatch(/No storm/); expect(PASSED).toBe(true);
  });
  it('describes changes in plain words', () => { const k = track(STORMS[find('Hugo', 1989)]); expect(change(k, ZERO)).toBe('no change at all'); expect(change(k, { shift: 20, dv: -5, ds: 0.2 })).toMatch(/^23 miles [\w-]+, 5 kt weaker, 22% larger$/); expect(title(STORMS[find('Hugo', 1989)])).toBe('Hugo, 1989'); });
  it('ships examples whose places exist', () => { expect(PRESETS.length).toBe(5); for (const q of PRESETS) for (const l of q.locs) { expect(l.tiv).toBeGreaterThan(0); expect(l.lon).toBeLessThan(-66); } });
});
