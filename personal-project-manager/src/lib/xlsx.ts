/**
 * A small Excel (.xlsx) writer: several sheets, a bold frozen header, real dates and wrapped text.
 * Pure TypeScript, no network and no dependency. The matching reader is `xlsxRead.ts`.
 *
 * Text is always written as text, so a title such as "=1+1" can never run as a formula.
 */
export type Cell = string | number | boolean | null | { date: string };

export interface XlsxSheet {
  /** Up to 31 characters; Excel does not allow : \ / ? * [ ] in it. */
  name: string;
  columns: { header: string; width?: number }[];
  rows: Cell[][];
  /** Left out of the tabs in Excel. */
  hidden?: boolean;
}

/** The most text Excel keeps in one cell. */
export const MAX_CELL_TEXT = 32_767;

/** What a cell can hold: no control characters, and no more than Excel's limit. */
export const cellText = (s: string): string =>
  s
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .slice(0, MAX_CELL_TEXT)
    .toWellFormed();

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Excel reads "_x0041_" as an escaped character, so a literal one has its underscore escaped. */
const xmlText = (s: string) => esc(cellText(s).replace(/_(?=x[0-9A-Fa-f]{4}_)/g, '_x005F_'));

/** Days since 30 Dec 1899, the way Excel counts them. */
export const dateToSerial = (iso: string): number => Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86_400_000) + 25_569;

function columnName(i: number): string {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

const HEADER_STYLE = 1;
const DATE_STYLE = 2;
const TEXT_STYLE = 3;

function cellXml(c: Cell, ref: string, style = TEXT_STYLE): string {
  if (c === null || c === '') return '';
  if (typeof c === 'number') return Number.isFinite(c) ? `<c r="${ref}" s="${TEXT_STYLE}"><v>${c}</v></c>` : '';
  if (typeof c === 'boolean') return `<c r="${ref}" s="${TEXT_STYLE}" t="b"><v>${c ? 1 : 0}</v></c>`;
  if (typeof c === 'object') return `<c r="${ref}" s="${DATE_STYLE}"><v>${dateToSerial(c.date)}</v></c>`;
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xmlText(c)}</t></is></c>`;
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

function sheetXml(s: XlsxSheet, first: boolean): string {
  const out: string[] = [];
  const row = (cells: Cell[], n: number, style?: number) => out.push(`<row r="${n}">${cells.map((c, i) => cellXml(c, `${columnName(i)}${n}`, style)).join('')}</row>`);
  row(s.columns.map((c) => c.header), 1, HEADER_STYLE);
  s.rows.forEach((r, i) => row(r, i + 2));
  const last = `${columnName(Math.max(0, s.columns.length - 1))}${s.rows.length + 1}`;
  return (
    `${XML}<worksheet xmlns="${MAIN}"><dimension ref="A1:${last}"/>` +
    `<sheetViews><sheetView workbookViewId="0"${first ? ' tabSelected="1"' : ''}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    `<cols>${s.columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width ?? 16}" customWidth="1"/>`).join('')}</cols>` +
    `<sheetData>${out.join('')}</sheetData></worksheet>`
  );
}

const STYLES =
  `${XML}<styleSheet xmlns="${MAIN}"><numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd"/></numFmts>` +
  '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
  '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEDEDF9"/><bgColor indexed="64"/></patternFill></fill></fills>' +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4">' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
  '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>' +
  '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="left" vertical="top"/></xf>' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="left" vertical="top" wrapText="1"/></xf>' +
  '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Pack files into a zip without compression: simple, fast, and every spreadsheet app opens it. */
function zip(files: [name: string, text: string][]): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let at = 0;
  const record = (sig: number, size: number, crc: number, name: Uint8Array, offset: number | null) => {
    const head = offset === null ? 30 : 46;
    const b = new Uint8Array(head + name.length);
    const v = new DataView(b.buffer);
    v.setUint32(0, sig, true);
    // The central record starts with one extra field, "made by"; the rest is the same.
    const p = offset === null ? 4 : 6;
    v.setUint16(4, 20, true);
    v.setUint16(p, 20, true);
    v.setUint16(p + 2, 0x0800, true); // names are UTF-8
    v.setUint16(p + 8, 0x21, true); // 1 Jan 1980
    v.setUint32(p + 10, crc, true);
    v.setUint32(p + 14, size, true);
    v.setUint32(p + 18, size, true);
    v.setUint16(p + 22, name.length, true);
    if (offset !== null) v.setUint32(42, offset, true);
    b.set(name, head);
    return b;
  };
  for (const [name, text] of files) {
    const data = enc.encode(text);
    const n = enc.encode(name);
    const crc = crc32(data);
    central.push(record(0x02014b50, data.length, crc, n, at));
    const local = record(0x04034b50, data.length, crc, n, null);
    parts.push(local, data);
    at += local.length + data.length;
  }
  const size = central.reduce((a, b) => a + b.length, 0);
  const end = new Uint8Array(22);
  const v = new DataView(end.buffer);
  v.setUint32(0, 0x06054b50, true);
  v.setUint16(8, files.length, true);
  v.setUint16(10, files.length, true);
  v.setUint32(12, size, true);
  v.setUint32(16, at, true);
  const out = new Uint8Array(at + size + 22);
  let p = 0;
  for (const b of [...parts, ...central, end]) {
    out.set(b, p);
    p += b.length;
  }
  return out;
}

export function buildXlsx(sheets: XlsxSheet[]): Uint8Array<ArrayBuffer> {
  const n = sheets.map((_, i) => i + 1);
  return zip([
    [
      '[Content_Types].xml',
      `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${n.map((i) => `<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    ],
    ['_rels/.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    [
      'xl/workbook.xml',
      `${XML}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><bookViews><workbookView activeTab="0"/></bookViews><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name.slice(0, 31))}" sheetId="${i + 1}"${s.hidden ? ' state="hidden"' : ''} r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    ],
    [
      'xl/_rels/workbook.xml.rels',
      `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${n.map((i) => `<Relationship Id="rId${i}" Type="${REL}/worksheet" Target="worksheets/sheet${i}.xml"/>`).join('')}<Relationship Id="rId${n.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    ],
    ['xl/styles.xml', STYLES],
    ...sheets.map((s, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s, i === 0)]),
  ]);
}
