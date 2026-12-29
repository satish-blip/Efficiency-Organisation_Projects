/** The sums behind Finances. Plain functions over records, so the tests check them directly. */
import type { FinancePrefs, OweItem, OwnItem, OwnType, Pot, Snapshot, TagGroup } from '@/types/finance';
import { OWN_META, PART_META, type SavingsPart, type Tag } from './categories';
import type { Tagged } from './tagging';

export const DEFAULT_PREFS: Omit<FinancePrefs, 'id' | 'createdAt' | 'currency'> = {
  kind: 'prefs',
  split: { needs: 50, wants: 30, savings: 20 },
  cushionMonths: 6,
  inflation: 5,
  monthlySaving: null,
  years: 20,
  enoughTimes: 30,
};

const add = (list: number[]) => list.reduce((a, b) => a + b, 0);

/* ------------------------------------------------------------------ what you have */

export interface Standing {
  own: number;
  owe: number;
  net: number;
  /** Everything put aside: not homes, cars or other things. */
  savings: number;
  parts: { part: SavingsPart; total: number }[];
  types: { type: OwnType; total: number; items: OwnItem[] }[];
}

export function standing(own: OwnItem[], owe: OweItem[]): Standing {
  const types = (Object.keys(OWN_META) as OwnType[])
    .map((type) => {
      const items = own.filter((i) => i.type === type).sort((a, b) => b.amount - a.amount);
      return { type, items, total: add(items.map((i) => i.amount)) };
    })
    .filter((t) => t.items.length > 0);
  const parts = (Object.keys(PART_META) as SavingsPart[]).map((part) => ({ part, total: add(types.filter((t) => OWN_META[t.type].part === part).map((t) => t.total)) }));
  const o = add(own.map((i) => i.amount));
  const d = add(owe.map((i) => i.amount));
  return { own: o, owe: d, net: o - d, savings: add(parts.map((p) => p.total)), parts, types };
}

export const growthOf = (i: OwnItem): number => i.growth ?? OWN_META[i.type].growth;

/** Months until a loan is paid off, or null when the payment does not even cover the interest. */
export function monthsToPay(amount: number, rate: number, payment: number): number | null {
  if (amount <= 0) return 0;
  if (payment <= 0) return null;
  const r = rate / 1200;
  if (r === 0) return Math.ceil(amount / payment);
  if (payment <= amount * r) return null;
  return Math.ceil(-Math.log(1 - (amount * r) / payment) / Math.log(1 + r) - 1e-9);
}

/** Net worth month by month, with now as the last point. */
export function history(snaps: Snapshot[], now: Standing, month: string): { month: string; own: number; owe: number; net: number }[] {
  const past = snaps
    .filter((s) => s.month < month)
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((s) => {
      const own = add(Object.values(s.own));
      return { month: s.month, own, owe: s.owe, net: own - s.owe };
    });
  return [...past, { month, own: now.own, owe: now.owe, net: now.net }];
}

/* ------------------------------------------------------------------ money in and out */

export interface MonthFlow {
  month: string;
  income: number;
  needs: number;
  wants: number;
  /** Moved into savings and investments. */
  savings: number;
  /** Money out without a category yet: counted as spending until it is sorted. */
  unsortedOut: number;
  unsortedIn: number;
  /** Income that was not spent, wherever it went. */
  left: number;
  spent: number;
  byTag: Map<string, number>;
}

