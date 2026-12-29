/**
 * Turns a bank or card statement into transactions. Reads .xls, .xlsx, .csv and other text files, and
 * the web pages some banks save as ".xls". Finds the columns by their headings, whichever bank wrote
 * them; when it cannot, the person points at them once.
 */
import type { ReadCell } from '@/lib/xlsxRead';
import { looksLikeZip, readXlsx } from '@/lib/xlsxRead';
import { looksLikeOle, readXls } from './xls';

export type Grid = ReadCell[][];

/** Bigger than any statement; keeps a wrong file from freezing the page. */
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

/* ------------------------------------------------------------------ files to rows */

function decode(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(b);
  } catch {
    return new TextDecoder('windows-1252').decode(b);
  }
}

/** Split text into rows and fields, with quotes. */
export function splitText(src: string, by: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const endRow = () => {
    row.push(field);
    rows.push(row);
    row = [];
    field = '';
  };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (src[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && field.trim() === '') {
      quoted = true;
      field = '';
    } else if (c === by) {
      row.push(field);
      field = '';
    } else if (c === '\n') endRow();
    else if (c !== '\r') field += c;
  }
  if (field !== '' || row.length) endRow();
  return rows.map((r) => r.map((x) => x.trim()));
}

/** The separator that finds a statement, or failing that the one giving the most even columns. */
function textGrid(text: string): Grid {
  const src = text.replace(/^\uFEFF/, '');
  let best: Grid = [];
  let score = -1;
  for (const by of [',', '\t', ';', '|', '~']) {
    const g = splitText(src, by);
    if (findColumns(g)) return g;
    const n = g.filter((r) => r.length >= 3).length;
    if (n > score) [best, score] = [g, n];
  }
  return best;
}

/** Rows of the tables in a web page. Parsed without running or loading anything in it. */
function htmlGrid(text: string): Grid {
  if (typeof DOMParser === 'undefined') return [];
  const doc = new DOMParser().parseFromString(text, 'text/html');
  return [...doc.querySelectorAll('tr')].map((tr) => [...tr.children].map((c) => (c.textContent ?? '').replace(/\s+/g, ' ').trim()));
}

/** Every sheet that has something in it. */
export async function readGrids(bytes: Uint8Array<ArrayBuffer>): Promise<Grid[]> {
  if (bytes.length > MAX_FILE_BYTES) throw new Error('This file is too large to be a statement.');
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) throw new Error('PDF statements cannot be read. Download the same statement from your bank as Excel or CSV.');
  const sheets = looksLikeOle(bytes) ? readXls(bytes) : looksLikeZip(bytes) ? await readXlsx(bytes) : null;
  if (sheets) return sheets.filter((s) => !s.hidden && s.rows.some((r) => r.length)).map((s) => s.rows);
  const text = decode(bytes);
  const grid = /^\s*(<!doctype html|<html|<table|<\?xml|<head|<style|<meta)/i.test(text) ? htmlGrid(text) : textGrid(text);
  return grid.some((r) => r.length > 1) ? [grid] : [];
}

/* ------------------------------------------------------------------ columns */

export type Field = 'date' | 'text' | 'out' | 'in' | 'amount' | 'type' | 'balance' | 'ref' | 'category';
export interface Columns {
  /** The heading row; transactions follow it. -1 when there is none. */
  row: number;
  at: Partial<Record<Field, number>>;
}

/** Headings for each column, the surest first. */
const HEADINGS: Record<Field, RegExp[]> = {
  date: [/^(txn|tran|transaction|trans)\.? ?date/, /^date$/, /^(posting|posted|booking|completed|started) ?date/, /^date\b/, /^value (date|dt)/, /date/],
  text: [/^(narration|description|particulars|transaction remarks|transaction details)/, /(narration|description|particulars|remarks)/, /^(details|payee|merchant|memo|name|counter ?party|reference)$/, /details/],
  out: [/withdraw/, /^(debit|debits|dr\.?|dr amount|debit amount)\b/, /(paid|money) out/, /debit/],
  in: [/deposit/, /^(credit|credits|cr\.?|cr amount|credit amount)\b/, /(paid|money) in/, /credit/],
  amount: [/^(amount|transaction amount|amt|value)\b/, /amount/],
  type: [/^(dr ?\/ ?cr|cr ?\/ ?dr|debit ?\/ ?credit|dr\|cr)/, /^type$/],
  balance: [/balance/, /^bal\.?$/],
  ref: [/(chq|cheque|ref|utr)/],
  category: [/^(category|tag|label)$/],
};
const ORDER: Field[] = ['date', 'type', 'category', 'balance', 'ref', 'text', 'out', 'in', 'amount'];

const word = (c: ReadCell | undefined): string => (typeof c === 'string' ? c.replace(/\s+/g, ' ').trim().toLowerCase() : '');

