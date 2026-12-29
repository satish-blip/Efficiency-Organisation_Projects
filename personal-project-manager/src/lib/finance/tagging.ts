/** Who a payment was to, and which category it belongs in. */
import type { TagRule, Txn } from '@/types/finance';
import { billPart, guessByWords, recognise } from './categories';

/** Words banks add around the name of the payee. */
const NOISE = new Set(
  'UPI NEFT RTGS IMPS ACH POS ECOM TPT INB IB MB MOB BIL ONL PCD VIN DR CR DEBIT CREDIT CARD PURCHASE PAYMENT PAYMENTS PAID PAY TO FROM BY VIA THE AT ON REF NO TXN TRANSFER FPO FPI DD SO BP CONTACTLESS VISA MASTERCARD MC INR GBP USD EUR IN GB US COM WWW HTTP HTTPS P2M P2A P2P COLLECT INTENT UPIINTENT AUTOPAY MANDATE MANDATEEXECUTE EMANDATE STATICQR SENT RECEIVED USING FOR OF LTD LIMITED PVT PRIVATE INC LLC PLC LLP CO NA SBI HDFC ICICI AXIS KOTAK YESB UTIB HDFCBANK BANK BRANCH'.split(' '),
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

/** Between a middleman and what was paid through it: "GOOGLE INDIA DIGITAL · Loan EMIs". */
export const PART = ' · ';
export const basePayee = (payee: string): string => payee.split(PART)[0];

/**
 * The name a payment goes under: "UPI-SWIGGY-swiggy@axb-UTIB0000100-4123-Dinner" and
 * "UPI/DR/4123/SWIGGY/UTIB/swiggy@axb/Pay" are both SWIGGY. An app that pays many kinds of bills
 * becomes one payee for each kind, so a loan and the electricity never share a category.
 */
export function payeeOf(text: string): string {
  const hit = cache.get(text);
  if (hit !== undefined) return hit;
  const t = text.toUpperCase().replace(/\s+/g, ' ').trim();
  let name = '';
  // Own-bank transfer: account, TPT, a reference or remark, and the name last.
  const tpt = /-TPT-/.test(t) ? named(t.slice(t.lastIndexOf('-') + 1)) : '';
  // A payment in another currency has only a reference where the name would be.
  const abroad = /^RFX\b.*\b([A-Z]{3})\d[\d.]*@/.exec(t)?.[1];
  if (tpt) name = tpt;
  else if (abroad) name = `FOREIGN PAYMENT ${abroad}`;
  else {
    const parts = /^(UPI|NEFT|RTGS|IMPS|MMT|BIL|INB|ACH|TPT|MB)\b/.test(t) ? t.split(/[/]|-/).map((p) => p.trim()) : [];
    // The first part that is a name rather than a code. A number stuck to a UPI name is not part of it.
    for (const p of parts.slice(1)) {
      // "D/O", "S/O" and "W/O" start another person's name.
      name = named(t.startsWith('UPI') ? p.replace(/^([A-Z]{4,})\d{4,}$/, '$1').replace(/^(.{4,}?) [DSW] ?O\b.*$/, '$1') : p);
      if (name) break;
    }
    name ||= named(t) || t.slice(0, 24);
  }
  const part = billPart(t);
  if (part && isMiddleman(name)) name += PART + part.label;
  if (cache.size > 50_000) cache.clear();
  cache.set(text, name);
  return name;
}

/** Apps that pass money on: their name says nothing about what was paid. */
export const isMiddleman = (name: string): boolean => /^(GOOGLE INDIA|GOOGLE PAY|GPAY|PHONEPE|PAYTM|AMAZON PAY|CRED|CRED CLUB|MOBIKWIK|FREECHARGE|BHARAT BILL|BBPS|BILLDESK|BHIM)\b/.test(name);

export const ruleKey = (payee: string, dir: 'in' | 'out'): string => `${dir}:${payee}`;
export const dirOf = (amount: number): 'in' | 'out' => (amount >= 0 ? 'in' : 'out');
export const cents = (amount: number): number => Math.round(Math.abs(amount) * 100);

/** `like`: another payment of the same amount to the same payee, or to the same UPI address, says what it is. */
export type How = 'you' | 'rule' | 'known' | 'like' | 'none';
export interface Tagged {
  txn: Txn;
  payee: string;
  tag: string | null;
  how: How;
}

/** Whether a payee is the account holder: the whole name, without the middle one, run together, or cut short. */
export function sameName(payee: string, holder: string): boolean {
  const p = payee.split(' ');
  // A payee keeps three words of its name.
  const h = holder.split(' ').filter((w) => w.length > 1);
  if (p.length === 1) return p[0].length >= 9 && [h.join(''), h[0] + h[h.length - 1]].some((n) => n.startsWith(p[0]));
  const end = h.length > 3 && p.length === 3 ? h[2] : h[h.length - 1];
  return h.length > 1 && p[0] === h[0] && end.startsWith(p[p.length - 1]) && p.slice(1, -1).every((w) => h.includes(w));
}

/** The account holder's name where the statement itself gives it: NEFT money in is written "bank, sender, holder, reference". */
export function holderNames(txns: Txn[]): string[] {
  const n = new Map<string, number>();
  for (const { text } of txns) {
    const name = /^NEFT CR-[A-Z]{4}0[A-Z0-9]{6}-[^-]+-([A-Z][A-Z .]+ [A-Z .]+)-/.exec(text.toUpperCase())?.[1]?.replace(/\s+/g, ' ').trim();
    if (name) n.set(name, (n.get(name) ?? 0) + 1);
  }
  return [...n].filter(([, c]) => c >= 2).map(([name]) => name);
}

/** A person's or shop's own UPI address, when all of it can be read. */
const handleOf = (text: string): string | null => /([A-Z0-9._]*\d{4}[A-Z0-9._]*(?:-\d)?@[A-Z]+)/.exec(text.toUpperCase())?.[1] ?? null;

/**
 * Your choice for the line, then your rule for that amount or payee, then what Sundial recognises,
 * then what the same amount or address was sorted as before.
 */
export function tagAll(txns: Txn[], rules: TagRule[], isCard: (account: string) => boolean, exists: (tag: string) => boolean = () => true, holders: string[] = []): Tagged[] {
  const byPayee = new Map<string, { wide?: TagRule; amounts: Map<number, string> }>();
  for (const r of rules) {
    if (!exists(r.tag)) continue;
    // "DO" and "WO" at the end of a name were once part of it.
    const k = ruleKey(r.payee.replace(/ [DW]O$/, ''), r.dir);
    const of = byPayee.get(k) ?? byPayee.set(k, { amounts: new Map() }).get(k)!;
    if (r.amount === undefined) of.wide = r;
    else of.amounts.set(cents(r.amount), r.tag);
  }
  const ruled = (payee: string, txn: Txn): string | undefined => {
    const of = byPayee.get(ruleKey(payee, dirOf(txn.amount)));
    if (!of) return undefined;
    const c = cents(txn.amount);
    return of.amounts.get(c) ?? (of.wide && !of.wide.not?.some((n) => cents(n) === c) ? of.wide.tag : undefined);
  };
  const own = new Map<string, boolean>();
  const isOwn = (payee: string) => {
    if (!own.has(payee)) own.set(payee, holders.some((h) => sameName(payee, h)));
    return own.get(payee)!;
  };
  const out = txns.map((txn): Tagged => {
    const payee = payeeOf(txn.text);
    if (txn.tag && exists(txn.tag)) return { txn, payee, tag: txn.tag, how: 'you' };
    const mine = ruled(payee, txn);
    if (mine) return { txn, payee, tag: mine, how: 'rule' };
    const base = basePayee(payee);
    // What was paid through a middleman says more than a rule for everything it passes on.
    const part = base === payee ? null : recognise(txn.text, txn.amount, isCard(txn.account));
    if (part) return { txn, payee, tag: part, how: 'known' };
    const wide = base === payee ? undefined : ruled(base, txn);
    if (wide) return { txn, payee, tag: wide, how: 'rule' };
    const known = isOwn(payee) ? 'transfer' : recognise(txn.text, txn.amount, isCard(txn.account));
    return { txn, payee, tag: known, how: known ? 'known' : 'none' };
  });
  if (!out.some((t) => !t.tag)) return out;

  // What each amount or address was sorted as; null when it was not always the same.
  const seen = new Map<string, string | null>();
  const note = (key: string, tag: string) => seen.set(key, seen.has(key) && seen.get(key) !== tag ? null : tag);
  for (const t of out) {
    if (!t.tag) continue;
    const dir = dirOf(t.txn.amount);
    // A choice for one payment only stays with that payment.
    if (t.how === 'you') continue;
    if (t.how === 'known') note(`a:${dir}:${basePayee(t.payee)}:${cents(t.txn.amount)}`, t.tag);
    if (t.how === 'rule' && !isMiddleman(t.payee)) {
      const h = handleOf(t.txn.text);
      if (h) note(`h:${dir}:${h}`, t.tag);
    }
  }
  if (!seen.size) return out;
  return out.map((t) => {
    if (t.tag) return t;
    const dir = dirOf(t.txn.amount);
    const h = isMiddleman(t.payee) ? null : handleOf(t.txn.text);
    const tag = seen.get(`a:${dir}:${basePayee(t.payee)}:${cents(t.txn.amount)}`) ?? (h ? seen.get(`h:${dir}:${h}`) : null) ?? null;
    return tag ? { ...t, tag, how: 'like' } : t;
  });
}

/** Whether the other side is a shop or a person, from the kind of address they are paid at. */
export function sideOf(text: string): 'shop' | 'person' | null {
  const t = text.toUpperCase();
  if (/[A-Z]{4}0(MERUPI|MCHUPI|PTMUPI|YBLUPI|YESUPI|DC0099|MERCHA|BHPE|RAPL|000RZP|SETU)|UTIB000SETU|UNBA000BHPE|SBIP0123456|PAYTMQR|PAYTM[.-]\w|-Q\d{6,}@|BHARATPE|VYAPAR|\.RZP|\.CF\b|CASHFREE|PAYU@|RAZORPAY|OKBIZAXIS|OKPAYAXIS|EAZYPAY|IBKPOS|BDPG|BILLDESK|@MBK|@SBIPAY|@PINEAXIS|^(POS|ECOM)\b/.test(t)) return 'shop';
  if (/^UPI\b.*@|-TPT-|^IMPS\b/.test(t)) return 'person';
  return null;
}

export interface PayeeGroup {
  payee: string;
  dir: 'in' | 'out';
  list: Tagged[];
  total: number;
  /** Only this amount of the payee, paid again and again; the rest is a group of its own. */
  amount?: number;
  /** The amounts of the payee that are groups of their own. */
  not?: number[];
  /** Paid about once a month, in three months or more and with few left out. */
  monthly: boolean;
  side: 'shop' | 'person' | null;
}

const middle = (list: Tagged[]) => list.map((t) => cents(t.txn.amount)).sort((a, b) => a - b)[list.length >> 1] / 100;
const monthsOf = (list: Tagged[]) => new Set(list.map((t) => t.txn.date.slice(0, 7))).size;
/** About once a month: three months or more, and most months between the first and the last. */
function isMonthly(list: Tagged[]): boolean {
  const months = [...new Set(list.map((t) => t.txn.date.slice(0, 7)))].sort();
  if (months.length < 3 || list.length > months.length * 1.5) return false;
  const [a, b] = [months[0], months[months.length - 1]];
  return months.length >= 0.6 * ((+b.slice(0, 4) - +a.slice(0, 4)) * 12 + +b.slice(5) - +a.slice(5) + 1);
}
const total = (list: Tagged[]) => list.reduce((n, t) => n + Math.abs(t.txn.amount), 0);

/** Amounts paid to one payee about once a month in three months or more: a loan, a rent, a subscription. The most frequent first. */
export function fixedAmounts(list: Tagged[]): { amount: number; list: Tagged[] }[] {
  const by = new Map<number, Tagged[]>();
  for (const t of list) (by.get(cents(t.txn.amount)) ?? by.set(cents(t.txn.amount), []).get(cents(t.txn.amount))!).push(t);
  return [...by]
    .map(([c, same]) => ({ amount: c / 100, list: same }))
    .filter((x) => isMonthly(x.list))
    .sort((a, b) => b.list.length - a.list.length || b.amount - a.amount);
}

/**
 * Everything still to sort, the biggest amounts first: a few choices sort most of the money. One entry
 * per payee, except that a fixed monthly amount to a payee who also gets other payments stands apart.
 */
export function toSort(tagged: Tagged[]): PayeeGroup[] {
  const groups = new Map<string, Tagged[]>();
  for (const t of tagged) {
    if (t.tag) continue;
    const key = ruleKey(t.payee, dirOf(t.txn.amount));
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(t);
  }
  const out: PayeeGroup[] = [];
  for (const list of groups.values()) {
    const { payee } = list[0];
    const dir = dirOf(list[0].txn.amount);
    const side = list.reduce<PayeeGroup['side']>((s, t) => s ?? sideOf(t.txn.text), null);
    // A company paying in is one thing; a shop's round prices are not a monthly payment.
    const fixed = list.length > 3 && (side === 'person' || (dir === 'out' && side === null)) ? fixedAmounts(list).filter((f) => f.amount >= middle(list)).slice(0, 3) : [];
    const rest = fixed.length ? list.filter((t) => !fixed.some((f) => cents(f.amount) === cents(t.txn.amount))) : list;
    if (!rest.length && fixed.length === 1) out.push({ payee, dir, list, total: total(list), monthly: true, side });
    else {
      for (const f of fixed) out.push({ payee, dir, list: f.list, total: total(f.list), amount: f.amount, monthly: true, side });
      if (rest.length) out.push({ payee, dir, list: rest, total: total(rest), ...(fixed.length ? { not: fixed.map((f) => f.amount) } : {}), monthly: isMonthly(rest), side });
    }
  }
  return out.sort((a, b) => b.total - a.total);
}

export const groupKey = (g: Pick<PayeeGroup, 'payee' | 'dir' | 'amount'>): string => `${ruleKey(g.payee, g.dir)}${g.amount === undefined ? '' : `:${cents(g.amount)}`}`;

export interface Guess {
  tag: string;
  why: string;
}

/** Groups Sundial has a fair idea about but is not sure enough of to sort by itself. */
export function guessTags(groups: PayeeGroup[]): Map<string, Guess> {
  const out = new Map<string, Guess>();
  // The same amount from three people or more within ten days: a bill that was shared.
  const shared = new Set<string>();
  const byAmount = new Map<number, { day: number; key: string }[]>();
  for (const g of groups) if (g.dir === 'in' && g.side === 'person') for (const t of g.list) {
    const c = cents(t.txn.amount);
    (byAmount.get(c) ?? byAmount.set(c, []).get(c)!).push({ day: Date.parse(t.txn.date) / 86_400_000, key: groupKey(g) });
  }
  for (const list of byAmount.values()) for (const x of list) if (new Set(list.filter((y) => Math.abs(y.day - x.day) <= 10).map((y) => y.key)).size >= 3) shared.add(x.key);
  for (const g of groups) {
    const key = groupKey(g);
    if (g.dir === 'in') {
      if (g.side === null && monthsOf(g.list) >= 3 && /^(NEFT|RTGS|ACH|BACS|FPI|.*\bSAL)/i.test(g.list[0].txn.text)) out.set(key, { tag: 'salary', why: 'Comes in most months from a company' });
      else if (g.side === 'shop') out.set(key, { tag: 'refund', why: 'Money back from a shop' });
      else if (shared.has(key)) out.set(key, { tag: 'refund', why: 'Several people sent the same amount in the same days' });
      continue;
    }
    const tag = guessByWords(g.payee);
    if (tag) out.set(key, { tag, why: 'From the words in the name' });
  }
  return out;
}

const USUAL = {
  in: ['transfer', 'income', 'refund', 'salary'],
  person: ['family', 'transfer', 'gifts', 'home', 'eating'],
  shop: ['eating', 'groceries', 'shopping', 'other', 'transport'],
  monthly: ['home', 'loan', 'family', 'invest', 'fun'],
  out: ['shopping', 'bills', 'family', 'transfer', 'other'],
};

/** The likeliest categories for a group: Sundial's guess, then what suits a person, a shop or a monthly payment. */
export function suggestTags(g: Pick<PayeeGroup, 'dir' | 'side' | 'monthly'>, guess: Guess | undefined, count = 4): string[] {
  const usual = g.dir === 'in' ? USUAL.in : g.monthly && g.side !== 'shop' ? USUAL.monthly : g.side ? USUAL[g.side] : USUAL.out;
  return [...new Set([...(guess ? [guess.tag] : []), ...usual])].slice(0, count);
}
