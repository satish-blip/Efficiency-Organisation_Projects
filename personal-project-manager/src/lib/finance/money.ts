/** Writing amounts: rupees in lakh and crore, everything else the usual way. */

export const CURRENCIES = ['INR', 'USD', 'GBP', 'EUR', 'AED', 'AUD', 'CAD', 'CHF', 'JPY', 'NZD', 'SGD', 'ZAR'] as const;

const BY_REGION: Record<string, string> = { IN: 'INR', US: 'USD', GB: 'GBP', AE: 'AED', AU: 'AUD', CA: 'CAD', CH: 'CHF', JP: 'JPY', NZ: 'NZD', SG: 'SGD', ZA: 'ZAR', DE: 'EUR', FR: 'EUR', ES: 'EUR', IT: 'EUR', NL: 'EUR', IE: 'EUR', BE: 'EUR', AT: 'EUR', PT: 'EUR', FI: 'EUR' };

/** A first guess from where the computer's clock is, then from its language. The person can change it. */
export function guessCurrency(zone = Intl.DateTimeFormat().resolvedOptions().timeZone, language = typeof navigator === 'undefined' ? '' : navigator.language): string {
  if (zone === 'Asia/Kolkata' || zone === 'Asia/Calcutta') return 'INR';
  if (zone === 'Europe/London') return 'GBP';
  return BY_REGION[language.split('-').pop()?.toUpperCase() ?? ''] ?? (zone.startsWith('Europe/') ? 'EUR' : 'USD');
}

const localeOf = (currency: string) => (currency === 'INR' ? 'en-IN' : 'en-GB');
const formats = new Map<string, Intl.NumberFormat>();
function format(currency: string, o: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = currency + JSON.stringify(o);
  let f = formats.get(key);
  if (!f) formats.set(key, (f = new Intl.NumberFormat(localeOf(currency), { style: 'currency', currency, currencyDisplay: 'narrowSymbol', ...o })));
  return f;
}

/** "₹12,34,567" */
export const money = (n: number, currency: string): string => format(currency, { maximumFractionDigits: 0 }).format(Math.round(n) || 0);
/** "₹1,234.50", for single payments. */
export const moneyExact = (n: number, currency: string): string => format(currency, Number.isInteger(n) ? { maximumFractionDigits: 0 } : {}).format(n);

/** "₹12.3 L", "₹1.2 Cr", "£45k": for charts and tight places. */
export function moneyShort(n: number, currency: string): string {
  const a = Math.abs(n);
  const steps: [number, string][] = currency === 'INR' ? [[1e7, ' Cr'], [1e5, ' L'], [1e3, 'k']] : [[1e9, 'bn'], [1e6, 'm'], [1e3, 'k']];
  for (const [size, unit] of steps) {
    // 99,950 rounds up to 1 L, not to 100k.
    if (a < size * 0.9995) continue;
    const v = n / size;
    return format(currency, { maximumFractionDigits: Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2, minimumFractionDigits: 0 }).format(v) + unit;
  }
  return money(n, currency);
}

/** What shows instead of an amount while amounts are hidden. */
export const HIDDEN = '•••••';

/** Reads what was typed: "12,50,000", "12.5 lakh", "1.2cr", "45k". Null when it is not an amount. */
export function typedAmount(s: string): number | null {
  const m = /^\s*[^\d.\-]*(-?[\d,.]*\d)\s*(k|thousand|l|lac|lakhs?|cr|crores?|m|mn|million)?\s*$/i.exec(s);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ''));
  if (!Number.isFinite(n)) return null;
  const u = (m[2] ?? '').toLowerCase();
  const by = !u ? 1 : u[0] === 'k' || u[0] === 't' ? 1e3 : u[0] === 'l' ? 1e5 : u[0] === 'c' ? 1e7 : 1e6;
  return Math.round(n * by * 100) / 100;
}
