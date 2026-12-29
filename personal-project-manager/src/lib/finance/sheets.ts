/**
 * How payments are kept: one sealed record per account and month, packed, instead of one per payment.
 * A year of payments is then a few dozen kilobytes, and the copies in every backup stay small.
 */
import type { StoredSheet, Txn } from '@/types/finance';

/** One payment as a short list: id, day, text, amount, balance, category, key, created. */
type Packed = [string, number, string, number, number | null, string | null, string | null, string];

export const sheetKey = (t: Pick<Txn, 'account' | 'date'>): string => `${t.account}|${t.date.slice(0, 7)}`;

const toBase64 = (b: Uint8Array): string => {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromBase64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

const through = async (data: Uint8Array<ArrayBuffer>, by: CompressionStream | DecompressionStream): Promise<Uint8Array<ArrayBuffer>> => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(by)).arrayBuffer());

export async function packSheet(lines: Txn[]): Promise<Pick<StoredSheet, 'z' | 'lines'>> {
  const packed: Packed[] = lines.map((t) => [t.id, +t.date.slice(8), t.text, t.amount, t.balance, t.tag, t.key, t.createdAt]);
  const json = JSON.stringify(packed);
  // Very old browsers cannot compress: larger, but the same.
  return typeof CompressionStream === 'undefined' ? { lines: json } : { z: toBase64(await through(new TextEncoder().encode(json), new CompressionStream('deflate-raw'))) };
}

export async function unpackSheet(s: StoredSheet): Promise<Txn[]> {
  const json = s.lines ?? new TextDecoder().decode(await through(fromBase64(s.z ?? ''), new DecompressionStream('deflate-raw')));
  return (JSON.parse(json) as Packed[]).map(([id, day, text, amount, balance, tag, key, createdAt]) => ({ kind: 'txn', id, createdAt, account: s.account, date: `${s.month}-${String(day).padStart(2, '0')}`, text, amount, balance, tag, key: key ?? id }));
}
