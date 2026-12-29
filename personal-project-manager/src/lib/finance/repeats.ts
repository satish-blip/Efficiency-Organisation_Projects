/**
 * Statements overlap: the last three months again, or a whole year after two halves. This finds the
 * lines that are here already, also when the bank prints them differently the second time (part of the
 * text covered with stars, another column order, a corrected sign).
 */
import type { Txn } from '@/types/finance';
import type { StatementLine } from './statement';

const cents = (n: number) => Math.round(n * 100);

/** The bank's own number for a payment, such as the 12 digits of a UPI payment or a NEFT reference. */
export function refOf(text: string): string | null {
  const t = text.toUpperCase();
  // Not the number in an address such as shop.123456789012@bank, which is the same for every payment.
  return /(?<![\dA-Z*.])\d{12}(?![\dA-Z*@])/.exec(t)?.[0] ?? /(?<![\dA-Z*])[A-Z]{4,5}[A-Z0-9]?\d{9,18}(?![\dA-Z*])/.exec(t)?.[0] ?? null;
}

/** The same words, allowing for a shortened text and for letters covered with stars. */
export function alike(a: string, b: string): boolean {
  const clean = (s: string) => s.toUpperCase().replace(/\*+/g, '*').replace(/[^A-Z0-9*]/g, '');
  const [x, y] = [clean(a), clean(b)];
  if (x === y) return true;
  const [short, long] = x.length < y.length ? [x, y] : [y, x];
  if (short.length >= 12 && long.startsWith(short)) return true;
  if (!x.includes('*') && !y.includes('*')) return false;
  // Everything readable in the covered one appears in the other, in the same order.
  const [covered, open] = x.includes('*') ? [x, y] : [y, x];
  let at = 0;
  let read = 0;
  for (const part of covered.split('*').filter(Boolean)) {
    const i = open.indexOf(part, at);
    if (i < 0) return false;
    at = i + part.length;
    read += part.length;
  }
  return read >= 8;
}

const stars = (s: string) => (s.match(/\*/g) ?? []).length;

export interface Repeat {
  line: StatementLine;
  txn: Txn;
  /** The payment as it should be kept, when this file knows better: the right sign, or a text with less covered. */
  fixed: Txn | null;
}

/** Split the lines of a statement into new ones and ones this account has already. Each saved payment is matched once. */
export function findRepeats(lines: StatementLine[], have: Txn[]): { fresh: StatementLine[]; repeats: Repeat[] } {
  const left = new Set(have);
  const found = new Map<StatementLine, Txn>();
  /** One pass: lines and payments with the same mark belong together, in order, if `fits` agrees. */
  const pass = (markLine: (l: StatementLine) => string | null, markTxn: (t: Txn) => string | null, fits: (l: StatementLine, t: Txn) => boolean = () => true) => {
    const by = new Map<string, Txn[]>();
    for (const t of left) {
      const k = markTxn(t);
      if (k !== null) (by.get(k) ?? by.set(k, []).get(k)!).push(t);
    }
    if (!by.size) return;
    for (const l of lines) {
      if (found.has(l)) continue;
      const k = markLine(l);
      const list = k === null ? undefined : by.get(k);
      const i = list ? list.findIndex((t) => fits(l, t)) : -1;
      if (i < 0) continue;
      const [t] = list!.splice(i, 1);
      left.delete(t);
      found.set(l, t);
    }
  };
  const refs = new Map<string, string | null>();
  const ref = (text: string) => {
    if (!refs.has(text)) refs.set(text, refOf(text));
    return refs.get(text)!;
  };
  /** Two different numbers from the bank are two payments. */
  const apart = (l: StatementLine, t: Txn) => {
    const [a, b] = [ref(l.text), ref(t.text)];
    return a !== null && b !== null && a !== b;
  };
  pass((l) => l.key, (t) => t.key);
  // The bank's number, day and amount.
  pass((l) => ref(l.text) && `${ref(l.text)}|${l.date}|${cents(l.amount)}`, (t) => ref(t.text) && `${ref(t.text)}|${t.date}|${cents(t.amount)}`);
  // Day, size and the balance after it. The size without its sign: a sign read wrongly before is put right now.
  const byBalance = (x: { date: string; amount: number; balance: number | null }) => (x.balance === null ? null : `${x.date}|${Math.abs(cents(x.amount))}|${cents(x.balance)}`);
  pass(byBalance, byBalance, (l, t) => !apart(l, t));
  // One of the two has no balance: day, amount and the same words.
  const plain = (x: { date: string; amount: number }) => `${x.date}|${cents(x.amount)}`;
  pass(plain, plain, (l, t) => (l.balance === null || t.balance === null) && !apart(l, t) && alike(l.text, t.text));

  const repeats: Repeat[] = [];
  const fresh: StatementLine[] = [];
  for (const line of lines) {
    const txn = found.get(line);
    if (!txn) {
      fresh.push(line);
      continue;
    }
    const sign = cents(line.amount) !== cents(txn.amount);
    const clearer = stars(line.text) < stars(txn.text);
    repeats.push({ line, txn, fixed: sign || clearer ? { ...txn, amount: line.amount, key: line.key, text: clearer ? line.text.slice(0, 400) : txn.text } : null });
  }
  return { fresh, repeats };
}

/** The account that already holds most of these lines, or null. */
export function accountOf(lines: StatementLine[], txns: Txn[]): string | null {
  const by = new Map<string, Txn[]>();
  for (const t of txns) (by.get(t.account) ?? by.set(t.account, []).get(t.account)!).push(t);
  let best: [string | null, number] = [null, 0];
  for (const [account, list] of by) {
    const n = findRepeats(lines, list).repeats.length;
    if (n > best[1]) best = [account, n];
  }
  return best[0];
}

/**
 * Payments saved twice by an earlier version, which only knew a repeat by its exact text: the same
 * account, day, amount and balance, and no two different bank numbers. The copy without a choice goes.
 */
export function savedTwice(txns: Txn[]): Txn[] {
  const by = new Map<string, Txn[]>();
  for (const t of txns) {
    if (t.balance === null) continue;
    const k = `${t.account}|${t.date}|${cents(t.amount)}|${cents(t.balance)}`;
    (by.get(k) ?? by.set(k, []).get(k)!).push(t);
  }
  const extra: Txn[] = [];
  for (const list of by.values()) {
    if (list.length < 2) continue;
    const kept: Txn[] = [];
    // The one to keep first: with a choice of its own, then the clearest text, then the oldest.
    for (const t of [...list].sort((a, b) => Number(!!b.tag) - Number(!!a.tag) || stars(a.text) - stars(b.text) || a.createdAt.localeCompare(b.createdAt))) {
      const same = kept.some((k) => (refOf(k.text) !== null && refOf(k.text) === refOf(t.text)) || (refOf(k.text) === null && refOf(t.text) === null && alike(k.text, t.text) && k.text !== t.text));
      if (same) extra.push(t);
      else kept.push(t);
    }
  }
  return extra;
}
