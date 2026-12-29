/** RFC 4180 CSV serialisation and parsing (quoted fields, embedded commas, quotes and newlines). */

/** Cells a spreadsheet would run as a formula (CWE-1236): =, +, -, @, tab or carriage return first. */
const FORMULA_START = /^[=+\-@\t\r]/;

/** Put before a CSV file's text: without it Excel misreads accents, dashes and other non-English letters. */
export const EXCEL_BOM = '\uFEFF';

export function toCSV(rows: Record<string, unknown>[], columns: string[]): string {
  const esc = (v: unknown): string => {
    let s = v === null || v === undefined ? '' : Array.isArray(v) ? v.join('; ') : String(v);
    // Text that would start a formula gets a leading apostrophe, so Excel and Sheets show it as text.
    // Real numbers (such as -2) are left alone.
    if (typeof v !== 'number' && FORMULA_START.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [columns.join(','), ...rows.map((r) => columns.map((c) => esc(r[c])).join(','))].join('\r\n');
}

/** Every cell exactly as written, without empty lines. Passwords need this: a space or an apostrophe can be part of one. */
export function parseCSVRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const src = text.replace(/^﻿/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((x) => x.trim() !== ''));
}

export function parseCSV(text: string): Record<string, string>[] {
  const nonEmpty = parseCSVRows(text);
  if (nonEmpty.length === 0) return [];
  const header = nonEmpty[0].map((h) => h.trim());
  // Undo the export's formula guard, so an exported file imports back unchanged.
  const unguard = (v: string) => (/^'[=+\-@\t\r]/.test(v) ? v.slice(1) : v);
  return nonEmpty.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, unguard((r[i] ?? '').trim())])));
}
