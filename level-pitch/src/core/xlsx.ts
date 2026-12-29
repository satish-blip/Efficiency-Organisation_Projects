/** A small .xlsx writer: stored zip, inline strings, real formulas with cached values. No dependencies. */
export type Style = 'title' | 'head' | 'note' | 'input' | 'num' | 'pct' | 'int' | 'key';
export type Cell = null | string | number | { f: string; v: number | string; s?: Style } | { v: number | string; s: Style };
export interface Sheet { name: string; widths: number[]; rows: Cell[][] }

const STYLES: Style[] = ['title', 'head', 'note', 'input', 'num', 'pct', 'int', 'key'];

function clean(s: string): string {
  let out = '';
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (c < 32 && c !== 9 && c !== 10 && c !== 13) continue;
    if (c === 0xfffe || c === 0xffff || (c >= 0xd800 && c <= 0xdfff)) continue;
    out += ch;
  }
  return out;
}
const esc = (s: string) => clean(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

export function col(i: number): string {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
/** Zero-based row and column to an A1 reference. */
export const ref = (r: number, c: number, abs = false): string => (abs ? '$' + col(c) + '$' + (r + 1) : col(c) + (r + 1));

const text = (at: string, s: string, v: string) => `<c r="${at}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;

function cellXml(c: Cell, r: number, k: number, cache: boolean): string {
  if (c === null || c === '') return '';
  const at = ref(r, k);
  if (typeof c === 'string') return text(at, '', c);
  if (typeof c === 'number') return Number.isFinite(c) ? `<c r="${at}"><v>${c}</v></c>` : '';
  const s = c.s ? ` s="${STYLES.indexOf(c.s) + 1}"` : '';
  if ('f' in c) {
    if (!cache) return `<c r="${at}"${s}><f>${esc(c.f)}</f></c>`;
    if (typeof c.v === 'string') return `<c r="${at}"${s} t="str"><f>${esc(c.f)}</f><v>${esc(c.v)}</v></c>`;
    return `<c r="${at}"${s}><f>${esc(c.f)}</f>${Number.isFinite(c.v) ? `<v>${c.v}</v>` : ''}</c>`;
  }
  return typeof c.v === 'string' ? text(at, s, c.v) : `<c r="${at}"${s}><v>${c.v}</v></c>`;
}

const font = (x: string) => `<font>${x}<name val="Calibri"/></font>`;
const FONTS = [
  '<sz val="11"/>', '<b/><sz val="16"/><color rgb="FF111E2D"/>', '<b/><sz val="11"/><color rgb="FF111E2D"/>',
  '<i/><sz val="10"/><color rgb="FF3E4C59"/>', '<sz val="11"/><color rgb="FF0033CC"/>', '<b/><sz val="11"/><color rgb="FF6E1E2B"/>',
];
const XFS = [
  '<xf/>',
  '<xf fontId="1" applyFont="1"/>',
  '<xf fontId="2" borderId="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="bottom" wrapText="1"/></xf>',
  '<xf fontId="3" applyFont="1"/>',
  '<xf fontId="4" fillId="2" applyFont="1" applyFill="1"/>',
  '<xf numFmtId="170" applyNumberFormat="1"/>',
  '<xf numFmtId="10" applyNumberFormat="1"/>',
  '<xf numFmtId="3" applyNumberFormat="1"/>',
  '<xf numFmtId="170" fontId="5" fillId="2" applyNumberFormat="1" applyFont="1" applyFill="1"/>',
];
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const NS = 'http://schemas.openxmlformats.org';
const stylesXml =
  `${HEAD}<styleSheet xmlns="${NS}/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="170" formatCode="#,##0.0000"/></numFmts>` +
  `<fonts count="${FONTS.length}">${FONTS.map(font).join('')}</fonts>` +
  '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF2ECE1"/></patternFill></fill></fills>' +
  '<borders count="2"><border/><border><left/><right/><top/><bottom style="thin"><color rgb="FF111E2D"/></bottom><diagonal/></border></borders>' +
  `<cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="${XFS.length}">${XFS.join('')}</cellXfs></styleSheet>`;

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function zip(files: [string, string][]): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const dir: Uint8Array[] = [];
  let at = 0;
  const header = (name: Uint8Array, size: number, crc: number, offset: number | null) => {
    const central = offset !== null;
    const b = new Uint8Array((central ? 46 : 30) + name.length);
    const v = new DataView(b.buffer);
    let p = 0;
    const u16 = (x: number) => { v.setUint16(p, x, true); p += 2; };
    const u32 = (x: number) => { v.setUint32(p, x, true); p += 4; };
    u32(central ? 0x02014b50 : 0x04034b50);
    if (central) u16(20);
    u16(20); u16(0x0800); u16(0); u16(0); u16(0x5c21); u32(crc); u32(size); u32(size); u16(name.length); u16(0);
    if (central) { u16(0); u16(0); u16(0); u32(0); u32(offset); }
    b.set(name, p);
    return b;
  };
  for (const [n, s] of files) {
    const name = enc.encode(n);
    const data = enc.encode(s);
    const crc = crc32(data);
    const h = header(name, data.length, crc, null);
    dir.push(header(name, data.length, crc, at));
    parts.push(h, data);
    at += h.length + data.length;
  }
  const size = dir.reduce((s, d) => s + d.length, 0);
  const end = new Uint8Array(22);
  const v = new DataView(end.buffer);
  v.setUint32(0, 0x06054b50, true);
  v.setUint16(8, files.length, true);
  v.setUint16(10, files.length, true);
  v.setUint32(12, size, true);
  v.setUint32(16, at, true);
  const out = new Uint8Array(at + size + 22);
  let p = 0;
  for (const b of [...parts, ...dir, end]) { out.set(b, p); p += b.length; }
  return out;
}

/** With `cache` off, formula cells carry no value, so a reader must calculate them. The tests rely on that. */
export function workbook(sheets: Sheet[], cache = true): Uint8Array<ArrayBuffer> {
  const REL = `${NS}/officeDocument/2006/relationships`;
  const CT = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const sheetXml = (s: Sheet) =>
    `${HEAD}<worksheet xmlns="${NS}/spreadsheetml/2006/main"><sheetViews><sheetView showGridLines="0" workbookViewId="0"/></sheetViews>` +
    `<cols>${s.widths.map((w, k) => `<col min="${k + 1}" max="${k + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` +
    `<sheetData>${s.rows.map((r, y) => `<row r="${y + 1}">${r.map((c, x) => cellXml(c, y, x, cache)).join('')}</row>`).join('')}</sheetData></worksheet>`;
  return zip([
    ['[Content_Types].xml',
      `${HEAD}<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${CT}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${CT}.styles+xml"/>` +
      sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${CT}.worksheet+xml"/>`).join('') + '</Types>'],
    ['_rels/.rels', `${HEAD}<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${HEAD}<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${REL}"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${HEAD}<Relationships xmlns="${NS}/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', stylesXml],
    ...sheets.map((s, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)]),
  ]);
}
