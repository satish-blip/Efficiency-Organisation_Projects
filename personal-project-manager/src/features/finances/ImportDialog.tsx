/** Bring in a statement: what was found is shown first, and nothing is saved until the person says so. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { CircleCheck, CopyCheck, FileUp, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, Input, NativeSelect } from '@/components/ui/input';
import { Segmented } from '@/components/ui/tabs';
import { financeRecord, getFinance, saveFinance, useFinance } from '@/db/financeRepo';
import { undoEntry } from '@/store/history';
import { toast } from '@/store/toast';
import { cn, formatDate, pluralize, shortDate } from '@/lib/utils';
import { allTags, tagByName } from '@/lib/finance/categories';
import { dateOrder, findColumns, readGrids, readStatement, usable, type Columns, type DayFirst, type Field as Col, type Grid } from '@/lib/finance/statement';
import { accountOf, findRepeats, type Repeat } from '@/lib/finance/repeats';
import { dirOf, holderNames, payeeOf, ruleKey, tagAll } from '@/lib/finance/tagging';
import type { CustomTag, FinanceRecord, TagRule, Txn } from '@/types/finance';
import { useMoney } from './parts';

const NEW_BANK = 'new-bank';
const NEW_CARD = 'new-card';
const COLS: { id: Col; label: string }[] = [{ id: 'date', label: 'Date' }, { id: 'text', label: 'Description' }, { id: 'out', label: 'Money out' }, { id: 'in', label: 'Money in' }, { id: 'amount', label: 'Amount (one column)' }, { id: 'balance', label: 'Balance' }];

const asked = (name: string) => (/card|visa|master|amex/i.test(name) ? NEW_CARD : NEW_BANK);

export function ImportDialog({ file: given, onClose, onDone }: { file: File | null; onClose: () => void; onDone: () => void }) {
  const { own, owe, txns } = useFinance((d) => d);
  const m = useMoney();
  const picker = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [grid, setGrid] = useState<Grid | null>(null);
  const [columns, setColumns] = useState<Columns | null>(null);
  const [error, setError] = useState('');
  const [order, setOrder] = useState<DayFirst>('dmy');
  const [swap, setSwap] = useState(false);
  const [adjust, setAdjust] = useState(false);
  const [account, setAccount] = useState('');
  const [title, setTitle] = useState('');
  const [setBalance, setSetBalance] = useState(true);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);

  const banks = own.filter((i) => i.type === 'cash');
  const cards = owe.filter((i) => i.type === 'card');

  const take = async (f: File | undefined | null) => {
    if (!f) return;
    setError('');
    setBusy(true);
    try {
      const grids = await readGrids(new Uint8Array(await f.arrayBuffer()));
      if (!grids.length) throw new Error('There is no table in this file. Download the statement from your bank as Excel or CSV.');
      const found = grids.map((g) => ({ g, c: findColumns(g) }));
      const best = found.find((x) => x.c) ?? found.sort((a, b) => b.g.length - a.g.length)[0];
      setGrid(best.g);
      setColumns(best.c ?? { row: -1, at: {} });
      setOrder(best.c ? dateOrder(best.g, best.c).order : 'dmy');
      setAdjust(!best.c);
      setSwap(false);
      setName(f.name);
      // The account that has most of these lines already, or the only one there is.
      const known = best.c ? accountOf(readStatement(best.g, best.c, { order: dateOrder(best.g, best.c).order }).lines, getFinance().txns) : null;
      const guess = asked(f.name);
      const same = guess === NEW_CARD ? cards : banks;
      setAccount(known ?? (same.length === 1 ? same[0].id : guess));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'This file could not be read.');
      setGrid(null);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (given) void take(given);
    // Only for the file it was opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [given]);

  const onCard = account === NEW_CARD || cards.some((c) => c.id === account);
  const ready = !!grid && !!columns && usable(columns.at);
  const statement = useMemo(() => (ready ? readStatement(grid, columns, { order, swap, card: onCard }) : null), [ready, grid, columns, order, swap, onCard]);
  const sure = useMemo(() => (ready ? dateOrder(grid, columns).sure : true), [ready, grid, columns]);
  const { fresh, repeats } = useMemo(() => findRepeats(statement?.lines ?? [], txns.filter((t) => t.account === account)), [statement, txns, account]);
  /** Payments saved before that this file reads better: a sign that was wrong, or a text with less covered. */
  const fixes = useMemo(() => repeats.flatMap((r) => (r.fixed ? [r.fixed] : [])), [repeats]);
  const signs = repeats.filter((r) => r.fixed && r.fixed.amount !== r.txn.amount).length;

  /** The new records: payments, categories the file names, and rules learned from them. */
  const plan = useMemo(() => {
    const d = getFinance();
    const tags = allTags(d.tags);
    const newTags: CustomTag[] = [];
    const base = Date.now();
    const lines: Txn[] = fresh.map((l, i) => {
      let tag: string | null = null;
      if (l.category) {
        tag = tagByName(l.category, [...tags, ...newTags.map((t) => ({ id: t.id, name: t.name, group: t.group }))]);
        if (!tag) {
          const made = financeRecord({ kind: 'tag' as const, name: l.category.slice(0, 40), group: l.amount >= 0 ? ('income' as const) : ('wants' as const) });
          newTags.push(made);
          tag = made.id;
        }
      }
      // A later line of the same day sorts after the one before it.
      return financeRecord({ kind: 'txn' as const, account, date: l.date, text: l.text.slice(0, 400), amount: l.amount, balance: l.balance, key: l.key, tag, createdAt: new Date(base + i).toISOString() });
    });
    // A payee always put in one category becomes a rule, so later statements need no Category column.
    const seen = new Map<string, string | null>();
    for (const t of lines) if (t.tag) {
      const k = ruleKey(payeeOf(t.text), dirOf(t.amount));
      seen.set(k, seen.has(k) && seen.get(k) !== t.tag ? null : t.tag);
    }
    const had = new Set(d.rules.map((r) => ruleKey(r.payee, r.dir)));
    const rules: TagRule[] = [...seen].filter(([k, tag]) => tag && !had.has(k)).map(([k, tag]) => financeRecord({ kind: 'rule' as const, dir: k.startsWith('in:') ? ('in' as const) : ('out' as const), payee: k.slice(k.indexOf(':') + 1), tag: tag! }));
    const known = new Set([...tags.map((t) => t.id), ...newTags.map((t) => t.id)]);
    const holders = [...(d.prefs.names ?? []), ...holderNames(d.txns), ...(statement?.holders ?? [])];
    const sorted = tagAll(lines, [...d.rules, ...rules], () => onCard, (id) => known.has(id), holders).filter((t) => t.tag).length;
    return { lines, newTags, rules, sorted };
  }, [fresh, account, onCard, statement]);

  const existing = own.find((i) => i.id === account) ?? owe.find((i) => i.id === account);
  const closing = statement?.closing ?? null;
  const newer = !!statement && (!existing || statement.to >= existing.asOf);
  const canBalance = closing !== null && newer;
  const totals = fresh.reduce((n, l) => (l.amount >= 0 ? { ...n, in: n.in + l.amount } : { ...n, out: n.out - l.amount }), { in: 0, out: 0 });

  const save = async () => {
    if (!statement) return;
    setBusy(true);
    try {
      const put: FinanceRecord[] = [...plan.newTags, ...plan.rules];
      let id = account;
      const amount = canBalance && setBalance ? Math.abs(closing!) : null;
      if (existing) {
        if (amount !== null) put.push({ ...existing, amount, asOf: statement.to });
      } else {
        const label = title.trim() || (onCard ? 'My card' : 'My bank account');
        const made = onCard
          ? financeRecord({ kind: 'owe' as const, type: 'card' as const, name: label, amount: amount ?? 0, asOf: statement.to, rate: 0, payment: 0, note: '' })
          : financeRecord({ kind: 'own' as const, type: 'cash' as const, name: label, amount: amount ?? 0, asOf: statement.to, monthly: 0, growth: null, note: '' });
        id = made.id;
        put.push(made);
      }
      const { prefs } = getFinance();
      const names = [...new Set([...(prefs.names ?? []), ...statement.holders])];
      if (names.length > (prefs.names?.length ?? 0)) put.push(financeRecord({ ...prefs, names }) as FinanceRecord);
      put.push(financeRecord({ kind: 'import' as const, account: id, from: statement.from, to: statement.to, added: plan.lines.length, repeats: repeats.length }));
      const entry = await saveFinance('import a statement', [...put, ...fixes, ...plan.lines.map((t) => ({ ...t, account: id }))]);
      const left = plan.lines.length - plan.sorted;
      const said = [
        repeats.length ? `${pluralize(repeats.length, 'repeated payment')} left out${signs ? `, ${signs} corrected` : ''}.` : '',
        plan.lines.length ? (left ? `${plan.sorted} sorted already, ${left} to go.` : 'All of them are sorted.') : '',
      ];
      toast(plan.lines.length ? `${pluralize(plan.lines.length, 'payment')} imported` : `${pluralize(fixes.length, 'payment')} brought up to date`, { description: said.filter(Boolean).join(' '), duration: 12_000, action: entry ? { label: 'Undo', onClick: () => void undoEntry(entry) } : undefined });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The payments could not be saved.');
      setBusy(false);
    }
  };

  const width = grid ? Math.min(40, Math.max(...grid.slice(0, 60).map((r) => r.length))) : 0;
  const headings = grid && columns ? grid[Math.max(0, columns.row)] ?? [] : [];

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Import a statement</DialogTitle>
          <DialogDescription>{grid ? name : 'Excel or CSV from your bank or card. It is read on this device and never sent anywhere.'}</DialogDescription>
        </DialogHeader>
        <input ref={picker} type="file" accept=".csv,.xls,.xlsx,.tsv,.txt" className="hidden" aria-label="Statement file" onChange={(e) => { void take(e.target.files?.[0]); e.target.value = ''; }} />
        <div className="space-y-4 px-5 pb-4">
          {!grid && (
            <button
              type="button"
              onClick={() => picker.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setOver(true); }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setOver(false); void take(e.dataTransfer.files[0]); }}
              className={cn('flex w-full cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-10 text-[0.82rem] hover:bg-accent', over && 'border-primary bg-primary/5')}
            >
              <FileUp className="size-6 text-muted-foreground" />
              <span className="font-medium">{busy ? 'Reading…' : 'Drop the file here, or choose it'}</span>
            </button>
          )}
          {error && <p role="alert" className="flex gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-[0.8rem] text-destructive"><TriangleAlert className="mt-0.5 size-4 shrink-0" /> {error}</p>}

          {grid && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Account">
                  <NativeSelect value={account} onChange={setAccount} options={[...banks.map((i) => ({ value: i.id, label: i.name })), ...cards.map((i) => ({ value: i.id, label: `${i.name} (card)` })), { value: NEW_BANK, label: 'New bank account' }, { value: NEW_CARD, label: 'New credit card' }]} />
                </Field>
                {!existing && (
                  <Field label="Name">
                    <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={onCard ? 'My card' : 'My bank account'} maxLength={60} />
                  </Field>
                )}
              </div>

              {(adjust || !ready) && (
                <div className="space-y-3 rounded-lg border bg-muted/30 p-3">
                  <p className="text-[0.78rem]">{ready ? 'Which column is which?' : 'Sundial could not tell the columns apart. Point at the date, the description and the amounts.'}</p>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {COLS.map((c) => (
                      <Field key={c.id} label={c.label}>
                        <NativeSelect
                          value={columns?.at[c.id] === undefined ? '' : String(columns.at[c.id])}
                          placeholder="None"
                          onChange={(v) => setColumns((x) => ({ row: x?.row ?? -1, at: { ...x?.at, [c.id]: v === '' ? undefined : Number(v) } }))}
                          options={Array.from({ length: width }, (_, i) => ({ value: String(i), label: `${i + 1}. ${String(headings[i] ?? '').slice(0, 28) || 'Empty'}` }))}
                        />
                      </Field>
                    ))}
                  </div>
                  <label className="flex cursor-pointer items-center gap-2 text-[0.78rem]"><Checkbox checked={swap} onCheckedChange={(c) => setSwap(c === true)} /> Turn money in and money out around</label>
                </div>
              )}

              {statement && statement.lines.length === 0 && <p role="alert" className="text-[0.8rem] text-destructive">No payments were found with these columns.</p>}
              {statement && statement.lines.length > 0 && (
                <>
                  <div className="space-y-1 text-[0.82rem]">
                    <p>
                      <b className="font-semibold">{fresh.length === statement.lines.length ? pluralize(fresh.length, 'payment') : `${fresh.length} new of ${pluralize(statement.lines.length, 'payment')}`}</b> from {formatDate(statement.from)} to {formatDate(statement.to)}
                    </p>
                    {fresh.length > 0 && (
                      <p className="text-muted-foreground">
                        {m.full(totals.in)} in, {m.full(totals.out)} out. {plan.sorted === fresh.length ? 'All of them sorted already.' : `${plan.sorted} sorted already, ${fresh.length - plan.sorted} for you to sort.`}
                        {plan.newTags.length > 0 && ` Adds ${plan.newTags.length} of the file’s own categories.`}
                      </p>
                    )}
                    {fresh.length === 0 && <p className="text-muted-foreground">Everything in this file is here already. Nothing will be added twice.</p>}
                    {repeats.length > 0 && fresh.length > 0 && <Repeats repeats={repeats} name={existing?.name ?? 'this account'} />}
                    {signs > 0 && <p className="text-muted-foreground">{pluralize(signs, 'payment')} saved before {signs === 1 ? 'was' : 'were'} read the wrong way round, as money out instead of money in. {signs === 1 ? 'It' : 'They'} will be corrected.</p>}
                    {statement.adds === true && <p className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400"><CircleCheck className="size-4" /> Every line adds up with the balance on the statement.</p>}
                    {statement.adds === false && <p className="flex items-start gap-1.5 text-amber-700 dark:text-amber-400"><TriangleAlert className="mt-0.5 size-4 shrink-0" /> The lines do not add up with the balance on the statement. Check the columns, or whether part of the file is missing.</p>}
                    {statement.skipped > 0 && <p className="text-amber-700 dark:text-amber-400">{pluralize(statement.skipped, 'row')} without an amount left out.</p>}
                  </div>
                  <ul className="divide-y rounded-lg border text-[0.76rem]">
                    {statement.lines.slice(-4).reverse().map((l) => (
                      <li key={l.key} className="grid grid-cols-[4.2rem_minmax(0,1fr)_auto] gap-2 px-3 py-1.5">
                        <span className="tabular-nums text-muted-foreground">{shortDate(l.date)}</span>
                        <span className="truncate" title={l.text}>{payeeOf(l.text)}</span>
                        <span className={cn('tabular-nums', l.amount >= 0 && 'text-emerald-700 dark:text-emerald-400')}>{l.amount >= 0 ? '+' : ''}{m.exact(l.amount)}</span>
                      </li>
                    ))}
                  </ul>
                  {!sure && (
                    <div className="flex flex-wrap items-center gap-2 text-[0.78rem]">
                      Dates in this file are
                      <Segmented size="sm" value={order} onChange={setOrder} options={[{ value: 'dmy', label: 'Day first' }, { value: 'mdy', label: 'Month first' }]} />
                    </div>
                  )}
                  {canBalance && (
                    <label className="flex cursor-pointer items-start gap-2 text-[0.8rem]">
                      <Checkbox className="mt-0.5" checked={setBalance} onCheckedChange={(c) => setSetBalance(c === true)} />
                      <span>Set {existing?.name ?? 'the account'} to {m.full(Math.abs(closing!))}, its balance on {formatDate(statement.to)}</span>
                    </label>
                  )}
                </>
              )}
            </>
          )}
        </div>
        <DialogFooter>
          {grid && !adjust && <Button variant="ghost" className="mr-auto" onClick={() => setAdjust(true)}>Something looks wrong</Button>}
          {grid && <Button variant="outline" onClick={() => { setGrid(null); setError(''); }}>Other file</Button>}
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          {grid && <Button disabled={busy || !(fresh.length || fixes.length)} onClick={() => void save()}>{busy ? 'Saving…' : fresh.length || !fixes.length ? `Import ${fresh.length || ''}` : `Update ${fixes.length}`}</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Says that payments from an earlier statement were found again, and shows which. */
function Repeats({ repeats, name }: { repeats: Repeat[]; name: string }) {
  const m = useMoney();
  const [open, setOpen] = useState(false);
  const days = repeats.map((r) => r.line.date).sort();
  const [from, to] = [days[0], days[days.length - 1]];
  return (
    <div data-repeats className="rounded-lg border border-primary/30 bg-primary/5 px-3 py-2">
      <p className="flex items-start gap-2">
        <CopyCheck className="mt-0.5 size-4 shrink-0 text-primary" />
        <span className="min-w-0 flex-1">
          <b className="font-semibold">{pluralize(repeats.length, 'repeated payment')} left out.</b> {repeats.length === 1 ? 'It is' : 'They are'} in {name} already, from {from === to ? formatDate(from) : `${formatDate(from)} to ${formatDate(to)}`}, so nothing counts twice.
        </span>
        <Button size="sm" variant="ghost" className="-my-1" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide' : 'See them'}</Button>
      </p>
      {open && (
        <ul className="mt-2 max-h-44 divide-y overflow-y-auto border-t text-[0.74rem]">
          {[...repeats].reverse().slice(0, 300).map(({ line: l, txn }) => (
            <li key={txn.id} className="grid grid-cols-[4.2rem_minmax(0,1fr)_auto] gap-2 py-1">
              <span className="tabular-nums text-muted-foreground">{shortDate(l.date)}</span>
              <span className="truncate" title={l.text}>{payeeOf(l.text)}</span>
              <span className="tabular-nums">{l.amount >= 0 ? '+' : ''}{m.exact(l.amount)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
