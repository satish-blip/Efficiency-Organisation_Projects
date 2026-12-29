import type { LedgerEntry } from './model.ts';
import { wilson } from './stats.ts';

export interface LedgerStats {
  settled: number;
  ranges: { n: number; inside: number; low: number; high: number };
  chances: { n: number; brier: number; base: number; meanSaid: number; happened: number };
  bins: { said: number; got: number; n: number; lo: number; hi: number }[];
}
export function ledgerStats(entries: LedgerEntry[]): LedgerStats {
  const done = entries.filter((e) => e.outcome !== undefined);
  const r = done.filter((e) => e.kind === 'range' && e.range);
  const p = done.filter((e) => e.kind === 'chance');
  const low = r.filter((e) => e.outcome! <= e.range![0]).length;
  const high = r.filter((e) => e.outcome! > e.range![2]).length;
  const happened = p.length ? p.reduce((s, e) => s + e.outcome!, 0) / p.length : 0;
  const bins = [[0, 20], [20, 40], [40, 60], [60, 80], [80, 100.01]].map(([a, b]) => {
    const xs = p.filter((e) => e.chance! >= a && e.chance! < b);
    const k = xs.reduce((s, e) => s + e.outcome!, 0);
    const [lo, hi] = wilson(k, xs.length);
    return { said: xs.reduce((s, e) => s + e.chance!, 0) / 100 / (xs.length || 1), got: xs.length ? k / xs.length : 0, n: xs.length, lo, hi };
  }).filter((b) => b.n);
  return {
    settled: done.length,
    ranges: { n: r.length, inside: r.length - low - high, low, high },
    chances: { n: p.length, brier: p.length ? p.reduce((s, e) => s + (e.chance! / 100 - e.outcome!) ** 2, 0) / p.length : NaN, base: happened * (1 - happened), meanSaid: p.length ? p.reduce((s, e) => s + e.chance!, 0) / p.length / 100 : NaN, happened },
    bins,
  };
}
