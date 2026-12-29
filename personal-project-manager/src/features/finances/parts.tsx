/** Small pieces shared by the Finances tabs. */
import * as React from 'react';
import { useMemo } from 'react';
import { Input, LABELLABLE } from '@/components/ui/input';
import { useFinance } from '@/db/financeRepo';
import { createStore, useStore } from '@/store/createStore';
import { cn } from '@/lib/utils';
import { allTags, type Tag } from '@/lib/finance/categories';
import { HIDDEN, money, moneyExact, moneyShort, typedAmount } from '@/lib/finance/money';
import { holderNames, PART, tagAll, type Tagged } from '@/lib/finance/tagging';
import { average, monthlyFlows, standing, wholeMonths, type Average, type MonthFlow, type Standing } from '@/lib/finance/sums';

const HIDE_KEY = 'orbit:ui:finance-hidden';
const readHidden = () => {
  try {
    return localStorage.getItem(HIDE_KEY) === 'true';
  } catch {
    return false;
  }
};
const hideStore = createStore<{ hidden: boolean }>({ hidden: readHidden() }, (s) => {
  try {
    localStorage.setItem(HIDE_KEY, String(s.hidden));
  } catch {
    /* Stays for this session. */
  }
});
/** Amounts can be covered, for a shared screen or a train. */
export const useHidden = () => useStore(hideStore, (s) => s.hidden);
export const toggleHidden = () => hideStore.set((s) => ({ hidden: !s.hidden }));

export interface Money {
  currency: string;
  hidden: boolean;
  full: (n: number) => string;
  exact: (n: number) => string;
  short: (n: number) => string;
}
export function useMoney(): Money {
  const currency = useFinance((d) => d.prefs.currency);
  const hidden = useHidden();
  return useMemo(
    () => ({ currency, hidden, full: (n) => (hidden ? HIDDEN : money(n, currency)), exact: (n) => (hidden ? HIDDEN : moneyExact(n, currency)), short: (n) => (hidden ? HIDDEN : moneyShort(n, currency)) }),
    [currency, hidden],
  );
}

export interface Picture {
  now: Standing;
  tags: Tag[];
  tagById: Map<string, Tag>;
  isCard: (account: string) => boolean;
  tagged: Tagged[];
  flows: MonthFlow[];
  /** The newest whole months, up to three. */
  recent: MonthFlow[];
  /** Months the statements cover from start to end. */
  whole: Set<string>;
  usual: Average | null;
}

/** Everything the tabs show, worked out once per change. */
export function usePicture(): Picture {
  const { own, owe, txns, rules, tags: custom, prefs } = useFinance((d) => d);
  const now = useMemo(() => standing(own, owe), [own, owe]);
  const tags = useMemo(() => allTags(custom), [custom]);
  const tagById = useMemo(() => new Map(tags.map((t) => [t.id, t])), [tags]);
  const isCard = useMemo(() => {
    const cards = new Set(owe.map((i) => i.id));
    return (id: string) => cards.has(id);
  }, [owe]);
  const holders = useMemo(() => [...(prefs.names ?? []), ...holderNames(txns)], [prefs.names, txns]);
  const tagged = useMemo(() => tagAll(txns, rules, isCard, (id) => tagById.has(id), holders), [txns, rules, isCard, tagById, holders]);
  const flows = useMemo(() => monthlyFlows(tagged, tagById, isCard), [tagged, tagById, isCard]);
  const recent = useMemo(() => wholeMonths(flows, tagged), [flows, tagged]);
  const whole = useMemo(() => new Set(wholeMonths(flows, tagged, Infinity).map((f) => f.month)), [flows, tagged]);
  const usual = useMemo(() => average(recent), [recent]);
  return { now, tags, tagById, isCard, tagged, flows, recent, whole, usual };
}

