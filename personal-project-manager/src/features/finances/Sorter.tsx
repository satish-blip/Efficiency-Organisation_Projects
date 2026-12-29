/** The payees Sundial does not know, biggest first: sort one with a press, or many together. */
import { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Tags } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { cn, pluralize, shortDate } from '@/lib/utils';
import { GROUP_COLOR } from '@/lib/finance/categories';
import { groupKey, guessTags, suggestTags, toSort, type Guess, type PayeeGroup } from '@/lib/finance/tagging';
import { Dot, PayeeName, useMoney, type Picture } from './parts';
import { sortPayees, type PayeeRef } from './sorting';
import { TagPicker } from './TagPicker';

type View = 'all' | 'guess' | 'monthly' | 'person' | 'shop' | 'small';
/** Rows drawn before "Show more", and after it. */
const FEW = 5;
const MANY = 60;
/** What counts as a small payment, in the person's own money. */
const smallOf = (currency: string) => (currency === 'INR' ? 500 : currency === 'JPY' ? 1500 : 10);

export function Sorter({ p, onOpen }: { p: Picture; onOpen: (g: PayeeRef) => void }) {
  const m = useMoney();
  const [more, setMore] = useState(false);
  const [view, setView] = useState<View>('all');
  const [ticks, setTicks] = useState<Set<string>>(new Set());
  const groups = useMemo(() => toSort(p.tagged), [p.tagged]);
  const guesses = useMemo(() => guessTags(groups), [groups]);
  const small = smallOf(m.currency);
  const views = useMemo(() => {
    const all: { id: View; label: string; hint: string; list: PayeeGroup[] }[] = [
      { id: 'all', label: 'All', hint: 'Every payee without a category', list: groups },
      { id: 'guess', label: 'Suggested', hint: 'Sundial has a good idea where these belong', list: groups.filter((g) => guesses.has(groupKey(g))) },
      { id: 'monthly', label: 'Every month', hint: 'Paid about once a month, such as a loan or rent', list: groups.filter((g) => g.monthly) },
      { id: 'person', label: 'People', hint: 'Paid at a person’s own address', list: groups.filter((g) => g.side === 'person') },
      { id: 'shop', label: 'Shops', hint: 'Paid at a shop’s address or QR code', list: groups.filter((g) => g.side === 'shop') },
      { id: 'small', label: `Under ${m.hidden ? 'a small amount' : m.short(small)}`, hint: 'Small in total: quick to put in one category together', list: groups.filter((g) => g.total < small) },
    ];
    return all.filter((v) => v.id === 'all' || (v.list.length > 0 && v.list.length < groups.length));
  }, [groups, guesses, small, m]);
  if (!groups.length) return null;

  const now = views.find((v) => v.id === view) ?? views[0];
  const ticked = now.list.filter((g) => ticks.has(groupKey(g)));
  const list = now.list.slice(0, more ? MANY : FEW);
  const sorted = p.tagged.filter((t) => t.tag).length;
  const tick = (gs: PayeeGroup[], on: boolean) =>
    setTicks((had) => {
      const next = new Set(had);
      for (const g of gs) if (on) next.add(groupKey(g));
      else next.delete(groupKey(g));
      return next;
    });
  const total = ticked.reduce((n, g) => n + g.total, 0);
  return (
    <Card data-sorter>
      <div className="flex flex-wrap items-baseline gap-x-2 px-4 pt-3 pb-1">
        <h2 className="flex items-center gap-2 text-sm font-semibold"><Tags className="size-4 text-primary" /> {pluralize(groups.length, 'payee')} to sort</h2>
        <p className="text-xs text-muted-foreground">{Math.floor((sorted / p.tagged.length) * 100)}% of payments are sorted. One press sorts all from that payee, now and in later statements. Press a name to see its payments.</p>
      </div>
      {groups.length > FEW && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b px-4 pt-1 pb-2">
          <span role="group" aria-label="Which payees" className="flex flex-wrap gap-1">
            {views.map((v) => (
              <button key={v.id} type="button" title={v.hint} aria-pressed={v.id === now.id} onClick={() => { setView(v.id); setTicks(new Set()); }} className={cn('h-6 cursor-pointer rounded-md border px-2 text-[0.72rem] hover:bg-accent', v.id === now.id && 'border-primary/50 bg-primary/10 font-medium text-primary hover:bg-primary/10')}>
                {v.label} <span className="tabular-nums opacity-70">{v.list.length}</span>
              </button>
            ))}
          </span>
          <span className="ml-auto flex flex-wrap items-center gap-2 text-[0.75rem]">
            {now.id === 'guess' && !ticked.length && (
              <Button size="sm" variant="outline" onClick={() => void sortPayees(p, now.list.map((g) => ({ of: g, tag: guesses.get(groupKey(g))!.tag })), false)}>Use {now.list.length === 1 ? 'this suggestion' : `these ${now.list.length} suggestions`}</Button>
            )}
            {ticked.length > 0 && (
              <TagPicker tags={p.tags} value={null} dir={ticked.every((g) => g.dir === 'in') ? 'in' : 'out'} onPick={(tag) => void sortPayees(p, ticked.map((g) => ({ of: g, tag })), false).then(() => setTicks(new Set()))}>
                <Button size="sm" variant="outline">Put {ticked.length === 1 ? 'it' : `these ${ticked.length}`} in… <span className="font-normal text-muted-foreground tabular-nums">{m.short(total)}</span></Button>
              </TagPicker>
            )}
            <label className="flex cursor-pointer items-center gap-1.5">
              <Checkbox checked={ticked.length === now.list.length ? true : ticked.length ? 'indeterminate' : false} onCheckedChange={(c) => tick(now.list, c === true)} />
              {ticked.length ? `${ticked.length} ticked` : `Tick all ${now.list.length}`}
            </label>
          </span>
        </div>
      )}
      <ul className="divide-y">
        {list.map((g) => (
          <SortRow key={groupKey(g)} g={g} p={p} guess={guesses.get(groupKey(g))} onOpen={() => onOpen({ payee: g.payee, dir: g.dir, amount: g.amount, not: g.not })} ticked={groups.length > FEW ? ticks.has(groupKey(g)) : null} onTick={(on) => tick([g], on)} />
        ))}
      </ul>
      {now.list.length > FEW && (
        <div className="border-t p-1.5 text-center">
          <Button variant="ghost" size="sm" onClick={() => setMore(!more)}>{more ? 'Show fewer' : `Show more (${now.list.length - FEW})`}</Button>
          {more && now.list.length > MANY && <span className="text-[0.72rem] text-muted-foreground">The {MANY} biggest of {now.list.length}</span>}
        </div>
      )}
    </Card>
  );
}