function columnsOf(row: ReadCell[]): Columns['at'] {
  const at: Columns['at'] = {};
  const used = new Set<number>();
  for (const f of ORDER) {
    outer: for (const re of HEADINGS[f]) {
      for (let j = 0; j < row.length; j++) {
        const w = word(row[j]);
        if (!w || w.length > 60 || used.has(j) || !re.test(w)) continue;
        at[f] = j;
        used.add(j);
        break outer;
      }
    }
  }
  return at;
}

export const usable = (at: Columns['at']): boolean => at.date !== undefined && at.text !== undefined && (at.out !== undefined || at.in !== undefined || at.amount !== undefined);

/** The heading row and what each column holds, or null when no row looks like one. */
export function findColumns(g: Grid): Columns | null {
  for (let i = 0; i < Math.min(g.length, 80); i++) {
    const at = columnsOf(g[i]);
    if (usable(at)) return { row: i, at };
  }
  return null;
}

/* ------------------------------------------------------------------ dates and amounts */

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n: number) => String(n).padStart(2, '0');
function iso(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000;
  if (y < 1980 || y > 2100 || m < 1 || m > 12 || d < 1 || d > new Date(y, m, 0).getDate()) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

export type DayFirst = 'dmy' | 'mdy';

export function readDate(v: ReadCell | undefined, order: DayFirst): string | null {
  if (typeof v === 'number') {
    // Excel counts days from 30 Dec 1899.
    if (v < 29_000 || v > 74_000) return null;
    const d = new Date(Math.floor(v - 25_569) * 86_400_000);
    return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4}|\d{2})(?!\d)/.exec(s);
  if (m) return order === 'dmy' ? iso(+m[3], +m[2], +m[1]) : iso(+m[3], +m[1], +m[2]);
  m = /^(\d{1,2})(?:st|nd|rd|th)?[-/. ]*([a-z]{3})[a-z]*[-/., ]*(\d{4}|\d{2})(?!\d)/.exec(s);
  if (m && MONTHS[m[2]]) return iso(+m[3], MONTHS[m[2]], +m[1]);
  m = /^([a-z]{3})[a-z]*\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})/.exec(s);
  if (m && MONTHS[m[1]]) return iso(+m[3], MONTHS[m[1]], +m[2]);
  return null;
}

/** Whether 03/04 is 3 April or 4 March, from the other dates in the column. */
export function dateOrder(g: Grid, c: Columns): { order: DayFirst; sure: boolean } {
  let numeric = false;
  for (const r of g.slice(c.row + 1)) {
    const m = /^\s*(\d{1,2})[-/. ](\d{1,2})[-/. ]\d{2,4}/.exec(String(r[c.at.date!] ?? ''));
    if (!m) continue;
    numeric = true;
    if (+m[1] > 12) return { order: 'dmy', sure: true };
    if (+m[2] > 12) return { order: 'mdy', sure: true };
  }
  return { order: 'dmy', sure: !numeric };
}

/** "1,23,456.78", "1.234,56", "(50.00)", "₹ 20 Dr", "-5" as a number; null when it is not one. */
export function readAmount(v: ReadCell | undefined): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  let s = v.trim().replace(/[−–]/g, '-');
  if (!/\d/.test(s)) return null;
  const minus = /^\(.*\)$/.test(s) || /^[^\d]*-/.test(s) || /-$/.test(s) || /\bdr\.?$/i.test(s) || /\ddr\.?$/i.test(s);
  s = s.replace(/(rs|inr)\.?/gi, '').replace(/[^\d.,]/g, '').replace(/^[.,]+|[.,]+$/g, '');
  const comma = s.lastIndexOf(',');
  const dot = s.lastIndexOf('.');
  // The last mark is the decimal one when it is the only one of its kind and two digits or fewer follow.
  if (comma > dot && s.indexOf(',') === comma && s.length - comma <= 3) s = s.replace(/\./g, '').replace(',', '.');
  else if (dot >= 0 && s.indexOf('.') !== dot) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  const n = Number(s);
  return s && Number.isFinite(n) ? (minus ? -n : n) : null;
}

/* ------------------------------------------------------------------ rows to transactions */

export interface StatementLine {
  date: string;
  text: string;
  /** In is positive, out is negative. */
  amount: number;
  balance: number | null;
  key: string;
  /** What a Category column says, if the file has one. */
  category: string | null;
}

export interface Statement {
  lines: StatementLine[];
  from: string;
  to: string;
  /** Rows with a date that could not be used, such as an unreadable amount. */
  skipped: number;
  /** The balance after the last line. */
  closing: number | null;
  /** Every balance follows from the one before it: true, false, or null without a balance column. */
  adds: boolean | null;
  /** Whose account it is, when the heading says so. */
  holders: string[];
}

export interface ReadOptions {
  order: DayFirst;
  /** Turn money in and money out around. */
  swap?: boolean;
  /** A card statement: a plain positive amount is something bought. */
  card?: boolean;
}

const cents = (n: number) => Math.round(n * 100);

function mostlyMinus(g: Grid, c: Columns, col: number | undefined): boolean {
  if (col === undefined) return false;
  let n = 0;
  for (const r of g.slice(c.row + 1)) n += Math.sign(readAmount(r[col]) ?? 0);
  return n < 0;
}

