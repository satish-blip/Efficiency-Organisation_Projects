/** Small pieces shared by the Team pages. */
import { addDays, endOfMonth, endOfQuarter, nextDay, startOfMonth, startOfQuarter, startOfYear, subDays } from 'date-fns';
import { cn, toISODate } from '@/lib/utils';
import { initials, loadTone } from '@/lib/team';
import { Input, NativeSelect } from '@/components/ui/input';

const HUES = [210, 160, 280, 20, 330, 45, 190, 100];
const hue = (s: string) => HUES[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % HUES.length];

export function Avatar({ name, size = 'md', className }: { name: string; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const h = hue(name);
  return (
    <span
      aria-hidden
      className={cn('inline-flex shrink-0 items-center justify-center rounded-full font-semibold', size === 'sm' ? 'size-6 text-[0.6rem]' : size === 'lg' ? 'size-12 text-base' : 'size-8 text-[0.7rem]', className)}
      style={{ background: `hsl(${h} 70% 92%)`, color: `hsl(${h} 55% 30%)` }}
    >
      {initials(name)}
    </span>
  );
}

const TONE = { ok: 'bg-emerald-500', busy: 'bg-amber-500', over: 'bg-red-500' } as const;
const TONE_LABEL = { ok: 'Calm', busy: 'Busy', over: 'Overloaded' } as const;

/** Open tasks as a short bar, coloured by load (red when overloaded). */
export function LoadBar({ open, overdue, className }: { open: number; overdue: number; className?: string }) {
  const tone = loadTone(open, overdue);
  return (
    <span className={cn('flex items-center gap-1.5', className)} title={`${TONE_LABEL[tone]}: ${open} open, ${overdue} overdue`}>
      <span className="h-1.5 w-14 overflow-hidden rounded-full bg-muted">
        <span className={cn('block h-full rounded-full', TONE[tone])} style={{ width: `${Math.min(100, (open / 12) * 100)}%` }} />
      </span>
      <span className="text-[0.68rem] tabular-nums text-muted-foreground">
        {open}
        {overdue > 0 && <span className="text-red-600 dark:text-red-400"> · {overdue} late</span>}
      </span>
    </span>
  );
}

export type PeriodKey = 'month' | 'last30' | 'quarter' | 'last90' | 'year';
export const PERIODS: { value: PeriodKey; label: string }[] = [
  { value: 'month', label: 'This month' },
  { value: 'last30', label: 'Last 30 days' },
  { value: 'quarter', label: 'This quarter' },
  { value: 'last90', label: 'Last 90 days' },
  { value: 'year', label: 'This year' },
];

export function periodRange(k: PeriodKey, now = new Date()): { from: string; to: string; label: string } {
  const label = PERIODS.find((p) => p.value === k)?.label ?? '';
  switch (k) {
    case 'month':
      return { from: toISODate(startOfMonth(now)), to: toISODate(endOfMonth(now)), label };
    case 'quarter':
      return { from: toISODate(startOfQuarter(now)), to: toISODate(endOfQuarter(now)), label };
    case 'last90':
      return { from: toISODate(subDays(now, 89)), to: toISODate(now), label };
    case 'year':
      return { from: toISODate(startOfYear(now)), to: toISODate(now), label };
    default:
      return { from: toISODate(subDays(now, 29)), to: toISODate(now), label };
  }
}

export function PeriodPicker({ value, onChange }: { value: PeriodKey; onChange: (v: PeriodKey) => void }) {
  return <NativeSelect aria-label="Period" className="w-36" value={value} onChange={onChange} options={PERIODS} />;
}

/** Tiny column chart (open tasks per week). */
export function MiniBars({ values, labels, className }: { values: number[]; labels: string[]; className?: string }) {
  const max = Math.max(1, ...values);
  return (
    <div className={cn('flex h-24 items-end gap-1.5', className)} role="img" aria-label={`Open tasks per week: ${values.join(', ')}`}>
      {values.map((v, i) => (
        <div key={i} className="flex flex-1 flex-col items-center gap-1">
          <span className="text-[0.62rem] tabular-nums text-muted-foreground">{v}</span>
          <div className="w-full rounded-t bg-primary/70" style={{ height: `${Math.max(2, (v / max) * 64)}px` }} />
          <span className="text-[0.58rem] text-muted-foreground">{labels[i]}</span>
        </div>
      ))}
    </div>
  );
}

const csvCell = (v: unknown) => {
  const s = String(v ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
export const toCsvRows = (rows: unknown[][]) => rows.map((r) => r.map(csvCell).join(',')).join('\n');

/** The planner's quick date picks (Today, Tomorrow, Next week) with a calendar box for any other day. */
export function DateChips({ value, onChange, label }: { value: string | null; onChange: (iso: string | null) => void; label: string }) {
  const now = new Date();
  const picks = [
    { label: 'Today', value: toISODate(now) },
    { label: 'Tomorrow', value: toISODate(addDays(now, 1)) },
    { label: 'Next week', value: toISODate(nextDay(now, 1)) },
  ];
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1">
      {picks.map((p) => (
        <button
          type="button"
          key={p.label}
          aria-pressed={value === p.value}
          onClick={() => onChange(value === p.value ? null : p.value)}
          className={cn('inline-flex h-7 items-center rounded-md border px-2 text-xs transition-colors cursor-pointer pointer-coarse:h-9', value === p.value ? 'border-primary bg-primary/10 font-medium text-primary' : 'hover:bg-accent')}
        >
          {p.label}
        </button>
      ))}
      <Input type="date" className="h-7 w-[8.5rem] text-xs pointer-coarse:h-9" value={value ?? ''} onChange={(e) => onChange(e.target.value || null)} aria-label={`${label}: pick a day`} />
    </div>
  );
}
