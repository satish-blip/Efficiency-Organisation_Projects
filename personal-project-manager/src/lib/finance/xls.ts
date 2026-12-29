/**
 * Reads the values out of an old Excel (.xls) file, which many banks still send. Values only:
 * formulas, macros and styles are never read. It reads the "compound file" container, finds the
 * workbook inside it and walks its records. The counterpart for .xlsx is `lib/xlsxRead.ts`.
 */
import type { ReadCell, ReadSheet } from '@/lib/xlsxRead';

const broken = () => new Error('This Excel file is damaged or not a real .xls file.');
export const LOCKED = 'This file is locked with a password. Open it, save a copy without the password, and import that copy.';

/** True when a file starts like a compound file: an old .xls, or a password-protected .xlsx. */
export const looksLikeOle = (b: Uint8Array): boolean => b.length > 512 && b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0;

const END = 0xfffffffa; // this and above are markers, not sectors
const MAX_ROWS = 65_536;
const MAX_COLUMNS = 256;

/** The streams of a compound file, by name. */
function openContainer(b: Uint8Array): (name: string) => Uint8Array | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const size = 1 << v.getUint16(30, true);
  const miniSize = 1 << v.getUint16(32, true);
  if (size < 512 || size > 4096 || miniSize !== 64) throw broken();
  const perSector = size / 4;
  const at = (s: number) => (s + 1) * size;
  const most = Math.ceil(b.length / size) + 1;

  const fatSectors: number[] = [];
  for (let i = 0; i < 109; i++) {
    const s = v.getUint32(76 + i * 4, true);
    if (s < END) fatSectors.push(s);
  }
  let next = v.getUint32(68, true);
  for (let guard = 0; next < END && guard < most; guard++) {
    for (let i = 0; i < perSector - 1; i++) {
      const s = v.getUint32(at(next) + i * 4, true);
      if (s < END) fatSectors.push(s);
    }
    next = v.getUint32(at(next) + (perSector - 1) * 4, true);
  }
  const fat = (s: number): number => {
    const table = fatSectors[Math.floor(s / perSector)];
    return table === undefined ? END : v.getUint32(at(table) + (s % perSector) * 4, true);
  };
  const chain = (start: number): Uint8Array => {
    const parts: Uint8Array[] = [];
    for (let s = start; s < END; s = fat(s)) {
      if (parts.length > most) throw broken();
      parts.push(b.subarray(at(s), at(s) + size));
    }
    return join(parts);
  };

  const dir = chain(v.getUint32(48, true));
  const d = new DataView(dir.buffer, dir.byteOffset, dir.byteLength);
  const entries: { name: string; type: number; start: number; size: number }[] = [];
  for (let p = 0; p + 128 <= dir.length; p += 128) {
    const len = Math.min(64, d.getUint16(p + 64, true));
    let name = '';
    for (let i = 0; i + 2 < len; i += 2) name += String.fromCharCode(d.getUint16(p + i, true));
    entries.push({ name, type: dir[p + 66], start: d.getUint32(p + 116, true), size: d.getUint32(p + 120, true) });
  }
  const root = entries.find((e) => e.type === 5);
  const cutoff = v.getUint32(56, true);
  let mini: Uint8Array | null = null;
  let miniFat: DataView | null = null;

  return (name) => {
    const e = entries.find((x) => x.type === 2 && x.name.toLowerCase() === name.toLowerCase());
    if (!e) return null;
    if (e.size >= cutoff || !root) return chain(e.start).subarray(0, e.size);
    mini ??= chain(root.start);
    if (!miniFat) {
      const t = chain(v.getUint32(60, true));
      miniFat = new DataView(t.buffer, t.byteOffset, t.byteLength);
    }
    const parts: Uint8Array[] = [];
    for (let s = e.start; s < END && s * 4 + 4 <= miniFat.byteLength; s = miniFat.getUint32(s * 4, true)) {
      if (parts.length * miniSize > e.size + miniSize) throw broken();
      parts.push(mini.subarray(s * miniSize, (s + 1) * miniSize));
    }
    return join(parts).subarray(0, e.size);
  };
}

