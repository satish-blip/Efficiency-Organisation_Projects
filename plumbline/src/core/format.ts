/** Three significant figures, thousands separated, no false precision. */
const SUPER = '⁰¹²³⁴⁵⁶⁷⁸⁹';

export function num(x: number | null | undefined, sig = 3): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return '–';
  if (x === 0) return '0';
  const a = Math.abs(x);
  if (a >= 1000) return Number(x.toPrecision(Math.max(sig, 3))).toLocaleString('en-GB', { maximumFractionDigits: 0 });
  if (a < 0.001) {
    const [m, e] = x.toExponential(1).split('e-');
    return `${m}×10⁻${[...e].map((c) => SUPER[Number(c)]).join('')}`;
  }
  return String(Number(x.toPrecision(sig)));
}

export function pct(x: number | null | undefined, d = 0): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return '–';
  const least = 10 ** -d;
  if (x > 0 && x * 100 < 0.5 * least) return `<${least}%`;
  return `${(100 * x).toFixed(d)}%`;
}

export function money(x: number | null | undefined): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return '–';
  if (Math.abs(x) >= 1000) return `$${num(x / 1000)}bn`;
  if (Math.abs(x) >= 1 || x === 0) return `$${num(x)}m`;
  return Math.abs(x) * 1000 < 1 ? '<$1k' : `$${num(x * 1000)}k`;
}

export function withUnit(x: number | null | undefined, unit: string): string {
  if (unit === '$m') return money(x);
  const v = num(x);
  if (v === '–') return v;
  if (unit === '%') return `${v}%`;
  if (unit === '$bn') return `$${v}bn`;
  if (unit === '$000') return `$${v},000`;
  if (unit === '×') return `${v}×`;
  if (unit === '1 in N') return `1 in ${v}`;
  return `${v} ${unit}`;
}

export const layerName = (attach: number, limit: number): string => `${money(limit)} excess ${money(attach)}`;

export function day(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(+d) ? '–' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export const list = (xs: string[]): string =>
  xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
