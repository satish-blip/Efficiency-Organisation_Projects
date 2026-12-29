import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../src/ui/tokens.css', import.meta.url), 'utf8');
const blocks = [...css.replace(/\/\*.*?\*\//gs, '').matchAll(/([^{}]+)\{([^}]+)\}/g)].map((m) => ({ sel: m[1].trim(), vars: Object.fromEntries([...m[2].matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((v) => [v[1], v[2].trim()])) }));
const themes = ['marginalia-boardroom', 'chrono-swiss', 'phosphor-putty', 'travertine-moss', 'specimen-lab-04'];
const pick = (test: (s: string) => boolean) => Object.assign({}, ...blocks.filter((b) => test(b.sel)).map((b) => b.vars));
const lum = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

const palettes: [string, Record<string, string>, number][] = [];
for (const t of themes) {
  const light = pick((s) => s.includes(`[data-design='${t}']`) && !s.includes('data-mode'));
  palettes.push([`${t} light`, light, 4.5], [`${t} dark`, { ...light, ...pick((s) => s.includes(`[data-design='${t}'][data-mode='dark']`)) }, 4.5]);
}
const min = pick((s) => s === '[data-minimal]');
palettes.push(['minimal light', min, 6.5], ['minimal dark', { ...min, ...pick((s) => s.startsWith('[data-minimal][data-mode')) }, 6.5]);

describe('contrast', () => {
  for (const [name, p, text] of palettes)
    it(name, () => {
      const fails: string[] = [];
      const need = (a: string, b: string, r: number) => { const v = ratio(p[a], p[b]); if (v < r) fails.push(`${a} on ${b}: ${v.toFixed(2)} < ${r}`); };
      for (const bg of ['--bg', '--surface', '--sunk']) {
        for (const fg of ['--ink', '--mute', '--accent', '--good', '--warn', '--bad']) need(fg, bg, fg === '--ink' || fg === '--mute' ? text : 4.5);
        for (const g of ['--data', '--judge', '--edge']) need(g, bg, 3);
      }
      need('--on-accent', '--accent', 4.5);
      need('--on-mark', '--mark', 4.5);
      expect(fails).toEqual([]);
    });
});
