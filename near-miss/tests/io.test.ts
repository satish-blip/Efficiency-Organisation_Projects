import { describe, expect, it } from 'vitest';
import { layerName, money, num, oneIn, pct, plural } from '../src/core/format.ts';
import { ImportError, locsText, MAX_LOCS, parseCase, parseLocs, readCase } from '../src/core/io.ts';
import { preset, PRESETS } from '../src/core/presets.ts';

describe('pasted schedules', () => {
  it('reads commas, tabs, semicolons, quotes, dollar signs and a heading', () => {
    const p = parseLocs('Name,Lat,Lon,TIV,Ded\n"Hall, East",27.9,-82.4,45,2%\nPier\t26.6\t-81.8\t$1,250.5\t3\nQuay;30;-88;7');
    expect(p.errors).toEqual([]); expect(p.locs).toEqual([{ name: 'Hall, East', lat: 27.9, lon: -82.4, tiv: 45, ded: 0.02 }, { name: 'Pier', lat: 26.6, lon: -81.8, tiv: 1250.5, ded: 0.03 }, { name: 'Quay', lat: 30, lon: -88, tiv: 7, ded: 0 }]);
  });
  it('names the line and the fault, and keeps the good lines', () => {
    const p = parseLocs('A,27,-82,45\nB,27,82,45\nC,x,-82,45\nD,27,-82,-1\nE,27,-82\nF,27,-82,5,80');
    expect(p.locs.length).toBe(1); expect(p.errors.length).toBe(5); expect(p.errors[0]).toMatch(/Line 2.*negative/); expect(p.errors[1]).toMatch(/Line 3.*latitude/);
  });
  it('flags places no hurricane reaches', () => expect(parseLocs('Denver,39.7,-105,10').outside).toBe(1));
  it('survives a round trip', () => { for (const c of PRESETS.filter((q) => q.kind === 'book')) expect(parseLocs(locsText(c.locs)).locs).toEqual(c.locs); });
  it('stops at the limit without freezing', () => { const p = parseLocs(Array.from({ length: MAX_LOCS + 500 }, (_, i) => `L${i},27,-82,5`).join('\n')); expect(p.locs.length).toBe(MAX_LOCS); expect(p.errors.length).toBeLessThan(10); });
  it('strips control characters', () => expect(parseLocs('a\u0007b,27,-82,5').locs[0].name).toBe('a b'));
});

describe('case files', () => {
  const good = () => JSON.parse(JSON.stringify(preset('florida-hotels')));
  it('round-trips and never trusts the id or the example flag', () => { const c = readCase(good()); expect(c.locs).toEqual(preset('florida-hotels').locs); expect(c.example).toBe(false); expect(c.id).not.toBe('florida-hotels'); });
  it('refuses damaged or hostile files', () => {
    for (const bad of [null, 3, [], {}, { ...good(), v: 2 }, { ...good(), lead: 30 }, { ...good(), from: 1492 }, { ...good(), attach: -1 }, { ...good(), limit: 'x' }, { ...good(), damage: 99 }, { ...good(), locs: [{ name: 'a', lat: 'NaN' }] }, { ...good(), locs: Array(MAX_LOCS + 1).fill({}) }]) expect(() => readCase(bad)).toThrow(ImportError);
    expect(() => parseCase('{')).toThrow(ImportError); expect(() => parseCase(' '.repeat(5e6))).toThrow(ImportError);
  });
  it('drops unknown keys', () => expect(Object.keys(readCase({ ...good(), __proto__x: 1, extra: '<script>' }))).not.toContain('extra'));
});

describe('numbers in words', () => {
  it('formats money, shares and odds', () => {
    expect([money(0), money(0.527), money(30), money(1240), money(0.0000004), layerName(30, 40)]).toEqual(['$0', '$527k', '$30m', '$1.24bn', '<$1k', '$40m excess $30m']);
    expect([pct(0.346), pct(0.002), pct(0.999), pct(1), pct(0)]).toEqual(['35%', '<1%', '>99%', '100%', '0%']); expect([oneIn(0), oneIn(0.026), num(NaN), plural(1, 'storm'), plural(2, 'storm')]).toEqual(['never', '1 in 38', '–', '1 storm', '2 storms']);
  });
});
