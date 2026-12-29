/** Categories by month and by year, and the two-sided summary. Plain functions, checked by the tests. */
import type { OweItem, OwnItem, OwnType, Snapshot, TagGroup } from '@/types/finance';
import { OWE_META, OWN_META, type Tag } from './categories';
import type { MonthFlow } from './sums';

const add = (list: number[]) => list.reduce((a, b) => a + b, 0);
const pad = (n: number) => String(n).padStart(2, '0');
export const shiftMonth = (m: string, by: number): string => {
  const d = new Date(+m.slice(0, 4), +m.slice(5, 7) - 1 + by, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};

/** Every month from the first with payments to the last, also ones without any. */
export function monthsBetween(flows: MonthFlow[]): string[] {
  if (!flows.length) return [];
  const last = flows[flows.length - 1].month;
  const out: string[] = [];
  for (let m = flows[0].month; m <= last && out.length < 1200; m = shiftMonth(m, 1)) out.push(m);
  return out;
}

export type YearStart = 1 | 4;
/** A column of a report. */
export interface Period {
  key: string;
  label: string;
  months: string[];
}

/** The years the months fall in: "2026", or "2026–27" when a year runs from April to March. */
export function yearsOf(months: string[], start: YearStart): Period[] {
  const out = new Map<string, Period>();
  for (const m of months) {
    const y = +m.slice(0, 4) - (+m.slice(5, 7) < start ? 1 : 0);
    const key = String(y);
    const label = start === 1 ? key : `${y}–${pad((y + 1) % 100)}`;
    (out.get(key) ?? out.set(key, { key, label, months: [] }).get(key)!).months.push(m);
  }
  return [...out.values()];
}
/** The last month of a year. */
export const yearEnd = (key: string, start: YearStart): string => shiftMonth(`${key}-${pad(start)}`, 11);

export type RowGroup = Exclude<TagGroup, 'move'> | 'unsorted';
export interface ReportRow {
  /** The category's id; "none-in" and "none-out" for what is not sorted yet. */
  id: string;
  name: string;
  group: RowGroup;
  values: number[];
}
export const NONE_IN = 'none-in';
export const NONE_OUT = 'none-out';

/** One row for each category with any money in it, one value for each period. Biggest first within its group. */
export function byCategory(flows: MonthFlow[], tags: Map<string, Tag>, periods: Period[]): ReportRow[] {
  const at = new Map<string, number>();
  periods.forEach((p, i) => p.months.forEach((m) => at.set(m, i)));
  const rows = new Map<string, ReportRow>();
  const put = (id: string, name: string, group: RowGroup, i: number, amount: number) => {
    if (!amount) return;
    const r = rows.get(id) ?? rows.set(id, { id, name, group, values: periods.map(() => 0) }).get(id)!;
    r.values[i] += amount;
  };
  for (const f of flows) {
    const i = at.get(f.month);
    if (i === undefined) continue;
    for (const [id, amount] of f.byTag) {
      const t = tags.get(id);
      put(id, t?.name ?? 'Removed category', !t || t.group === 'move' ? 'wants' : t.group, i, amount);
    }
    put(NONE_IN, 'Not sorted yet', 'income', i, f.unsortedIn);
    put(NONE_OUT, 'Not sorted yet', 'unsorted', i, f.unsortedOut);
  }
  const order: RowGroup[] = ['income', 'needs', 'wants', 'unsorted', 'savings'];
  return [...rows.values()].sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group) || Number(a.id === NONE_IN) - Number(b.id === NONE_IN) || add(b.values) - add(a.values));
}

export const sumRows = (rows: ReportRow[], count: number): number[] => Array.from({ length: count }, (_, i) => add(rows.map((r) => r.values[i])));

export interface Line {
  id: string;
  label: string;
  amount: number;
  /** A heading for the lines after it, with their sum. */
  group?: RowGroup;
}
export interface TwoSides {
  left: Line[];
  right: Line[];
  /** Both sides come to this. */
  total: number;
}

/**
 * Money of one period on two sides that come to the same: where it came from, and where it went. What
 * was not spent or moved into savings is "Kept", and closes the smaller side.
 */