/** The names of the people the account belongs to, from the lines above the table. */
export function holdersOf(g: Grid, c: Columns): string[] {
  const names = new Set<string>();
  for (const r of g.slice(0, Math.max(0, c.row)))
    for (let j = 0; j < r.length; j++) {
      const cell = r[j];
      if (typeof cell !== 'string') continue;
      const s = cell.replace(/\s+/g, ' ').trim();
      const title = /^(?:mr|mrs|ms|miss|dr|shri|smt)\.? +(.+)$/i.exec(s)?.[1];
      const said = /^(?:account holder(?:'?s)?(?: name)?|a\/c holder|(?:account|customer) name|name) ?[:-]? ?(.*)$/i.exec(s);
      const name = title ?? (said ? said[1] || (typeof r[j + 1] === 'string' ? (r[j + 1] as string) : '') : '');
      const clean = name.replace(/^(?:mr|mrs|ms|miss|dr|shri|smt)\.? +/i, '').replace(/\s+/g, ' ').trim().toUpperCase();
      if (/^[A-Z][A-Z.' ]{4,60}$/.test(clean) && clean.includes(' ')) names.add(clean);
    }
  return [...names].slice(0, 4);
}

export function readStatement(g: Grid, c: Columns, o: ReadOptions): Statement {
  const { at } = c;
  const lines: StatementLine[] = [];
  let skipped = 0;
  const single = at.out === undefined && at.in === undefined;
  // Some banks write every withdrawal with a minus. Where most have none, a minus is one that was taken back.
  const minus = { out: mostlyMinus(g, c, at.out), in: mostlyMinus(g, c, at.in) };
  for (const r of g.slice(c.row + 1)) {
    const date = readDate(r[at.date!], o.order);
    if (!date) {
      // Some banks wrap a long text onto a row of its own.
      const more = at.text !== undefined ? r[at.text] : null;
      const alone = typeof more === 'string' && more.trim() && r.every((x, j) => j === at.text || x === null || x === '');
      if (alone && lines.length && lines[lines.length - 1].text.length < 200 && !/^[*\-=_\s]+$/.test(more) && !/total|statement|generated|page \d/i.test(more)) lines[lines.length - 1].text += ` ${more.trim()}`;
      continue;
    }
    let amount: number | null = null;
    if (single) {
      const raw = at.amount === undefined ? null : r[at.amount];
      amount = readAmount(raw);
      const kind = at.type === undefined ? '' : word(r[at.type]);
      if (amount !== null) {
        if (/^(d|dr|debit|withdrawal|out)\b/.test(kind)) amount = -Math.abs(amount);
        else if (/^(c|cr|credit|deposit|in)\b/.test(kind)) amount = Math.abs(amount);
        else if (typeof raw === 'string' && /cr\.?$/i.test(raw.trim())) amount = Math.abs(amount);
        else if (o.card && !(typeof raw === 'string' && /dr\.?$/i.test(raw.trim()))) amount = -amount;
      }
    } else {
      const out = at.out === undefined ? null : readAmount(r[at.out]);
      const into = at.in === undefined ? null : readAmount(r[at.in]);
      if (out || into) amount = (minus.in ? -(into ?? 0) : (into ?? 0)) - (minus.out ? -(out ?? 0) : (out ?? 0));
    }
    if (!amount) {
      if (r.some((x) => typeof x === 'string' && x.length > 2)) skipped++;
      continue;
    }
    const balance = at.balance === undefined ? null : readAmount(r[at.balance]);
    lines.push({
      date,
      text: String(r[at.text!] ?? '').replace(/\s+/g, ' ').trim() || 'No description',
      amount: cents(o.swap ? -amount : amount) / 100,
      balance,
      key: '',
      category: at.category === undefined ? null : String(r[at.category] ?? '').trim() || null,
    });
  }
  // Newest first in the file: turn it around, so the balances run forwards.
  if (lines.length > 1 && lines[0].date > lines[lines.length - 1].date) lines.reverse();

  const seen = new Map<string, number>();
  for (const l of lines) {
    const base = [l.date, cents(l.amount), l.text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 80), l.balance === null ? '' : cents(l.balance)].join('|');
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    l.key = n > 1 ? `${base}|${n}` : base;
  }

  let adds: boolean | null = null;
  const withBalance = lines.filter((l) => l.balance !== null);
  if (withBalance.length > 1) {
    adds = lines.every((l, i) => i === 0 || l.balance === null || lines[i - 1].balance === null || Math.abs(cents(lines[i - 1].balance!) + cents(l.amount) - cents(l.balance)) <= 1);
  }
  const dates = lines.map((l) => l.date).sort();
  return { lines, from: dates[0] ?? '', to: dates[dates.length - 1] ?? '', skipped, closing: withBalance[withBalance.length - 1]?.balance ?? null, adds, holders: holdersOf(g, c) };
}
