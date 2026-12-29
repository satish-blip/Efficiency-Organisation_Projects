export function num(x: number | null | undefined, sig = 3): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return '–';
  if (x === 0) return '0';
  const a = Math.abs(x);
  if (a >= 1000) return Number(x.toPrecision(Math.max(sig, 3))).toLocaleString('en-GB', { maximumFractionDigits: 0 });
  if (a < 0.001) return '<0.001';
  return String(Number(x.toPrecision(sig)));
}
export function pct(x: number | null | undefined, d = 0): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return '–';
  const least = 10 ** -d;
  if (x > 0 && x * 100 < 0.5 * least) return `<${least}%`;
  if (x < 1 && x * 100 > 100 - 0.5 * least) return `>${100 - least}%`;
  return `${(100 * x).toFixed(d)}%`;
}
export function money(x: number | null | undefined, sig = 3): string {
  if (x === 0) return '$0';
  if (x === null || x === undefined || !Number.isFinite(x)) return '–';
  if (Math.abs(x) >= 999.5) return `$${num(x / 1000, sig)}bn`;
  if (Math.abs(x) >= 0.9995) return `$${num(x, sig)}m`;
  return Math.abs(x) * 1000 < 1 ? '<$1k' : `$${num(x * 1000, sig)}k`;
}
export const layerName = (attach: number, limit: number): string => `${money(limit)} excess ${money(attach)}`;
export const oneIn = (p: number): string => (p <= 0 ? 'never' : p >= 0.5 ? pct(p) : `1 in ${num(Math.round(1 / p), 2)}`);
export const list = (xs: string[]): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
export const plural = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;
export function day(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(+d) ? '–' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}