const nextMonth = (m: string, by: number): string => {
  const d = new Date(+m.slice(0, 4), +m.slice(5, 7) - 1 + by, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

/**
 * Totals for every month there are payments in, oldest first. A refund lowers the category it is put
 * in. Paying a credit card bill counts as spending only when that card's own statement is not here;
 * otherwise the same shopping would count twice.
 */
export function monthlyFlows(tagged: Tagged[], tags: Map<string, Tag>, isCard: (account: string) => boolean): MonthFlow[] {
  const cardMonths = new Set<string>();
  for (const t of tagged) if (isCard(t.txn.account)) cardMonths.add(t.txn.date.slice(0, 7));
  const months = new Map<string, MonthFlow>();
  for (const { txn, tag } of tagged) {
    const month = txn.date.slice(0, 7);
    let f = months.get(month);
    if (!f) months.set(month, (f = { month, income: 0, needs: 0, wants: 0, savings: 0, unsortedIn: 0, unsortedOut: 0, left: 0, spent: 0, byTag: new Map() }));
    if (!tag) {
      if (txn.amount >= 0) f.unsortedIn += txn.amount;
      else f.unsortedOut -= txn.amount;
      continue;
    }
    if (tag === 'card' && (cardMonths.has(month) || cardMonths.has(nextMonth(month, -1)))) continue;
    const group: TagGroup = tags.get(tag)?.group ?? 'wants';
    if (group === 'move') continue;
    const amount = group === 'income' ? txn.amount : -txn.amount;
    f[group] += amount;
    f.byTag.set(tag, (f.byTag.get(tag) ?? 0) + amount);
  }
  const out = [...months.values()].sort((a, b) => a.month.localeCompare(b.month));
  for (const f of out) {
    f.spent = f.needs + f.wants + f.unsortedOut;
    f.left = f.income + f.unsortedIn - f.spent;
  }
  return out;
}

/** Up to `count` of the newest months the statements cover from start to end; every month when none is whole. */
export function wholeMonths(flows: MonthFlow[], tagged: Tagged[], count = 3): MonthFlow[] {
  if (!flows.length) return [];
  let first = '9999';
  let last = '';
  for (const { txn } of tagged) {
    if (txn.date < first) first = txn.date;
    if (txn.date > last) last = txn.date;
  }
  const endOf = (m: string) => new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate();
  const whole = flows.filter((f) => {
    if (f.month === first.slice(0, 7) && +first.slice(8) > 5) return false;
    return f.month !== last.slice(0, 7) || +last.slice(8) >= endOf(f.month) - 2;
  });
  return (whole.length ? whole : flows).slice(-count);
}

export interface Average {
  months: number;
  income: number;
  needs: number;
  wants: number;
  spent: number;
  unsorted: number;
  left: number;
  /** Share of income not spent, 0 to 1; null without income. */
  rate: number | null;
  byTag: { tag: string; amount: number }[];
}

export function average(flows: MonthFlow[]): Average | null {
  if (!flows.length) return null;
  const n = flows.length;
  const avg = (f: (m: MonthFlow) => number) => add(flows.map(f)) / n;
  const income = avg((m) => m.income + m.unsortedIn);
  const spent = avg((m) => m.spent);
  const byTag = new Map<string, number>();
  for (const f of flows) for (const [t, a] of f.byTag) byTag.set(t, (byTag.get(t) ?? 0) + a / n);
  return {
    months: n,
    income,
    spent,
    needs: avg((m) => m.needs),
    wants: avg((m) => m.wants),
    unsorted: avg((m) => m.unsortedOut),
    left: income - spent,
    rate: income > 0 ? (income - spent) / income : null,
    byTag: [...byTag].map(([tag, amount]) => ({ tag, amount })).sort((a, b) => b.amount - a.amount),
  };
}

/* ------------------------------------------------------------------ planning */

/** Months from today until a day: 0 when it has passed, at least 1 otherwise. */
export function monthsUntil(by: string, today: string): number {
  if (by <= today) return 0;
  const months = (+by.slice(0, 4) - +today.slice(0, 4)) * 12 + (+by.slice(5, 7) - +today.slice(5, 7)) + (+by.slice(8) > +today.slice(8) ? 1 : 0);
  return Math.max(1, months);
}

export interface PotStatus {
  left: number;
  percent: number;
  /** Needed each month to get there by the date; null without a date or once it has passed. */
  needed: number | null;
  /** Months until it is full at the current pace; null when nothing is being added. */
  months: number | null;
  state: 'done' | 'on-track' | 'behind' | 'late' | 'no-plan';
}

export function potStatus(p: Pot, today: string): PotStatus {
  const left = Math.max(0, p.target - p.saved);
  const percent = p.target > 0 ? Math.min(100, Math.floor((p.saved / p.target) * 100)) : 100;
  const months = left === 0 ? 0 : p.monthly > 0 ? Math.ceil(left / p.monthly) : null;
  if (left === 0) return { left, percent: 100, needed: null, months, state: 'done' };
  const until = p.by ? monthsUntil(p.by, today) : null;
  if (until === 0) return { left, percent, needed: null, months, state: 'late' };
  const needed = until === null ? null : left / until;
  const state = months === null ? 'no-plan' : needed === null || p.monthly + 0.5 >= needed ? 'on-track' : 'behind';
  return { left, percent, needed, months, state };
}

export interface Outlook {
  /** One point a year, year 0 first, all in today's money. */
  careful: number[];
  expected: number[];
  hopeful: number[];
  /** Expected growth a year in %, weighted by what each part holds. */
  growth: number;
  /** What was put in by then: today's savings plus every monthly amount. */
  putIn: number[];
}

/**
 * Savings year by year in today's money: growth is taken after inflation, and the monthly amount is
 * raised with prices each year. "Careful" and "hopeful" are 3 points less and 2 points more growth.
 */
export function outlook(own: OwnItem[], monthly: number, inflation: number, years: number): Outlook {
  const items = own.filter((i) => OWN_META[i.type].part !== null);
  const start = add(items.map((i) => i.amount));
  // New money grows like the places it is going to, or like the whole when nothing says where.
  const adding = add(items.map((i) => i.monthly));
  const weigh = (w: (i: OwnItem) => number, total: number) => add(items.map((i) => w(i) * growthOf(i))) / total;
  const startGrowth = start > 0 ? weigh((i) => i.amount, start) : adding > 0 ? weigh((i) => i.monthly, adding) : 6;
  const addGrowth = adding > 0 ? weigh((i) => i.monthly, adding) : startGrowth;
  const line = (shift: number): number[] => {
    const real = (g: number) => Math.pow((1 + (g + shift) / 100) / (1 + inflation / 100), 1 / 12) - 1;
    const [a, b] = [real(startGrowth), real(addGrowth)];
    let base = start;
    let added = 0;
    const out = [start];
    for (let m = 1; m <= years * 12; m++) {
      base *= 1 + a;
      added = (added + monthly) * (1 + b);
      if (m % 12 === 0) out.push(base + added);
    }
    return out;
  };
  return { careful: line(-3), expected: line(0), hopeful: line(2), growth: startGrowth, putIn: Array.from({ length: years + 1 }, (_, y) => start + monthly * 12 * y) };
}

/** The first whole year the line reaches an amount, or null when it does not within the years drawn. */
export function yearReached(line: number[], amount: number): number | null {
  const y = line.findIndex((v) => v >= amount);
  return y < 0 ? null : y;
}
