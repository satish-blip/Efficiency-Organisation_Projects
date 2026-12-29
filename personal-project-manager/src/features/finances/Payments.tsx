/** Finances, second tab: every payment, and a quick way to sort the ones Sundial does not know. */
import { useDeferredValue, useMemo, useRef, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, CopyCheck, Database, FileSpreadsheet, ListChecks, ReceiptText, Search, Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { EmptyState } from '@/components/ui/empty';
import { Input, NativeSelect } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { DeleteButton } from '@/components/common/DeleteButton';
import { saveFinance, useFinance } from '@/db/financeRepo';
import { undoEntry } from '@/store/history';
import { toast } from '@/store/toast';
import { askDelete } from '@/lib/deleteActions';
import { cn, downloadFile, formatDate, pluralize, shortDate, todayISO } from '@/lib/utils';
import { buildXlsx } from '@/lib/xlsx';
import { GROUP_COLOR, GROUP_LABEL } from '@/lib/finance/categories';
import { savedTwice } from '@/lib/finance/repeats';
import { basePayee, cents, dirOf, fixedAmounts, type How, type Tagged } from '@/lib/finance/tagging';
import { Dot, monthLabel, PayeeName, useMoney, type Picture } from './parts';
import { Sorter } from './Sorter';
import { inGroup, sortLines, sortPayees, type PayeeRef } from './sorting';
import { TagPicker, type Scope } from './TagPicker';

/** Rows drawn at a time: a year of payments opens at once. */
const PAGE = 150;

/** What the list shows when it is opened from elsewhere, such as a category in Reports. */
export interface PaymentFilter {
  month?: string;
  /** A category's id, "none" for unsorted ones, or "g:needs" for a whole group. */
  tag?: string;
}

const HOW: Record<How, string> = { you: 'Chosen for this payment', rule: 'Your choice for this payee', known: 'Recognised by Sundial', like: 'The same as another payment of this amount or address', none: 'Not sorted yet' };

export function Payments({ p, start, onImport }: { p: Picture; start: PaymentFilter; onImport: (file?: File) => void }) {
  const { own, owe, txns } = useFinance((d) => d);
  const m = useMoney();
  const [find, setFind] = useState('');
  const [month, setMonth] = useState(start.month ?? '');
  const [tag, setTagFilter] = useState(start.tag ?? '');
  const [account, setAccount] = useState('');
  const [payee, setPayee] = useState<PayeeRef | null>(null);
  const [ticking, setTicking] = useState(false);
  const [ticks, setTicks] = useState<Set<string>>(new Set());
  const [shown, setShown] = useState(PAGE);
  const box = useRef<HTMLDivElement>(null);
  const q = useDeferredValue(find.trim().toLowerCase());
  const accounts = useMemo(() => new Map([...own, ...owe].map((i) => [i.id, i.name])), [own, owe]);
  const used = useMemo(() => new Set(txns.map((t) => t.account)), [txns]);
  const months = useMemo(() => p.flows.map((f) => f.month).reverse(), [p.flows]);
  /** For each payee: how many payments, how many of each amount, and whether they are in more than one category. */
  const payees = useMemo(() => {
    const n = new Map<string, { count: number; amounts: Map<number, number>; tags: Set<string | null> }>();
    for (const t of p.tagged) {
      const k = `${dirOf(t.txn.amount)}:${t.payee}`;
      const of = n.get(k) ?? n.set(k, { count: 0, amounts: new Map(), tags: new Set() }).get(k)!;
      of.count++;
      of.amounts.set(cents(t.txn.amount), (of.amounts.get(cents(t.txn.amount)) ?? 0) + 1);
      of.tags.add(t.tag);
    }
    return n;
  }, [p.tagged]);
  const list = useMemo(
    () =>
      p.tagged.filter(
        (t) =>
          (!payee || inGroup(t, payee)) &&
          (!month || t.txn.date.startsWith(month)) &&
          (!account || t.txn.account === account) &&
          (!tag || (tag === 'none' ? !t.tag : tag.startsWith('g:') ? !!t.tag && p.tagById.get(t.tag)?.group === tag.slice(2) : t.tag === tag)) &&
          (!q || t.txn.text.toLowerCase().includes(q) || t.payee.toLowerCase().includes(q)),
      ),
    [p.tagged, p.tagById, payee, month, account, tag, q],
  );
  const total = useMemo(() => list.reduce((n, t) => (t.txn.amount >= 0 ? { ...n, in: n.in + t.txn.amount } : { ...n, out: n.out - t.txn.amount }), { in: 0, out: 0 }), [list]);
  const twice = useMemo(() => savedTwice(txns), [txns]);
  const filter = (set: (v: string) => void) => (v: string) => {
    set(v);
    setShown(PAGE);
    setTicks(new Set());
  };
  /** Show one payee's payments in the list, whatever it was showing. */
  const open = (g: PayeeRef | null) => {
    setPayee(g);
    setFind('');
    setMonth('');
    setTagFilter('');
    setAccount('');
    setShown(PAGE);
    setTicks(new Set());
    setTicking(!!g);
    if (g) requestAnimationFrame(() => {
      box.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      box.current?.focus({ preventScroll: true });
    });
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

  /** Which payments a choice made on one line can be for. */
  const scopesOf = (t: Tagged): { scopes: { id: Scope; label: string }[]; start: Scope } => {
    const dir = dirOf(t.txn.amount);
    const of = payees.get(`${dir}:${t.payee}`);
    const same = of?.amounts.get(cents(t.txn.amount)) ?? 1;
    const to = dir === 'in' ? 'from' : 'to';
    if (!of || of.count < 2) return { scopes: [], start: 'all' };
    const some = same > 1 && same < of.count;
    return {
      scopes: [
        { id: 'all', label: `All ${of.count} payments ${to} ${t.payee}, and new ones` },
        ...(some ? [{ id: 'amount' as const, label: `The ${same} of ${m.exact(Math.abs(t.txn.amount))}, and new ones of that amount` }] : []),
        { id: 'one', label: 'Only this payment' },
      ],
      // A payee already in two categories: "all" would undo that, so it has to be asked for.
      start: of.tags.size > 1 && !(of.tags.size === 2 && of.tags.has(null)) ? (some ? 'amount' : 'one') : 'all',
    };
  };
  const choose = (t: Tagged, id: string, scope: Scope) => {
    const of = { payee: t.payee, dir: dirOf(t.txn.amount) };
    if (scope === 'one') void sortLines(p, [t], id);
    else void sortPayees(p, [{ of: scope === 'amount' ? { ...of, amount: Math.abs(t.txn.amount) } : of, tag: id }], true);
  };

  const ticked = list.filter((t) => ticks.has(t.txn.id));
  const tick = (ts: Tagged[], on: boolean) =>
    setTicks((had) => {
      const next = new Set(had);
      for (const t of ts) if (on) next.add(t.txn.id);
      else next.delete(t.txn.id);
      return next;
    });
  return (
    <div className="space-y-3">
      {twice.length > 0 && (
        <Card data-twice className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5">
          <CopyCheck className="size-4 text-primary" />
          <p className="min-w-0 flex-1 text-[0.8rem]"><b className="font-semibold">{pluralize(twice.length, 'payment')} {twice.length === 1 ? 'is' : 'are'} here twice</b> <span className="text-muted-foreground">from statements that cover the same days, so {twice.length === 1 ? 'it counts' : 'they count'} double.</span></p>
          <Button size="sm" variant="outline" onClick={() => void saveFinance('remove repeated payments', [], twice.map((t) => t.id)).then((entry) => entry && toast(`${pluralize(twice.length, 'repeated payment')} removed`, { action: { label: 'Undo', onClick: () => void undoEntry(entry) } }))}>Remove the repeats</Button>
        </Card>
      )}
      <Sorter p={p} onOpen={open} />
      <Card ref={box} tabIndex={-1} data-payments className="scroll-mt-14 overflow-hidden outline-none">
        {payee && <PayeePanel p={p} of={payee} onOpen={open} />}
        <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
          <div className="relative min-w-40 flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input value={find} onChange={(e) => filter(setFind)(e.target.value)} placeholder={payee ? 'Search these payments' : 'Search payments'} aria-label="Search payments" className="pl-8" />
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
          <Button variant="outline" size="icon" aria-label="Tick several payments" title="Tick several payments" aria-pressed={ticking} className={cn(ticking && 'border-primary/50 bg-primary/10 text-primary')} onClick={() => { setTicking(!ticking); setTicks(new Set()); }}><ListChecks /></Button>
          <Kept accounts={accounts} />
          <Button variant="outline" size="icon" aria-label="Export to Excel" title="Export to Excel" onClick={exportExcel}><FileSpreadsheet /></Button>
        </div>
        <div className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1 text-[0.72rem] text-muted-foreground">
          {ticking && list.length > 0 && <Checkbox aria-label={`Tick all ${list.length}`} title={`Tick all ${list.length}`} checked={ticked.length === list.length ? true : ticked.length ? 'indeterminate' : false} onCheckedChange={(c) => tick(list, c === true)} />}
          <p className="tabular-nums">{[pluralize(list.length, 'payment'), total.in ? `${m.full(total.in)} in` : '', total.out ? `${m.full(total.out)} out` : ''].filter(Boolean).join(' · ')}</p>
          {ticked.length > 0 && (
            <TagPicker tags={p.tags} value={null} dir={ticked.every((t) => t.txn.amount >= 0) ? 'in' : 'out'} onPick={(id) => void sortLines(p, ticked, id).then(() => setTicks(new Set()))} onFollow={ticked.some((t) => t.how === 'you') ? () => void sortLines(p, ticked, null).then(() => setTicks(new Set())) : undefined}>
              <Button size="sm" variant="outline" className="ml-auto">Put {ticked.length === 1 ? 'it' : `these ${ticked.length}`} in…</Button>
            </TagPicker>
          )}
          {(month || tag) && !payee && !ticked.length && <Button size="sm" variant="ghost" className="ml-auto" onClick={() => open(null)}><X /> Show all payments</Button>}
        </div>
        {list.length === 0 ? (
          <p className="px-4 pb-6 pt-3 text-center text-xs text-muted-foreground">Nothing matches.</p>
        ) : (
          <ul className="divide-y border-t">
            {list.slice(0, shown).map((t) => {
              const c = t.tag ? p.tagById.get(t.tag) : null;
              const dir = dirOf(t.txn.amount);
              const { scopes, start: first } = scopesOf(t);
              return (
                <li key={t.txn.id} className="flex items-center gap-3 px-4 py-1.5 text-[0.8rem]">
                  {ticking && <Checkbox aria-label={`Tick ${t.payee}, ${shortDate(t.txn.date)}`} checked={ticks.has(t.txn.id)} onCheckedChange={(on) => tick([t], on === true)} />}
                  <div className="grid min-w-0 flex-1 grid-cols-[3.4rem_minmax(0,1fr)_auto] items-center gap-x-3 sm:grid-cols-[4.5rem_minmax(0,1fr)_11rem_7.5rem_1.75rem]">
                    <span className="text-[0.74rem] tabular-nums text-muted-foreground">{shortDate(t.txn.date)}</span>
                    <span className="min-w-0" title={t.txn.text}>
                      {payee ? (
                        <span className="block truncate font-medium"><PayeeName payee={t.payee} /></span>
                      ) : (
                        <button type="button" aria-label={`Show all payments ${dir === 'in' ? 'from' : 'to'} ${t.payee}`} onClick={() => open({ payee: t.payee, dir })} className="block max-w-full cursor-pointer truncate text-left font-medium decoration-primary/60 underline-offset-2 hover:underline"><PayeeName payee={t.payee} /></button>
                      )}
                      <span className="block truncate text-[0.7rem] text-muted-foreground">{t.txn.text}</span>
                    </span>
                    <span className={cn('text-right tabular-nums sm:order-4', dir === 'in' && 'text-emerald-700 dark:text-emerald-400')}>{dir === 'in' ? '+' : ''}{m.exact(t.txn.amount)}</span>
                    <span className="col-start-2 min-w-0 sm:order-3 sm:col-start-auto">
                      <TagPicker tags={p.tags} value={t.tag} dir={dir} scopes={scopes} start={first} onPick={(id, scope) => choose(t, id, scope)} onFollow={t.how === 'you' && scopes.length ? () => void sortLines(p, [t], null) : undefined}>
                        <button type="button" title={HOW[t.how]} aria-label={`Category of ${t.payee}: ${c?.name ?? 'not sorted'}`} className={cn('inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-md border px-2 py-0.5 text-[0.72rem] hover:bg-accent', !c && 'border-dashed text-muted-foreground')}>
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
                  </div>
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

const pill = 'h-6 max-w-full cursor-pointer truncate rounded-md border bg-card px-2 text-[0.72rem] tabular-nums hover:bg-accent';
const pillOn = 'border-primary/50 bg-primary/10 font-medium text-primary hover:bg-primary/10';

/** Above the list while it shows one payee: what is in it, its repeated amounts, and one button that sorts it all. */
function PayeePanel({ p, of, onOpen }: { p: Picture; of: PayeeRef; onOpen: (g: PayeeRef | null) => void }) {
  const m = useMoney();
  const whole: PayeeRef = { payee: of.payee, dir: of.dir };
  const { all, amounts, kinds } = useMemo(() => {
    const all = p.tagged.filter((t) => t.payee === of.payee && dirOf(t.txn.amount) === of.dir);
    // Other kinds of bills paid through the same app.
    const base = basePayee(of.payee);
    const kinds = new Map<string, number>();
    for (const t of p.tagged) if (basePayee(t.payee) === base && dirOf(t.txn.amount) === of.dir) kinds.set(t.payee, (kinds.get(t.payee) ?? 0) + 1);
    return { all, amounts: fixedAmounts(all).slice(0, 5), kinds: [...kinds].sort((a, b) => b[1] - a[1]) };
  }, [p.tagged, of.payee, of.dir]);
  const lines = all.filter((t) => inGroup(t, of));
  const total = lines.reduce((n, t) => n + Math.abs(t.txn.amount), 0);
  const tags = new Set(lines.map((t) => t.tag));
  const split = amounts.length > 0 && amounts.reduce((n, a) => n + a.list.length, 0) < all.length;
  const rest = amounts.map((a) => a.amount);
  return (
    <div data-payee-panel className="space-y-2 border-b bg-primary/5 px-4 py-2.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className={cn('flex size-6 shrink-0 items-center justify-center rounded-full bg-card [&_svg]:size-3.5', of.dir === 'in' && 'text-emerald-700 dark:text-emerald-400')}>{of.dir === 'in' ? <ArrowDownLeft /> : <ArrowUpRight />}</span>
        <div className="min-w-32 flex-1">
          <h2 className="truncate text-sm font-semibold" title={of.payee}><PayeeName payee={of.payee} /></h2>
          <p className="text-[0.72rem] tabular-nums text-muted-foreground">
            {pluralize(lines.length, 'payment')}{of.amount !== undefined ? ` of ${m.exact(of.amount)}` : of.not ? ' of other amounts' : ''}, {m.short(total)} {of.dir === 'in' ? 'in' : 'out'}. {tags.size === 1 ? (p.tagById.get([...tags][0] ?? '')?.name ?? 'Not sorted yet') : `In ${tags.size} categories`}.
          </p>
        </div>
        <TagPicker tags={p.tags} value={tags.size === 1 ? [...tags][0] : null} dir={of.dir} onPick={(id) => void sortPayees(p, [{ of, tag: id }], true)}>
          <Button size="sm" variant="outline">Put {lines.length === 1 ? 'it' : `all ${lines.length}`} in…</Button>
        </TagPicker>
        <Button size="sm" variant="ghost" onClick={() => onOpen(null)}><X /> Show all payments</Button>
      </div>
      {split && (
        <div role="group" aria-label="Amounts" className="flex flex-wrap items-center gap-1">
          <span className="mr-1 text-[0.72rem] text-muted-foreground">Split by amount</span>
          <button type="button" aria-pressed={of.amount === undefined && !of.not} onClick={() => onOpen(whole)} className={cn(pill, of.amount === undefined && !of.not && pillOn)}>All {all.length}</button>
          {amounts.map((a) => (
            <button key={a.amount} type="button" aria-pressed={of.amount === a.amount} onClick={() => onOpen({ ...whole, amount: a.amount })} className={cn(pill, of.amount === a.amount && pillOn)}>{m.exact(a.amount)} every month · {a.list.length}</button>
          ))}
          <button type="button" aria-pressed={!!of.not} onClick={() => onOpen({ ...whole, not: rest })} className={cn(pill, of.not && pillOn)}>Other amounts · {all.filter((t) => inGroup(t, { ...whole, not: rest })).length}</button>
        </div>
      )}
      {kinds.length > 1 && (
        <div role="group" aria-label="Kinds of bills" className="flex flex-wrap items-center gap-1">
          <span className="mr-1 text-[0.72rem] text-muted-foreground">Paid through {basePayee(of.payee)}</span>
          {kinds.map(([name, n]) => (
            <button key={name} type="button" aria-pressed={name === of.payee} onClick={() => onOpen({ payee: name, dir: of.dir })} className={cn(pill, name === of.payee && pillOn)}>{name === basePayee(name) ? 'Everything else' : name.slice(basePayee(name).length + 3)} · {n}</button>
          ))}
        </div>
      )}
    </div>
  );
}

/** What is kept in the app: which days each account covers, and what each statement added. */
function Kept({ accounts }: { accounts: Map<string, string> }) {
  const { txns, imports } = useFinance((d) => d);
  const by = useMemo(() => {
    const out = new Map<string, { n: number; from: string; to: string }>();
    for (const t of txns) {
      const a = out.get(t.account) ?? out.set(t.account, { n: 0, from: t.date, to: t.date }).get(t.account)!;
      a.n++;
      if (t.date < a.from) a.from = t.date;
      if (t.date > a.to) a.to = t.date;
    }
    return [...out];
  }, [txns]);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="icon" aria-label="Statements kept" title="Statements kept"><Database /></Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 space-y-3 text-[0.78rem]">
        <div>
          <p className="font-semibold">Kept in Sundial</p>
          <p className="text-[0.72rem] text-muted-foreground">Encrypted on this device. Import the next statement when you like: payments that are here already are left out.</p>
        </div>
        <ul className="space-y-1.5">
          {by.map(([id, a]) => (
            <li key={id}>
              <span className="block truncate font-medium">{accounts.get(id) ?? 'Account'}</span>
              <span className="text-muted-foreground tabular-nums">{pluralize(a.n, 'payment')}, {formatDate(a.from)} to {formatDate(a.to)}</span>
            </li>
          ))}
        </ul>
        {imports.length > 0 && (
          <div className="border-t pt-2">
            <p className="mb-1 text-[0.72rem] font-semibold text-muted-foreground">Statements</p>
            <ul className="max-h-52 space-y-1.5 overflow-y-auto">
              {[...imports].reverse().map((i) => (
                <li key={i.id} className="tabular-nums">
                  {formatDate(i.from)} to {formatDate(i.to)}
                  <span className="block text-[0.72rem] text-muted-foreground">{i.added} added{i.repeats ? `, ${pluralize(i.repeats, 'repeat')} left out` : ''}. {accounts.get(i.account) ?? 'Account'}, imported {formatDate(i.createdAt.slice(0, 10))}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
