/** Who a payment was to, and which category it belongs in. */
import type { TagRule, Txn } from '@/types/finance';
import { recognise } from './categories';

/** Words banks add around the name of the payee. */
const NOISE = new Set(
  'UPI NEFT RTGS IMPS ACH POS ECOM TPT INB IB MB MOB BIL ONL PCD VIN DR CR DEBIT CREDIT CARD PURCHASE PAYMENT PAYMENTS PAID PAY TO FROM BY VIA THE AT ON REF NO TXN TRANSFER FPO FPI DD SO BP CONTACTLESS VISA MASTERCARD MC INR GBP USD EUR IN GB US COM WWW HTTP HTTPS P2M P2A P2P COLLECT INTENT SENT RECEIVED USING FOR OF LTD LIMITED PVT PRIVATE INC LLC PLC LLP CO NA SBI HDFC ICICI AXIS KOTAK YESB UTIB HDFCBANK BANK BRANCH'.split(' '),
);

const named = (s: string): string =>
  s
    .replace(/\S*@\S*/g, ' ')
    .replace(/[^A-Z0-9&.' ]+/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^[.']+|[.']+$/g, '').replace(/\.COM$|\.IN$|\.CO\.UK$/, ''))
    // Numbers, masked cards, bank codes and reference codes.
    .filter((w) => w.length > 1 && !NOISE.has(w) && !/^\d/.test(w) && !/^X{2,}/.test(w) && !/\d{3,}/.test(w) && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(w))
    .slice(0, 3)
    .join(' ');

const cache = new Map<string, string>();

/**
 * The name a payment goes under: "UPI-SWIGGY-swiggy@axb-UTIB0000100-4123-Dinner" and
 * "UPI/DR/4123/SWIGGY/UTIB/swiggy@axb/Pay" are both SWIGGY.
 */
export function payeeOf(text: string): string {
  const hit = cache.get(text);
  if (hit !== undefined) return hit;
  const t = text.toUpperCase().replace(/\s+/g, ' ').trim();
  let name = '';
  const parts = /^(UPI|NEFT|RTGS|IMPS|MMT|BIL|INB|ACH|TPT|MB)\b/.test(t) || /-TPT-/.test(t) ? t.split(/[/]|-/).map((p) => p.trim()) : [];
  // The first part that is a name rather than a code.
  for (const p of parts.slice(1)) {
    name = named(p);
    if (name) break;
  }
  name ||= named(t) || t.slice(0, 24);
  if (cache.size > 50_000) cache.clear();
  cache.set(text, name);
  return name;
}

export const ruleKey = (payee: string, dir: 'in' | 'out'): string => `${dir}:${payee}`;
export const dirOf = (amount: number): 'in' | 'out' => (amount >= 0 ? 'in' : 'out');

export type How = 'you' | 'rule' | 'known' | 'none';
export interface Tagged {
  txn: Txn;
  payee: string;
  tag: string | null;
  how: How;
}

/** Your choice for the line, then your rule for the payee, then what Sundial recognises. */
export function tagAll(txns: Txn[], rules: TagRule[], isCard: (account: string) => boolean, exists: (tag: string) => boolean = () => true): Tagged[] {
  const byPayee = new Map(rules.filter((r) => exists(r.tag)).map((r) => [ruleKey(r.payee, r.dir), r.tag]));
  return txns.map((txn) => {
    const payee = payeeOf(txn.text);
    if (txn.tag && exists(txn.tag)) return { txn, payee, tag: txn.tag, how: 'you' };
    const mine = byPayee.get(ruleKey(payee, dirOf(txn.amount)));
    if (mine) return { txn, payee, tag: mine, how: 'rule' };
    const known = recognise(txn.text, txn.amount, isCard(txn.account));
    return { txn, payee, tag: known, how: known ? 'known' : 'none' };
  });
}

export interface PayeeGroup {
  payee: string;
  dir: 'in' | 'out';
  list: Tagged[];
  total: number;
}

/** Everything still to sort, one entry per payee, the biggest amounts first: a few choices sort most of the money. */
export function toSort(tagged: Tagged[]): PayeeGroup[] {
  const groups = new Map<string, PayeeGroup>();
  for (const t of tagged) {
    if (t.tag) continue;
    const dir = dirOf(t.txn.amount);
    const key = ruleKey(t.payee, dir);
    const g = groups.get(key) ?? { payee: t.payee, dir, list: [], total: 0 };
    g.list.push(t);
    g.total += Math.abs(t.txn.amount);
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => b.total - a.total);
}

const USUAL = { out: ['groceries', 'eating', 'shopping', 'transport', 'family', 'home', 'transfer'], in: ['transfer', 'income', 'refund', 'salary'] };

/** The likeliest categories for a payee: the ones used most in the same direction, topped up with the usual ones. */
export function suggestTags(tagged: Tagged[], dir: 'in' | 'out', count = 4): string[] {
  const uses = new Map<string, number>();
  for (const t of tagged) if (t.how === 'rule' || t.how === 'you') if (dirOf(t.txn.amount) === dir && t.tag) uses.set(t.tag, (uses.get(t.tag) ?? 0) + 1);
  const used = [...uses].sort((a, b) => b[1] - a[1]).map(([id]) => id).slice(0, 2);
  return [...new Set([...used, ...USUAL[dir]])].slice(0, count);
}
