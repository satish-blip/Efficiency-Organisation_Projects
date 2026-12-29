/** Finances, third tab: everything owned on the left, everything owed on the right. */
import { useState } from 'react';
import { Landmark, Plus, Scale } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { AutoTextarea } from '@/components/ui/auto-textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, Input, NativeSelect } from '@/components/ui/input';
import { DeleteButton } from '@/components/common/DeleteButton';
import { getFinance, saveFinance, saveOne, useFinance } from '@/db/financeRepo';
import { askDelete } from '@/lib/deleteActions';
import { daysUntil, pluralize, todayISO } from '@/lib/utils';
import { OWE_META, OWN_META, PART_META } from '@/lib/finance/categories';
import { growthOf, monthsToPay } from '@/lib/finance/sums';
import { OWE_TYPES, OWN_TYPES, type OweItem, type OweType, type OwnItem, type OwnType } from '@/types/finance';
import { AmountInput, BarRow, Dot, monthLabel, spell, SplitBar, useMoney, type Picture } from './parts';

export type Editing = { side: 'own'; item: OwnItem | null } | { side: 'owe'; item: OweItem | null };

const colorOf = (t: OwnType) => { const part = OWN_META[t].part; return part ? PART_META[part].color : OWN_META[t].color; };

/** "as of 3 Nov" once an amount is over a month old, so old figures show themselves. */
function age(asOf: string): string | null {
  const days = -(daysUntil(asOf) ?? 0);
  return days > 45 ? `${pluralize(Math.round(days / 30.4), 'month')} old` : null;
}

export function askDeleteItem(i: OwnItem | OweItem, after?: () => void): Promise<boolean> {
  const lines = getFinance().txns.filter((t) => t.account === i.id);
  return askDelete({
    title: `Delete “${i.name}”?`,
    detail: lines.length ? `Its ${pluralize(lines.length, 'payment')} ${lines.length === 1 ? 'goes' : 'go'} with it.` : 'It comes off your net worth.',
    run: () => saveFinance('delete an item', [], [i.id, ...lines.map((t) => t.id)]),
    done: `Deleted “${i.name}”`,
    after,
  });
}

export function OwnAndOwe({ p, onEdit }: { p: Picture; onEdit: (e: Editing) => void }) {
  const owe = useFinance((d) => d.owe);
  const m = useMoney();
  const { now } = p;
  const month = todayISO();
  return (
    <div className="space-y-3">
      <Card className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <Scale className="size-4 text-primary" />
          <span className="text-[0.8rem] text-muted-foreground">Net worth</span>
          <b className="text-lg font-semibold tabular-nums">{m.full(now.net)}</b>
        </div>
        <div className="min-w-48 flex-1">
          <SplitBar label={`Own ${m.short(now.own)}, owe ${m.short(now.owe)}`} parts={[{ key: 'yours', value: Math.max(0, now.net), color: '#12a594', title: `Yours: ${m.full(Math.max(0, now.net))}` }, { key: 'owed', value: now.owe, color: '#f76b15', title: `Owed: ${m.full(now.owe)}` }]} />
          <p className="mt-1 flex gap-4 text-[0.72rem] text-muted-foreground"><span className="inline-flex items-center gap-1.5"><Dot color="#12a594" /> Yours</span><span className="inline-flex items-center gap-1.5"><Dot color="#f76b15" /> Still owed</span></p>
        </div>
      </Card>
      <div className="grid items-start gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>What you own <span className="ml-1 font-normal tabular-nums text-muted-foreground">{m.full(now.own)}</span></CardTitle>
            <Button size="sm" onClick={() => onEdit({ side: 'own', item: null })}><Plus /> Add</Button>
          </CardHeader>
          {now.types.length === 0 && <p className="px-4 pb-6 pt-3 text-center text-xs text-muted-foreground">Start with your bank account. A rough amount is fine.</p>}
          {now.types.map((t) => (
            <section key={t.type} className="border-t px-4 py-2 first-of-type:border-t-0">
              <BarRow label={OWN_META[t.type].label} value={t.total} most={now.own} color={colorOf(t.type)} amount={m.full(t.total)} note={`${Math.round((t.total / Math.max(1, now.own)) * 100)}%`} />
              <ul>
                {t.items.map((i) => (
                  <Line key={i.id} name={i.name} amount={m.full(i.amount)} facts={[i.monthly > 0 && `+${m.short(i.monthly)} a month`, `grows ${growthOf(i)}%`, age(i.asOf)]} onOpen={() => onEdit({ side: 'own', item: i })} onDelete={() => void askDeleteItem(i)} />
                ))}
              </ul>
            </section>
          ))}
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>What you owe <span className="ml-1 font-normal tabular-nums text-muted-foreground">{m.full(now.owe)}</span></CardTitle>
            <Button size="sm" variant="outline" onClick={() => onEdit({ side: 'owe', item: null })}><Plus /> Add</Button>
          </CardHeader>
          {owe.length === 0 && <p className="px-4 pb-6 pt-3 text-center text-xs text-muted-foreground">Loans and card balances go here. Nothing owed is a fine answer too.</p>}
          <ul className="px-4 pb-3">
            {owe.map((i) => {
              const left = i.payment > 0 ? monthsToPay(i.amount, i.rate, i.payment) : null;
              const end = left ? new Date(+month.slice(0, 4), +month.slice(5, 7) - 1 + left, 1) : null;
              const facts = [OWE_META[i.type].label, i.payment > 0 && `${m.short(i.payment)} a month`, i.rate > 0 && `${i.rate}%`, end && i.amount > 0 && `paid off ${monthLabel(`${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}`)} (${spell(left!)})`, i.payment > 0 && left === null && 'the payment does not cover the interest', age(i.asOf)];
              return <Line key={i.id} name={i.name} amount={m.full(i.amount)} facts={facts} onOpen={() => onEdit({ side: 'owe', item: i })} onDelete={() => void askDeleteItem(i)} />;
            })}
          </ul>
        </Card>
      </div>
    </div>
  );
}

