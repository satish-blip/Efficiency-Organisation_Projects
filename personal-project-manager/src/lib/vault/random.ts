/** Passwords and PINs from the browser's cryptographic random numbers (never Math.random). */

/** A whole number from 0 up to (not including) n, each equally likely: numbers that would favour some are drawn again. */
export function randomInt(n: number): number {
  if (!Number.isInteger(n) || n < 1 || n > 2 ** 32) throw new RangeError('randomInt needs 1 to 2^32');
  const limit = 2 ** 32 - (2 ** 32 % n);
  const box = new Uint32Array(1);
  do crypto.getRandomValues(box);
  while (box[0] >= limit);
  return box[0] % n;
}
const pick = <T,>(list: ArrayLike<T>): T => list[randomInt(list.length)];

export interface Generated {
  text: string;
  /** How many equally likely results there were, as a power of two: what an attacker who knows the method faces. */
  bits: number;
}

export const SEPARATORS = ['-', '.', '_', '!', '#'] as const;

export interface MemorableOptions {
  words: number;
  separator: string;
  /** The longest password the site accepts; null = no limit. Shorter words are used, then fewer. */
  maxLength: number | null;
}
export const MIN_WORDS = 3;
export const MAX_WORDS = 8;

/**
 * Words with capitals, a separator and one digit, such as "Maple-Drift7-Copper-Lantern": easy to
 * remember and type, and it has the capital, small letter, number and symbol that sites ask for.
 */
export function memorable(list: readonly string[], { words, separator, maxLength }: MemorableOptions): Generated {
  let count = Math.min(MAX_WORDS, Math.max(MIN_WORDS, Math.round(words)));
  let pool: readonly string[] = list;
  if (maxLength !== null) {
    // Every word drawn from the same shorter list, so each result stays equally likely.
    const room = (n: number) => Math.floor((maxLength - 1 - separator.length * (n - 1)) / n);
    const fits = (n: number) => list.filter((w) => w.length <= room(n));
    pool = fits(count);
    while (pool.length < 500 && count > MIN_WORDS) pool = fits(--count);
    if (pool.length < 50) throw new RangeError('That limit is too short for words.');
  }
  const withDigit = randomInt(count);
  const parts = Array.from({ length: count }, (_, i) => {
    const w = pick(pool);
    return w[0].toUpperCase() + w.slice(1) + (i === withDigit ? randomInt(10) : '');
  });
  return { text: parts.join(separator), bits: count * Math.log2(pool.length) + Math.log2(count * 10) };
}

const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const DIGITS = '23456789';
/** Accepted almost everywhere: no quotes, slashes, spaces or brackets. */
const SYMBOLS = '!@#$%^&*-_=+?';

/** Random characters, without the look-alikes I, l, 1, O and 0. At least one of every kind. */
export function randomPassword(length: number, symbols: boolean): Generated {
  const kinds = [UPPER, LOWER, DIGITS, ...(symbols ? [SYMBOLS] : [])];
  const all = kinds.join('');
  const n = Math.min(64, Math.max(8, Math.round(length)));
  let text: string;
  do text = Array.from({ length: n }, () => pick(all)).join('');
  while (!kinds.every((k) => [...text].some((c) => k.includes(c))));
  // Results missing a kind are left out, so count only the ones that can come up.
  const missing = kinds.reduce((sum, k) => sum + ((all.length - k.length) / all.length) ** n, 0);
  return { text, bits: n * Math.log2(all.length) + Math.log2(Math.max(0.01, 1 - missing)) };
}

export function randomPin(length: number): Generated {
  const n = Math.min(12, Math.max(4, Math.round(length)));
  return { text: Array.from({ length: n }, () => randomInt(10)).join(''), bits: n * Math.log2(10) };
}
