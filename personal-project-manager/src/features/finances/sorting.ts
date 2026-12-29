/** Putting payments in categories: one at a time, a payee, one amount of a payee, or many payees at once. */
import { financeRecord, getFinance, saveFinance } from '@/db/financeRepo';
import { undoEntry, type HistoryEntry } from '@/store/history';
import { toast } from '@/store/toast';
import { pluralize } from '@/lib/utils';
import { cents, dirOf, type PayeeGroup, type Tagged } from '@/lib/finance/tagging';
import type { FinanceRecord, TagGroup, TagRule } from '@/types/finance';
import type { Picture } from './parts';

/** The payments of one payee, or only those of one amount, or all but some amounts. */
export type PayeeRef = Pick<PayeeGroup, 'payee' | 'dir' | 'amount' | 'not'>;

const sameAmount = (a: number, b: number) => cents(a) === cents(b);
export const inGroup = (t: Tagged, r: PayeeRef): boolean =>
  t.payee === r.payee && dirOf(t.txn.amount) === r.dir && (r.amount === undefined ? !r.not?.some((n) => sameAmount(n, t.txn.amount)) : sameAmount(r.amount, t.txn.amount));

const nameOf = (p: Picture, tag: string) => p.tagById.get(tag)?.name ?? getFinance().tags.find((x) => x.id === tag)?.name ?? 'the category';
const done = (title: string, entry: HistoryEntry | null, description?: string) => {
  if (entry) toast(title, { description, duration: 5000, action: { label: 'Undo', onClick: () => void undoEntry(entry) } });
};

/**
 * Save a rule for each payee (or amount of it), which also sorts what comes in later statements.
 * `all` replaces what was chosen for single payments as well; without it only unsorted ones follow.
 */
export async function sortPayees(p: Picture, choices: { of: PayeeRef; tag: string }[], all: boolean): Promise<void> {
  const put = new Map<string, FinanceRecord>();
  const drop = new Set<string>();
  const rules = getFinance().rules;
  let count = 0;
  for (const { of, tag } of choices) {
    const mine = rules.filter((r) => r.payee === of.payee && r.dir === of.dir);
    const same = mine.filter((r) => (of.amount === undefined ? r.amount === undefined : r.amount !== undefined && sameAmount(r.amount, of.amount)));
    const rule: TagRule = financeRecord({ ...(same[0] ?? {}), kind: 'rule' as const, payee: of.payee, dir: of.dir, tag, amount: of.amount, not: of.not });
    put.set(rule.id, rule);
    for (const r of same.slice(1)) drop.add(r.id);
    // "All of them" means the amounts that had a category of their own too.
    if (all && of.amount === undefined && !of.not) for (const r of mine) if (r.amount !== undefined) drop.add(r.id);
    for (const t of p.tagged) {
      if (!inGroup(t, of) || (!all && t.tag)) continue;
      count++;
      if (t.txn.tag) put.set(t.txn.id, { ...t.txn, tag: null });
    }
  }
  const entry = await saveFinance('sort payments', [...put.values()], [...drop]);
  if (choices.length === 1) {
    const { of, tag } = choices[0];
    done(`${count === 1 ? of.payee : `${pluralize(count, 'payment')} ${of.dir === 'in' ? 'from' : 'to'} ${of.payee}`}: ${nameOf(p, tag)}`, entry);
  } else {
    const tags = new Set(choices.map((c) => c.tag));
    done(`${pluralize(choices.length, 'payee')} sorted${tags.size === 1 ? `: ${nameOf(p, choices[0].tag)}` : ''}`, entry, `${pluralize(count, 'payment')}, and new ones from them.`);
  }
}

/** Put these payments in a category and nothing else; null lets them follow their payee again. */
export async function sortLines(p: Picture, lines: Tagged[], tag: string | null): Promise<void> {
  const entry = await saveFinance(lines.length === 1 ? 'sort a payment' : 'sort payments', lines.map((t) => ({ ...t.txn, tag })));
  done(`${lines.length === 1 ? lines[0].payee : pluralize(lines.length, 'payment')}: ${tag ? nameOf(p, tag) : 'as the payee'}`, entry);
}

export async function createTag(name: string, group: TagGroup): Promise<string> {
  const tag = financeRecord({ kind: 'tag' as const, name, group });
  await saveFinance('add a category', [tag]);
  return tag.id;
}