function SortRow({ g, p, guess, onOpen, ticked, onTick }: { g: PayeeGroup; p: Picture; guess: Guess | undefined; onOpen: () => void; ticked: boolean | null; onTick: (on: boolean) => void }) {
  const m = useMoney();
  const chips = suggestTags(g, guess);
  const pick = (tag: string) => void sortPayees(p, [{ of: g, tag }], false);
  const n = g.list.length === 1 ? shortDate(g.list[0].txn.date) : pluralize(g.list.length, 'payment');
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2 text-[0.8rem]">
      {ticked !== null && <Checkbox aria-label={`Tick ${g.payee}`} checked={ticked} onCheckedChange={(c) => onTick(c === true)} />}
      <button type="button" onClick={onOpen} title={`Show ${g.list.length === 1 ? 'this payment' : `these ${g.list.length} payments`} below\n${g.list[0].txn.text}`} aria-label={`Show the payments ${g.dir === 'in' ? 'from' : 'to'} ${g.payee}`} className="group -mx-1.5 flex min-w-32 flex-1 cursor-pointer items-center gap-3 rounded-md px-1.5 py-0.5 text-left hover:bg-accent">
        <span className={cn('flex size-6 shrink-0 items-center justify-center rounded-full bg-muted group-hover:bg-primary group-hover:text-primary-foreground [&_svg]:size-3.5', g.dir === 'in' && 'text-emerald-700 dark:text-emerald-400')}>{g.dir === 'in' ? <ArrowDownLeft /> : <ArrowUpRight />}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium decoration-primary/60 underline-offset-2 group-hover:underline"><PayeeName payee={g.payee} /></span>
          <span className="block truncate text-[0.72rem] tabular-nums text-muted-foreground">
            {g.amount !== undefined ? `${m.exact(g.amount)} ${g.dir === 'in' ? 'in' : 'out'} every month · ${n}` : `${m.short(g.total)} ${g.dir === 'in' ? 'in' : 'out'} · ${n}${g.not ? ' of other amounts' : ''}`}
          </span>
        </span>
      </button>
      <span className="flex flex-wrap items-center gap-1.5">
        {chips.map((id) => {
          const t = p.tagById.get(id);
          const likely = guess?.tag === id;
          return t ? (
            <button key={id} type="button" title={likely ? guess.why : undefined} onClick={() => pick(id)} className={cn('inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border bg-card px-2 text-[0.74rem] hover:border-primary/40 hover:bg-accent', likely && 'border-primary/50 bg-primary/10 font-medium')}>
              <Dot color={GROUP_COLOR[t.group]} /> {t.name}
            </button>
          ) : null;
        })}
        <TagPicker tags={p.tags} value={null} dir={g.dir} onPick={pick}>
          <Button variant="ghost" size="sm" aria-label={`Other category for ${g.payee}`}>Other…</Button>
        </TagPicker>
      </span>
    </li>
  );
}
