/** Finances, second tab: every payment, and a quick way to sort the ones Sundial does not know. */
import { useDeferredValue, useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, FileSpreadsheet, ReceiptText, Search, Tags, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty';
import { Input, NativeSelect } from '@/components/ui/input';
import { DeleteButton } from '@/components/common/DeleteButton';
import { financeRecord, getFinance, saveFinance, useFinance } from '@/db/financeRepo';
import { undoEntry } from '@/store/history';
import { toast } from '@/store/toast';
import { askDelete } from '@/lib/deleteActions';
import { cn, downloadFile, pluralize, shortDate, todayISO } from '@/lib/utils';
import { buildXlsx } from '@/lib/xlsx';
import { GROUP_COLOR, GROUP_LABEL } from '@/lib/finance/categories';
import { dirOf, suggestTags, toSort, type PayeeGroup, type Tagged } from '@/lib/finance/tagging';
import type { TagGroup, TagRule } from '@/types/finance';
import { Dot, monthLabel, useMoney, type Picture } from './parts';
import { TagPicker } from './TagPicker';

/** Rows drawn at a time: a year of payments opens at once. */
const PAGE = 150;

/** Put one payment, or everything from its payee, in a category. */
async function setTag(p: Picture, t: Pick<Tagged, 'payee'> & { txn?: Tagged['txn'] }, dir: 'in' | 'out', tag: string, all: boolean): Promise<void> {
  const name = p.tagById.get(tag)?.name ?? getFinance().tags.find((x) => x.id === tag)?.name ?? 'the category';
  let entry;
  let count = 1;
  if (all) {
    const same = p.tagged.filter((x) => x.payee === t.payee && dirOf(x.txn.amount) === dir);
    count = same.length;
    const old = getFinance().rules.filter((r) => r.payee === t.payee && r.dir === dir);
    const rule = financeRecord({ ...(old[0] ?? {}), kind: 'rule', payee: t.payee, dir, tag } as TagRule);
    // Lines with a choice of their own follow too: "all" means all.
    const freed = same.filter((x) => x.txn.tag).map((x) => ({ ...x.txn, tag: null }));
    entry = await saveFinance('sort payments', [rule, ...freed], old.slice(1).map((r) => r.id));
  } else if (t.txn) entry = await saveFinance('sort a payment', [{ ...t.txn, tag }]);
  if (entry) toast(`${count === 1 ? t.payee : `${pluralize(count, 'payment')} ${dir === 'in' ? 'from' : 'to'} ${t.payee}`}: ${name}`, { duration: 4000, action: { label: 'Undo', onClick: () => void undoEntry(entry) } });
}

async function createTag(name: string, group: TagGroup): Promise<string> {
  const tag = financeRecord({ kind: 'tag' as const, name, group });
  await saveFinance('add a category', [tag]);
  return tag.id;
}

export function Payments({ p, onImport }: { p: Picture; onImport: (file?: File) => void }) {
  const { own, owe, txns } = useFinance((d) => d);
  const m = useMoney();
  const [find, setFind] = useState('');
  const [month, setMonth] = useState('');
  const [tag, setTagFilter] = useState('');
  const [account, setAccount] = useState('');
  const [shown, setShown] = useState(PAGE);
  const q = useDeferredValue(find.trim().toLowerCase());
  const accounts = useMemo(() => new Map([...own, ...owe].map((i) => [i.id, i.name])), [own, owe]);
  const used = useMemo(() => new Set(txns.map((t) => t.account)), [txns]);
  const months = useMemo(() => p.flows.map((f) => f.month).reverse(), [p.flows]);
  const perPayee = useMemo(() => {
    const n = new Map<string, number>();
    for (const t of p.tagged) n.set(`${dirOf(t.txn.amount)}:${t.payee}`, (n.get(`${dirOf(t.txn.amount)}:${t.payee}`) ?? 0) + 1);
    return n;
  }, [p.tagged]);
  const list = useMemo(
    () =>
      p.tagged.filter(
        (t) =>
          (!month || t.txn.date.startsWith(month)) &&
          (!account || t.txn.account === account) &&
          (!tag || (tag === 'none' ? !t.tag : tag.startsWith('g:') ? !!t.tag && p.tagById.get(t.tag)?.group === tag.slice(2) : t.tag === tag)) &&
          (!q || t.txn.text.toLowerCase().includes(q) || t.payee.toLowerCase().includes(q)),
      ),
    [p.tagged, p.tagById, month, account, tag, q],
  );
  const total = useMemo(() => list.reduce((n, t) => (t.txn.amount >= 0 ? { ...n, in: n.in + t.txn.amount } : { ...n, out: n.out - t.txn.amount }), { in: 0, out: 0 }), [list]);
  const filter = (set: (v: string) => void) => (v: string) => {
    set(v);
    setShown(PAGE);
  };

  if (!txns.length)
    return (
      <Card>
        <EmptyState
          icon={<ReceiptText />}
          title="No payments yet"
          description="Download a statement from your bank as Excel or CSV and drop it here. It is read on this device and never sent anywhere."
          action={<Button onClick={() => onImport()}><Upload /> Import a statement</Button>}
        />
      </Card>
    );

  const exportExcel = () => {
    const bytes = buildXlsx([
      {
        name: 'Payments',
        columns: [{ header: 'Date', width: 12 }, { header: 'Payee', width: 26 }, { header: 'Description', width: 60 }, { header: 'Category', width: 22 }, { header: 'Part', width: 12 }, { header: 'Amount', width: 14 }, { header: 'Account', width: 20 }],
        rows: list.map((t) => {
          const c = t.tag ? p.tagById.get(t.tag) : null;
          return [{ date: t.txn.date }, t.payee, t.txn.text, c?.name ?? '', c ? GROUP_LABEL[c.group] : '', t.txn.amount, accounts.get(t.txn.account) ?? ''];
        }),
      },
    ]);
    downloadFile(`sundial-payments-${todayISO()}.xlsx`, new Blob([bytes]), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    toast('Payments exported', { description: 'This Excel file is not locked. Keep it somewhere safe.' });
  };

  return (
    <div className="space-y-3">
      <Sorter p={p} />
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
          <div className="relative min-w-40 flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input value={find} onChange={(e) => filter(setFind)(e.target.value)} placeholder="Search payments" aria-label="Search payments" className="pl-8" />
          </div>
          <NativeSelect className="w-auto max-w-40" aria-label="Month" value={month} onChange={filter(setMonth)} placeholder="All months" options={months.map((x) => ({ value: x, label: monthLabel(x, true) }))} />
          <NativeSelect
            className="w-auto max-w-44"
            aria-label="Category"
            value={tag}
            onChange={filter(setTagFilter)}
            placeholder="All categories"
            options={[{ value: 'none', label: 'Not sorted yet' }, ...(['income', 'needs', 'wants', 'savings', 'move'] as const).flatMap((g) => [{ value: `g:${g}`, label: g === 'move' ? 'Not counted' : `All ${GROUP_LABEL[g].toLowerCase()}` }, ...p.tags.filter((t) => t.group === g).map((t) => ({ value: t.id, label: `\u00a0\u00a0${t.name}` }))])]}
          />
          {used.size > 1 && <NativeSelect className="w-auto max-w-40" aria-label="Account" value={account} onChange={filter(setAccount)} placeholder="All accounts" options={[...used].map((id) => ({ value: id, label: accounts.get(id) ?? 'Account' }))} />}
          <Button variant="outline" size="icon" aria-label="Export to Excel" title="Export to Excel" onClick={exportExcel}><FileSpreadsheet /></Button>
        </div>
        <p className="px-4 py-1.5 text-[0.72rem] tabular-nums text-muted-foreground">
          {pluralize(list.length, 'payment')} · {m.full(total.in)} in · {m.full(total.out)} out
        </p>
        {list.length === 0 ? (
          <p className="px-4 pb-6 pt-3 text-center text-xs text-muted-foreground">Nothing matches.</p>
        ) : (
          <ul className="divide-y border-t">
            {list.slice(0, shown).map((t) => {
              const c = t.tag ? p.tagById.get(t.tag) : null;
              const dir = dirOf(t.txn.amount);
              return (
                <li key={t.txn.id} className="grid grid-cols-[3.4rem_minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-1.5 text-[0.8rem] sm:grid-cols-[4.5rem_minmax(0,1fr)_11rem_7.5rem_1.75rem]">
                  <span className="text-[0.74rem] tabular-nums text-muted-foreground">{shortDate(t.txn.date)}</span>
                  <span className="min-w-0" title={t.txn.text}>
                    <span className="block truncate font-medium">{t.payee}</span>
                    <span className="block truncate text-[0.7rem] text-muted-foreground">{t.txn.text}</span>
                  </span>
                  <span className={cn('text-right tabular-nums sm:order-4', dir === 'in' && 'text-emerald-700 dark:text-emerald-400')}>{dir === 'in' ? '+' : ''}{m.exact(t.txn.amount)}</span>
                  <span className="col-start-2 min-w-0 sm:order-3 sm:col-start-auto">
                    <TagPicker tags={p.tags} value={t.tag} dir={dir} payee={t.payee} others={perPayee.get(`${dir}:${t.payee}`) ?? 1} onPick={(id, all) => void setTag(p, t, dir, id, all || (perPayee.get(`${dir}:${t.payee}`) ?? 1) === 1)} onCreate={createTag}>
                      <button type="button" aria-label={`Category of ${t.payee}: ${c?.name ?? 'not sorted'}`} className={cn('inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-md border px-2 py-0.5 text-[0.72rem] hover:bg-accent', !c && 'border-dashed text-muted-foreground')}>
                        <Dot color={c ? GROUP_COLOR[c.group] : GROUP_COLOR.unsorted} />
                        <span className="truncate">{c?.name ?? 'Choose'}</span>
                      </button>
                    </TagPicker>
                  </span>
                  <DeleteButton
                    className="hidden sm:order-5 sm:inline-flex"
                    label={`Delete the payment ${t.payee}`}
                    onClick={() => void askDelete({ title: `Delete the payment “${t.payee}”?`, detail: 'It comes off the month’s totals.', run: () => saveFinance('delete a payment', [], [t.txn.id]), done: 'Payment deleted' })}
                  />
                </li>
              );
            })}
          </ul>
        )}
        {list.length > shown && (
          <div className="border-t p-2 text-center">
            <Button variant="ghost" size="sm" onClick={() => setShown(shown + PAGE * 2)}>Show more ({(list.length - shown).toLocaleString()} left)</Button>
          </div>
        )}
      </Card>
    </div>
  );
}

/** The payees Sundial does not know, biggest first. One press sorts all their payments, now and later. */
function Sorter({ p }: { p: Picture }) {
  const m = useMoney();
  const [more, setMore] = useState(false);
  const groups = useMemo(() => toSort(p.tagged), [p.tagged]);
  if (!groups.length) return null;
  const sorted = p.tagged.filter((t) => t.tag).length;
  const list = groups.slice(0, more ? 40 : 5);
  return (
    <Card data-sorter>
      <div className="flex flex-wrap items-baseline gap-x-2 px-4 pt-3 pb-1">
        <h2 className="flex items-center gap-2 text-sm font-semibold"><Tags className="size-4 text-primary" /> {pluralize(groups.length, 'payee')} to sort</h2>
        <p className="text-xs text-muted-foreground">{Math.floor((sorted / p.tagged.length) * 100)}% of payments are sorted. One press sorts all from that payee, now and in later statements.</p>
      </div>
      <ul className="divide-y">
        {list.map((g) => (
          <SortRow key={`${g.dir}:${g.payee}`} g={g} p={p} amount={m.short(g.total)} />
        ))}
      </ul>
      {groups.length > 5 && (
        <div className="border-t p-1.5 text-center">
          <Button variant="ghost" size="sm" onClick={() => setMore(!more)}>{more ? 'Show fewer' : `Show more (${groups.length - 5})`}</Button>
        </div>
      )}
    </Card>
  );
}

function SortRow({ g, p, amount }: { g: PayeeGroup; p: Picture; amount: string }) {
  const chips = suggestTags(p.tagged, g.dir);
  const pick = (tag: string) => void setTag(p, { payee: g.payee }, g.dir, tag, true);
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2 text-[0.8rem]">
      <span className={cn('flex size-6 shrink-0 items-center justify-center rounded-full bg-muted [&_svg]:size-3.5', g.dir === 'in' && 'text-emerald-700 dark:text-emerald-400')} title={g.dir === 'in' ? 'Money in' : 'Money out'}>{g.dir === 'in' ? <ArrowDownLeft /> : <ArrowUpRight />}</span>
      <span className="min-w-32 flex-1" title={g.list[0].txn.text}>
        <span className="block truncate font-medium">{g.payee}</span>
        <span className="block text-[0.72rem] tabular-nums text-muted-foreground">{amount} {g.dir === 'in' ? 'in' : 'out'} · {g.list.length === 1 ? shortDate(g.list[0].txn.date) : pluralize(g.list.length, 'payment')}</span>
      </span>
      <span className="flex flex-wrap items-center gap-1.5">
        {chips.map((id) => {
          const t = p.tagById.get(id);
          return t ? (
            <button key={id} type="button" onClick={() => pick(id)} className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border bg-card px-2 text-[0.74rem] hover:border-primary/40 hover:bg-accent">
              <Dot color={GROUP_COLOR[t.group]} /> {t.name}
            </button>
          ) : null;
        })}
        <TagPicker tags={p.tags} value={null} dir={g.dir} payee={g.payee} others={1} onPick={pick} onCreate={createTag}>
          <Button variant="ghost" size="sm" aria-label={`Other category for ${g.payee}`}>Other…</Button>
        </TagPicker>
      </span>
    </li>
  );
}