export function moneySides(rows: ReportRow[], i: number): TwoSides & { kept: number } {
  const lines = (g: RowGroup): Line[] => rows.filter((r) => r.group === g && Math.abs(r.values[i]) >= 0.005).map((r) => ({ id: r.id, label: r.name, amount: r.values[i], group: g }));
  const left = lines('income');
  const right = [...lines('needs'), ...lines('wants'), ...lines('unsorted'), ...lines('savings')];
  const came = add(left.map((l) => l.amount));
  const went = add(right.map((l) => l.amount));
  const kept = came - went;
  if (kept >= 0.005) right.push({ id: 'kept', label: 'Kept in your accounts', amount: kept });
  else if (kept <= -0.005) left.push({ id: 'used', label: 'Taken from earlier money', amount: -kept });
  return { left, right, total: Math.max(came, went), kept };
}

/** What was owned and owed at the end of a month, on two sides: net worth closes the smaller one. */
export function wealthSides(own: { label: string; amount: number; id: string }[], owe: { label: string; amount: number; id: string }[]): TwoSides & { net: number } {
  const a = add(own.map((x) => x.amount));
  const b = add(owe.map((x) => x.amount));
  const net = a - b;
  const left: Line[] = own.filter((x) => x.amount);
  const right: Line[] = owe.filter((x) => x.amount);
  if (net >= 0) right.push({ id: 'net', label: 'Net worth', amount: net });
  else left.push({ id: 'net', label: 'Owed beyond what you own', amount: -net });
  return { left, right, total: Math.max(a, b), net };
}

/** The last state noted within a year, or today's when the year is still running. Null when nothing was noted. */
export function wealthAt(year: Period, start: YearStart, today: string, own: OwnItem[], owe: OweItem[], snaps: Snapshot[]): { month: string; now: boolean; own: { id: string; label: string; amount: number }[]; owe: { id: string; label: string; amount: number }[] } | null {
  const end = yearEnd(year.key, start);
  const month = today.slice(0, 7);
  const types = Object.keys(OWN_META) as OwnType[];
  if (month <= end && month >= `${year.key}-${pad(start)}`) {
    if (!own.length && !owe.length) return null;
    const kinds = new Map<string, number>();
    for (const o of owe) kinds.set(o.type, (kinds.get(o.type) ?? 0) + o.amount);
    return {
      month,
      now: true,
      own: types.map((t) => ({ id: t, label: OWN_META[t].label, amount: add(own.filter((i) => i.type === t).map((i) => i.amount)) })).filter((x) => x.amount),
      owe: [...kinds].map(([t, amount]) => ({ id: t, label: `${OWE_META[t as OweItem['type']].label}${owe.filter((o) => o.type === t).length > 1 ? 's' : ''}`, amount })).filter((x) => x.amount).sort((a, b) => b.amount - a.amount),
    };
  }
  const s = snaps.filter((x) => x.month <= end && x.month >= `${year.key}-${pad(start)}`).sort((a, b) => b.month.localeCompare(a.month))[0];
  if (!s) return null;
  return { month: s.month, now: false, own: types.map((t) => ({ id: t, label: OWN_META[t].label, amount: s.own[t] ?? 0 })).filter((x) => x.amount), owe: s.owe ? [{ id: 'owe', label: 'Loans and cards', amount: s.owe }] : [] };
}

export interface Movement {
  /** The newest whole month and the one before it. */
  last: number;
  before: number | null;
  /** Average of the whole months. */
  usual: number;
  highest: { i: number; amount: number };
}

/** How one row moves: only whole months are compared, so a month that has just begun never looks like a drop. */
export function movement(values: number[], whole: boolean[]): Movement | null {
  const at = values.map((_, i) => i).filter((i) => whole[i]);
  const use = at.length ? at : values.map((_, i) => i);
  if (!use.length) return null;
  const last = use[use.length - 1];
  const highest = use.reduce((h, i) => (values[i] > values[h] ? i : h), use[0]);
  return { last: values[last], before: use.length > 1 ? values[use[use.length - 2]] : null, usual: add(use.map((i) => values[i])) / use.length, highest: { i: highest, amount: values[highest] } };
}
