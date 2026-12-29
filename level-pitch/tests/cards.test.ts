import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decode } from '../src/core/data.ts';
import { DEFAULTS } from '../src/core/config.ts';
import { buildLevels } from '../src/core/levels.ts';
import { batCareer, bowlCareer } from '../src/core/career.ts';
import { innings } from '../src/core/board.ts';
import { FAB, FOURS } from '../src/core/fours.ts';

const z = gunzipSync(readFileSync(new URL('../src/data/scorecards.bin.gz', import.meta.url)));
const d = decode(z.buffer.slice(z.byteOffset, z.byteOffset + z.byteLength) as ArrayBuffer);

describe('ready-made cards', () => {
  const L = buildLevels(d, { ...DEFAULTS, fmt: 0 }), tally = { bat: new Map<number, [number, string][]>(), bowl: new Map<number, [number, string][]>() };
  const put = (k: 'bat' | 'bowl', by: Map<number, number>, name: string) => by.forEach((v, dec) => { const t = tally[k].get(dec) ?? []; t.push([v, name]); tally[k].set(dec, t); });
  for (const p of d.players) {
    if (!p.name || p.name === 'Name not recorded') continue;
    if (innings(d, p.id, 'bat')[0] >= 15) { const by = new Map<number, number>(); for (const y of batCareer(d, L, p.id)?.years ?? []) { const k = Math.floor(y.year / 10) * 10; by.set(k, (by.get(k) ?? 0) + y.lRuns - y.outs * y.parL); } put('bat', by, p.name); }
    if (innings(d, p.id, 'bowl')[0] >= 15) { const by = new Map<number, number>(); for (const y of bowlCareer(d, L, p.id)?.years ?? []) { const k = Math.floor(y.year / 10) * 10; by.set(k, (by.get(k) ?? 0) + (y.lWkts * y.parEL * y.parSL) / 6 - y.lRuns); } put('bowl', by, p.name); }
  }
  const top = (k: 'bat' | 'bowl', dec: number) => tally[k].get(dec)!.sort((a, b) => b[0] - a[0]).slice(0, 4).map((x) => x[1]);
  it.each(FOURS.map((f) => [f.from, f] as const))('%is: the names follow the rule', (from, f) => { expect(f.bat).toEqual(top('bat', from)); expect(f.bowl).toEqual(top('bowl', from)); });
  it('covers every decade from the 1880s once', () => expect(FOURS.map((f) => f.from)).toEqual(Array.from({ length: 15 }, (_, i) => 2020 - 10 * i)));
  it('the rule finds the Fab Four on its own', () => expect([...FOURS[1].bat].sort()).toEqual([...FAB].sort()));
});

describe('drawings', () => {
  const art = JSON.parse(readFileSync(new URL('../src/data/art.json', import.meta.url), 'utf8')) as Record<string, [string, string, string]>;
  const files = readdirSync(new URL('../src/art/', import.meta.url)).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4));
  it('every drawing has a credit and every credit a drawing', () => expect(files.sort()).toEqual(Object.keys(art).sort()));
  it('every credit names a photographer, a file and a free licence', () => { for (const [k, [by, lic, file]] of Object.entries(art)) { expect(by.trim(), k).not.toBe(''); expect(file.trim(), k).not.toBe(''); expect(lic, k).toMatch(/^(CC0|CC BY(-SA)? |Public domain|PD|No restrictions|OGL|GODL|FAL|Copyrighted free use|Attribution)/i); } });
});
