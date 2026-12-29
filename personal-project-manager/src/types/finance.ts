/**
 * Finances page data. Everything below is stored sealed (encrypted) in the `finance` table; these
 * shapes only exist in memory while Finances is unlocked. Private: never part of team views, reports,
 * handover files or the Team OS export.
 */
import type { ID, ISODate, ISODateTime } from './models';
import type { Sealed } from './vault';

/** What something you own is. The order is the order on screen. */
export const OWN_TYPES = ['cash', 'deposit', 'funds', 'shares', 'gold', 'retirement', 'property', 'other'] as const;
export type OwnType = (typeof OWN_TYPES)[number];

export const OWE_TYPES = ['home', 'car', 'education', 'personal', 'card', 'loan'] as const;
export type OweType = (typeof OWE_TYPES)[number];

interface Base {
  id: ID;
  createdAt: ISODateTime;
}

/** Something you own: an account, a fund, a home. */
export interface OwnItem extends Base {
  kind: 'own';
  type: OwnType;
  name: string;
  amount: number;
  /** The day the amount was true. */
  asOf: ISODate;
  /** Added to it every month. */
  monthly: number;
  /** Expected growth a year in %, or null for the usual figure of its type. */
  growth: number | null;
  note: string;
}

/** Something you owe. The amount is what is left to pay, as a positive number. */
export interface OweItem extends Base {
  kind: 'owe';
  type: OweType;
  name: string;
  amount: number;
  asOf: ISODate;
  /** Interest a year in %. */
  rate: number;
  /** Paid every month. */
  payment: number;
  note: string;
}

/** One line of a bank or card statement. */
export interface Txn extends Base {
  kind: 'txn';
  /** The account it belongs to: an OwnItem, or an OweItem for a credit card. */
  account: ID;
  date: ISODate;
  text: string;
  /** Money in is positive, money out is negative. */
  amount: number;
  balance: number | null;
  /** The same line always gives the same key, so importing a statement twice adds nothing. */
  key: string;
  /** Category chosen for this line only; null follows the rules. */
  tag: string | null;
}

/** "Everything from this payee is Groceries", or only one amount of it: "12,000 to this payee is the loan". */
export interface TagRule extends Base {
  kind: 'rule';
  payee: string;
  dir: 'in' | 'out';
  tag: string;
  /** Only payments of exactly this amount (without its sign). */
  amount?: number;
  /** Every amount but these, which are kept apart to be sorted on their own. */
  not?: number[];
}

/** Where a category counts: income, one of the three parts of the split, or not at all (moves between your own accounts). */
export type TagGroup = 'income' | 'needs' | 'wants' | 'savings' | 'move';

/** A category the person added. */
export interface CustomTag extends Base {
  kind: 'tag';
  name: string;
  group: TagGroup;
}

/** Money being saved for one thing. */
export interface Pot extends Base {
  kind: 'pot';
  name: string;
  target: number;
  by: ISODate | null;
  saved: number;
  monthly: number;
  color: string;
}

/** What was owned and owed in a month: the last state of that month is kept. */
export interface Snapshot extends Base {
  kind: 'snap';
  /** yyyy-MM */
  month: string;
  own: Partial<Record<OwnType, number>>;
  owe: number;
}

/** One statement that was brought in: what it covered and what was left out as a repeat. */
export interface ImportNote extends Base {
  kind: 'import';
  account: ID;
  from: ISODate;
  to: ISODate;
  added: number;
  repeats: number;
}

/** Choices that belong to the money itself, so they are sealed too. */
export interface FinancePrefs extends Base {
  kind: 'prefs';
  currency: string;
  /** Share of income for each part, in %. */
  split: { needs: number; wants: number; savings: number };
  /** Months of spending to keep ready. */
  cushionMonths: number;
  inflation: number;
  /** Saved each month from now on; null adds up the monthly amounts under Own and owe. */
  monthlySaving: number | null;
  years: number;
  /** Savings of this many times a year's spending count as enough to live on. */
  enoughTimes: number;
  /** The account holder, as statements write it: payments to that name are between their own accounts. */
  names?: string[];
  /** The month a year starts with in reports: 1, or 4 for April to March. */
  yearStart?: 1 | 4;
  /** The made-up example is loaded. */
  example?: boolean;
}

export type FinanceRecord = OwnItem | OweItem | Txn | TagRule | CustomTag | Pot | Snapshot | ImportNote | FinancePrefs;

/** The payments of one account in one month, packed (lib/finance/sheets.ts). */
export interface StoredSheet extends Base {
  kind: 'sheet';
  account: ID;
  month: string;
  z?: string;
  lines?: string;
}

/** A row of the `finance` table: nothing readable but its times. */
export interface FinanceRow {
  id: ID;
  vault: ID;
  updatedAt: ISODateTime;
  sealed: Sealed;
}
