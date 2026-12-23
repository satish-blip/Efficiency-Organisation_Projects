/**
 * Reads the values out of an Excel (.xlsx) file, also after Excel, Numbers, Google Sheets or
 * LibreOffice saved it again. Values only: formulas, styles, links and macros are never read.
 * Works offline with the browser's own decompression, and is the counterpart of `xlsx.ts`.
 */
export type ReadCell = string | number | boolean | null;
export interface ReadSheet {
  name: string;
  hidden: boolean;
  rows: ReadCell[][];
}

/** A handover with many attachments stays well under this; a file built to fill the memory does not. */
const MAX_UNPACKED = 400 * 1024 * 1024;
const MAX_COLUMNS = 200;

const broken = () => new Error('This Excel file is damaged or not a real .xlsx file.');

async function inflate(data: Uint8Array<ArrayBuffer>, budget: number): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') throw new Error('This browser is too old to open Excel files. Update it, or use the Sundial desktop app.');
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > budget) {
      await reader.cancel();
      throw new Error('This Excel file is too large to open.');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/** Open a zip: look files up by name and unpack only the ones asked for. */
function openZip(b: Uint8Array<ArrayBuffer>): (name: string) => Promise<string | null> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let end = b.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw broken();
  const entries = new Map<string, { method: number; size: number; at: number }>();
  const dec = new TextDecoder();
  let p = v.getUint32(end + 16, true);
  for (let i = v.getUint16(end + 10, true); i > 0; i--) {
    if (v.getUint32(p, true) !== 0x02014b50) throw broken();
    const nameLength = v.getUint16(p + 28, true);
    entries.set(dec.decode(b.subarray(p + 46, p + 46 + nameLength)), { method: v.getUint16(p + 10, true), size: v.getUint32(p + 20, true), at: v.getUint32(p + 42, true) });
    p += 46 + nameLength + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  let budget = MAX_UNPACKED;
  return async (name) => {
    const e = entries.get(name);
    if (!e) return null;
    const start = e.at + 30 + v.getUint16(e.at + 26, true) + v.getUint16(e.at + 28, true);
    const raw = b.subarray(start, start + e.size);
    if (e.method !== 0 && e.method !== 8) throw broken();
    const data = e.method === 0 ? raw : await inflate(raw, budget);
    budget -= data.length;
    if (budget < 0) throw new Error('This Excel file is too large to open.');
    return dec.decode(data);
  };
}

const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescapeXml = (s: string): string =>
  s.includes('&')
    ? s.replace(/&(?:#x([0-9a-fA-F]{1,6})|#(\d{1,7})|(amp|lt|gt|quot|apos));/g, (m, hex: string, dec: string, name: string) => {
        if (name) return ENTITY[name];
        const code = hex ? parseInt(hex, 16) : Number(dec);
        return code <= 0x10ffff ? String.fromCodePoint(code) : m;
      })
    : s;
/** Undo Excel's own "_x000D_" escapes. */
const unescapeCell = (s: string): string => (s.includes('_x') ? s.replace(/_x([0-9A-Fa-f]{4})_/g, (_m, h: string) => String.fromCharCode(parseInt(h, 16))) : s);

const attr = (tag: string, name: string): string | null => {
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(tag);
  return m ? unescapeXml(m[1] ?? m[2]) : null;
};

/** All the text in a cell or shared string, without phonetic hints. */
function textOf(xml: string): string {
  const clean = xml.includes('rPh') ? xml.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, '') : xml;
  let out = '';
  for (const m of clean.matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)) out += m[1];
  return unescapeCell(unescapeXml(out)).replace(/\r\n?/g, '\n');
}

function columnIndex(ref: string | null): number | null {
  const letters = ref && /^[A-Z]{1,3}/.exec(ref)?.[0];
  if (!letters) return null;
  let n = 0;
  for (const ch of letters) n = n * 26 + ch.charCodeAt(0) - 64;
  return n - 1;
}

function readRows(xml: string, shared: string[]): ReadCell[][] {
  const rows: ReadCell[][] = [];
  for (const r of xml.matchAll(/<(?:\w+:)?row\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
    const row: ReadCell[] = [];
    let next = 0;
    for (const c of (r[1] ?? '').matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const i = columnIndex(attr(c[1], 'r')) ?? next;
      next = i + 1;
      if (i >= MAX_COLUMNS || c[2] === undefined) continue;
      const type = attr(c[1], 't');
      const raw = /<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/.exec(c[2])?.[1];
      let value: ReadCell = null;
      if (type === 'inlineStr') value = textOf(c[2]);
      else if (raw === undefined) value = null;
      else if (type === 's') value = shared[Number(raw)] ?? null;
      else if (type === 'b') value = raw.trim() === '1';
      else if (type === 'str' || type === 'd') value = unescapeCell(unescapeXml(raw)).replace(/\r\n?/g, '\n');
      else if (type !== 'e') value = Number.isFinite(Number(raw)) ? Number(raw) : null;
      while (row.length < i) row.push(null);
      row[i] = value;
    }
    rows.push(row);
  }
  return rows;
}

/** True when a file starts like a zip, which every .xlsx is. */
export const looksLikeZip = (b: Uint8Array): boolean => b[0] === 0x50 && b[1] === 0x4b;

export async function readXlsx(input: Uint8Array<ArrayBuffer>): Promise<ReadSheet[]> {
  if (!looksLikeZip(input)) throw broken();
  try {
    const file = openZip(input);
    const root = (await file('_rels/.rels')) ?? '';
    const main = [...root.matchAll(/<(?:\w+:)?Relationship\b[^>]*>/g)].find((m) => attr(m[0], 'Type')?.endsWith('/officeDocument'));
    const path = (main && attr(main[0], 'Target')?.replace(/^\//, '')) || 'xl/workbook.xml';
    const dir = path.slice(0, path.lastIndexOf('/') + 1);
    const workbook = await file(path);
    if (!workbook) throw broken();
    const rels = (await file(`${dir}_rels/${path.slice(dir.length)}.rels`)) ?? '';
    const target = new Map<string, string>();
    let strings = `${dir}sharedStrings.xml`;
    for (const m of rels.matchAll(/<(?:\w+:)?Relationship\b[^>]*>/g)) {
      const to = attr(m[0], 'Target') ?? '';
      const full = to.startsWith('/') ? to.slice(1) : dir + to;
      target.set(attr(m[0], 'Id') ?? '', full);
      if (attr(m[0], 'Type')?.endsWith('/sharedStrings')) strings = full;
    }
    const shared = [...((await file(strings)) ?? '').matchAll(/<(?:\w+:)?si\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?si>)/g)].map((m) => textOf(m[1] ?? ''));
    const out: ReadSheet[] = [];
    for (const m of workbook.matchAll(/<(?:\w+:)?sheet\b[^>]*>/g)) {
      const xml = await file(target.get(attr(m[0], '\\w+:id') ?? '') ?? '');
      if (xml === null) continue;
      out.push({ name: attr(m[0], 'name') ?? '', hidden: (attr(m[0], 'state') ?? 'visible') !== 'visible', rows: readRows(xml, shared) });
    }
    return out;
  } catch (e) {
    // Reading past the end of a cut-off file.
    if (e instanceof RangeError || e instanceof TypeError) throw broken();
    throw e;
  }
}