/** An amount box: "12.5 lakh", "45k" and "12,50,000" all work. */
export function AmountInput({ value, onChange, className, ...rest }: { value: number | null; onChange: (n: number | null) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const currency = useFinance((d) => d.prefs.currency);
  const show = (n: number | null) => (n === null ? '' : n.toLocaleString(currency === 'INR' ? 'en-IN' : 'en-GB', { maximumFractionDigits: 2 }));
  const [draft, setDraft] = React.useState<string | null>(null);
  const bad = draft !== null && draft.trim() !== '' && typedAmount(draft) === null;
  return (
    <Input
      inputMode="decimal"
      autoComplete="off"
      {...rest}
      aria-invalid={bad || undefined}
      className={cn('tabular-nums', bad && 'border-destructive', className)}
      value={draft ?? show(value)}
      onChange={(e) => {
        setDraft(e.target.value);
        onChange(typedAmount(e.target.value));
      }}
      onBlur={() => setDraft(null)}
    />
  );
}
LABELLABLE.add(AmountInput);

/** One bar made of parts, with a gap between them. */
export function SplitBar({ parts, label, className }: { parts: { key: string; value: number; color: string; title: string }[]; label: string; className?: string }) {
  const total = parts.reduce((n, p) => n + Math.max(0, p.value), 0);
  return (
    <div role="img" aria-label={label} className={cn('flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-muted', className)}>
      {total > 0 && parts.filter((p) => p.value > 0).map((p) => <span key={p.key} title={p.title} className="h-full min-w-1 first:rounded-l-full last:rounded-r-full" style={{ width: `${(p.value / total) * 100}%`, background: p.color }} />)}
    </div>
  );
}

/** "GOOGLE INDIA DIGITAL · Loan EMIs": the kind of bill stands lighter behind the name. */
export function PayeeName({ payee }: { payee: string }) {
  const [name, part] = payee.split(PART);
  return part ? <>{name} <span className="font-normal text-muted-foreground">{PART.trim()} {part}</span></> : <>{name}</>;
}

export function Dot({ color, className }: { color: string; className?: string }) {
  return <span aria-hidden className={cn('inline-block size-2 shrink-0 rounded-[3px]', className)} style={{ background: color }} />;
}

/** A name, a bar and an amount. */
export function BarRow({ label, value, most, color, amount, note, onClick }: { label: string; value: number; most: number; color: string; amount: string; note?: string; onClick?: () => void }) {
  const inside = (
    <>
      <span className="col-span-2 flex min-w-0 items-baseline justify-between gap-2 text-[0.78rem]">
        <span className="min-w-0 truncate" title={label}>{label}</span>
        <span className="shrink-0 tabular-nums">
          {note && <span className="mr-2 text-[0.7rem] text-muted-foreground">{note}</span>}
          <b className="font-medium">{amount}</b>
        </span>
      </span>
      <span className="col-span-2 h-1.5 overflow-hidden rounded-full bg-muted">
        <span className="block h-full rounded-full" style={{ width: `${most > 0 ? Math.max(1, Math.min(100, (value / most) * 100)) : 0}%`, background: color }} />
      </span>
    </>
  );
  const shape = 'grid w-full grid-cols-2 gap-1 text-left';
  return onClick ? (
    <button type="button" onClick={onClick} className={cn(shape, '-mx-1.5 w-[calc(100%+0.75rem)] cursor-pointer rounded-md px-1.5 py-1 hover:bg-accent')}>{inside}</button>
  ) : (
    <div className={cn(shape, 'py-1')}>{inside}</div>
  );
}

/** "Nov ’26": the mark keeps the year from reading as a day. */
export const monthLabel = (m: string, long = false): string => {
  const d = new Date(+m.slice(0, 4), +m.slice(5, 7) - 1, 1);
  return long ? d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : `${d.toLocaleDateString('en-GB', { month: 'short' })} ’${m.slice(2, 4)}`;
};

/** "3 years 2 months" */
export function spell(months: number): string {
  const y = Math.floor(months / 12);
  const m = months % 12;
  const part = (n: number, w: string) => (n ? `${n} ${w}${n === 1 ? '' : 's'}` : '');
  return [part(y, 'year'), part(m, 'month')].filter(Boolean).join(' ') || '0 months';
}