function join(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

const latin = new TextDecoder('windows-1252');

/** Reads the shared strings, which may be cut anywhere by a "continue" record. */
class StringReader {
  private part = 0;
  private pos = 0;
  private parts: Uint8Array[];
  constructor(parts: Uint8Array[]) {
    this.parts = parts;
  }
  private settle(): void {
    while (this.part < this.parts.length && this.pos >= this.parts[this.part].length) {
      this.part++;
      this.pos = 0;
    }
  }
  get done(): boolean {
    this.settle();
    return this.part >= this.parts.length;
  }
  byte(): number {
    this.settle();
    const p = this.parts[this.part];
    if (!p) throw broken();
    return p[this.pos++];
  }
  u16(): number {
    return this.byte() | (this.byte() << 8);
  }
  u32(): number {
    return (this.u16() | (this.u16() << 16)) >>> 0;
  }
  skip(n: number): void {
    while (n > 0 && !this.done) {
      const take = Math.min(n, this.parts[this.part].length - this.pos);
      this.pos += take;
      n -= take;
    }
  }
  string(): string {
    const count = this.u16();
    let flags = this.byte();
    const runs = flags & 8 ? this.u16() : 0;
    const extra = flags & 4 ? this.u32() : 0;
    let out = '';
    for (let i = 0; i < count; i++) {
      if (this.part < this.parts.length && this.pos >= this.parts[this.part].length) {
        // The text goes on in the next record, which starts by saying how it is written.
        this.settle();
        flags = this.byte();
      }
      out += String.fromCharCode(flags & 1 ? this.u16() : this.byte());
    }
    this.skip(runs * 4 + extra);
    return out;
  }
}

/** Excel's short form of a number: 30 bits, perhaps divided by 100. */
function rk(n: number): number {
  let x: number;
  if (n & 2) x = n >> 2;
  else {
    const v = new DataView(new ArrayBuffer(8));
    v.setInt32(4, n & ~3, true);
    x = v.getFloat64(0, true);
  }
  return n & 1 ? x / 100 : x;
}

export function readXls(input: Uint8Array): ReadSheet[] {
  if (!looksLikeOle(input)) throw broken();
  try {
    const stream = openContainer(input);
    if (stream('EncryptedPackage')) throw new Error(LOCKED);
    const book = stream('Workbook') ?? stream('Book');
    if (!book) throw broken();
    return readBook(book);
  } catch (e) {
    if (e instanceof RangeError || e instanceof TypeError) throw broken();
    throw e;
  }
}

function readBook(b: Uint8Array): ReadSheet[] {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let shared: string[] = [];
  let wide = true; // Excel 97 and later
  const sheets: { name: string; hidden: boolean; at: number }[] = [];

  /** A short text: length, then (from Excel 97) a byte saying one or two bytes a letter. */
  const text = (p: number, count: number): string => {
    if (!wide) return latin.decode(b.subarray(p, p + count));
    let out = '';
    const two = b[p] & 1;
    for (let i = 0; i < count; i++) out += String.fromCharCode(two ? v.getUint16(p + 1 + i * 2, true) : b[p + 1 + i]);
    return out;
  };

  /** Walk the records from `p` until the end of this part. */
  const walk = (start: number, on: (type: number, p: number, len: number) => void) => {
    let depth = 0;
    for (let p = start; p + 4 <= b.length; ) {
      const type = v.getUint16(p, true);
      const len = v.getUint16(p + 2, true);
      if (type === 0x0809) depth++;
      on(type, p + 4, len);
      p += 4 + len;
      if (type === 0x000a && --depth <= 0) break;
    }
  };

  walk(0, (type, p, len) => {
    if (type === 0x0809 && len >= 2) wide = v.getUint16(p, true) >= 0x0600;
    else if (type === 0x002f) throw new Error(LOCKED);
    else if (type === 0x0085) sheets.push({ at: v.getUint32(p, true), hidden: (b[p + 4] & 3) !== 0, name: text(p + 7, b[p + 6]) });
    else if (type === 0x00fc) {
      const parts = [b.subarray(p, p + len)];
      for (let q = p + len; q + 4 <= b.length && v.getUint16(q, true) === 0x003c; q += 4 + v.getUint16(q + 2, true)) parts.push(b.subarray(q + 4, q + 4 + v.getUint16(q + 2, true)));
      const r = new StringReader(parts);
      r.skip(4);
      const count = r.u32();
      shared = [];
      while (shared.length < count && !r.done) shared.push(r.string());
    }
  });

  return sheets.map((s) => {
    const rows: ReadCell[][] = [];
    const put = (row: number, col: number, value: ReadCell) => {
      if (row >= MAX_ROWS || col >= MAX_COLUMNS) return;
      while (rows.length <= row) rows.push([]);
      const r = rows[row];
      while (r.length < col) r.push(null);
      r[col] = value;
    };
    let formula: [number, number] | null = null;
    walk(s.at, (type, p, len) => {
      const row = len >= 4 ? v.getUint16(p, true) : 0;
      const col = len >= 4 ? v.getUint16(p + 2, true) : 0;
      if (type === 0x0203) put(row, col, v.getFloat64(p + 6, true));
      else if (type === 0x027e) put(row, col, rk(v.getInt32(p + 6, true)));
      else if (type === 0x00bd) for (let i = 0; 4 + i * 6 + 8 <= len; i++) put(row, col + i, rk(v.getInt32(p + 6 + i * 6, true)));
      else if (type === 0x00fd) put(row, col, shared[v.getUint32(p + 6, true)] ?? null);
      else if (type === 0x0204 || type === 0x00d6) put(row, col, text(p + 8, v.getUint16(p + 6, true)));
      else if (type === 0x0205 && b[p + 7] === 0) put(row, col, b[p + 6] === 1);
      else if (type === 0x0006) {
        // The last result: a number, or a text that follows in its own record.
        if (v.getUint16(p + 12, true) !== 0xffff) put(row, col, v.getFloat64(p + 6, true));
        else formula = b[p + 6] === 0 ? [row, col] : null;
      } else if (type === 0x0207 && formula) {
        put(formula[0], formula[1], text(p + 2, v.getUint16(p, true)));
        formula = null;
      }
    });
    return { name: s.name, hidden: s.hidden, rows };
  });
}