function Line({ name, amount, facts, onOpen, onDelete }: { name: string; amount: string; facts: (string | false | null | undefined)[]; onOpen: () => void; onDelete: () => void }) {
  return (
    <li className="-mx-2 flex items-center gap-1 rounded-md hover:bg-accent">
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 text-left text-[0.8rem] focus-visible:outline-offset-[-2px]">
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium" title={name}>{name}</span>
          <span className="block text-[0.7rem] text-muted-foreground">{facts.filter(Boolean).join(' · ')}</span>
        </span>
        <span className="shrink-0 tabular-nums">{amount}</span>
      </button>
      <DeleteButton label={`Delete ${name}`} onClick={onDelete} />
    </li>
  );
}

/** Add or change one thing. Three answers are enough: what it is, its name and the amount. */
export function ItemDialog({ editing, onClose }: { editing: Editing; onClose: () => void }) {
  const { side, item } = editing;
  const [type, setType] = useState<OwnType | OweType>(item?.type ?? (side === 'own' ? 'cash' : 'home'));
  const [name, setName] = useState(item?.name ?? '');
  const [amount, setAmount] = useState<number | null>(item?.amount ?? null);
  const [monthly, setMonthly] = useState<number | null>((side === 'own' ? editing.item?.monthly : editing.item?.payment) || null);
  const [rate, setRate] = useState(String((side === 'own' ? editing.item?.growth : editing.item?.rate || null) ?? ''));
  const [asOf, setAsOf] = useState(item?.asOf ?? todayISO());
  const [touchedDate, setTouchedDate] = useState(false);
  const [note, setNote] = useState(item?.note ?? '');
  const [more, setMore] = useState(!!item);
  const own = side === 'own';
  const kind = own ? OWN_META[type as OwnType].label : OWE_META[type as OweType].label;
  const percent = rate.trim() === '' ? null : Number(rate.replace(',', '.'));
  const badRate = percent !== null && !(percent >= -50 && percent <= 100);
  const ok = amount !== null && amount >= 0 && !badRate && !!asOf;

  const save = async () => {
    if (!ok) return;
    const base = { id: item?.id, createdAt: item?.createdAt, name: name.trim() || kind, amount: amount!, note: note.trim(), asOf: item && !touchedDate && amount !== item.amount ? todayISO() : asOf };
    await saveOne(item ? 'change an item' : 'add an item', own ? { ...base, kind: 'own', type: type as OwnType, monthly: monthly ?? 0, growth: percent } : { ...base, kind: 'owe', type: type as OweType, payment: monthly ?? 0, rate: percent ?? 0 });
    onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <DialogHeader>
            <DialogTitle>{item ? item.name : own ? 'Add something you own' : 'Add something you owe'}</DialogTitle>
            <DialogDescription>{own ? OWN_META[type as OwnType].hint : 'What is still left to pay, not the amount first borrowed.'}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 px-5 pb-4 sm:grid-cols-2">
            <Field label="What is it?">
              {own ? (
                <NativeSelect value={type as OwnType} onChange={setType} options={OWN_TYPES.map((t) => ({ value: t, label: OWN_META[t].label }))} />
              ) : (
                <NativeSelect value={type as OweType} onChange={setType} options={OWE_TYPES.map((t) => ({ value: t, label: OWE_META[t].label }))} />
              )}
            </Field>
            <Field label={own ? 'Worth now' : 'Left to pay'}>
              <AmountInput autoFocus={!item} value={amount} onChange={setAmount} placeholder="0" />
            </Field>
            <Field label="Name" className="sm:col-span-2">
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={kind} maxLength={80} />
            </Field>
            <Field label={own ? 'Added every month' : 'Paid every month'} hint={own ? 'Used to look ahead under Plan.' : undefined}>
              <AmountInput value={monthly} onChange={setMonthly} placeholder="0" />
            </Field>
            <Field label={own ? 'Growth a year, %' : 'Interest a year, %'} error={badRate ? 'A number such as 7.5' : null} hint={own ? 'Leave it empty for a cautious usual figure.' : undefined}>
              <Input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder={own ? `${OWN_META[type as OwnType].growth} (usual)` : '0'} />
            </Field>
            {more ? (
              <>
                <Field label="Amount as of">
                  <Input type="date" value={asOf} max={todayISO()} onChange={(e) => { setAsOf(e.target.value); setTouchedDate(true); }} />
                </Field>
                <Field label="Note" className="sm:col-span-2">
                  <AutoTextarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Such as when a deposit ends" />
                </Field>
              </>
            ) : (
              <button type="button" className="justify-self-start text-xs text-primary hover:underline" onClick={() => setMore(true)}>Date and note</button>
            )}
          </div>
          <DialogFooter>
            {item && <Button type="button" variant="ghost" className="mr-auto text-destructive" onClick={() => void askDeleteItem(item, onClose)}>Delete</Button>}
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={!ok}><Landmark /> Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
