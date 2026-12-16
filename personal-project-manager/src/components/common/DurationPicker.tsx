import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { LABELLABLE } from '@/components/ui/input';
import { cn } from '@/lib/utils';

/** "1 h 30 min", "45 min", "2 h". */
export function formatDuration(minutes: number): string {
  const m = Math.round(minutes);
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return `${r} min`;
  return r ? `${h} h ${r} min` : `${h} h`;
}

const HOUR_PRESETS = [15, 30, 60, 120, 240, 480];
const PRESET_LABEL: Record<number, string> = { 240: 'Half day', 480: 'Full day' };

/**
 * A time length picked like a phone's timer: quick presets, or spin the hours and minutes wheels
 * (scroll, drag, click a number, or use the arrow keys). Nothing to type.
 * The trigger shows the current length; a preset applies and closes in one click, the wheels
 * apply when you press Done or click away; Escape closes without changing anything.
 */
export function DurationPicker({
  minutes,
  onChange,
  label,
  id,
  hours = true,
  minuteStep = 5,
  min = 0,
  max = 1000 * 60,
  presets = HOUR_PRESETS,
  emptyText = 'Set time',
  className,
  compact = false,
}: {
  /** Current length in minutes. */
  minutes: number;
  onChange: (minutes: number) => void;
  /** What is being timed, for screen readers ("Estimate"). */
  label: string;
  id?: string;
  /** false: a single minutes wheel (for short timers such as a focus session). */
  hours?: boolean;
  minuteStep?: number;
  min?: number;
  max?: number;
  presets?: number[];
  emptyText?: string;
  className?: string;
  /** Table cells: a plain text trigger without border or icon. */
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(minutes);
  // Escape closes without applying; clicking away applies (like a phone timer).
  const cancelled = useRef(false);
  useEffect(() => {
    if (open) setDraft(minutes);
  }, [open, minutes]);

  const clamp = (m: number) => Math.min(max, Math.max(min, Math.round(m)));
  const commit = (m: number) => {
    const v = clamp(m);
    if (v !== minutes) onChange(v);
  };
  const close = (apply: boolean) => {
    if (apply) commit(draft);
    setOpen(false);
  };

  const hourValues = useMemo(() => {
    const top = Math.min(99, Math.floor(max / 60));
    const list = Array.from({ length: top + 1 }, (_, i) => i);
    const cur = Math.floor(draft / 60);
    if (cur > top) list.push(cur);
    return list;
  }, [max, draft]);
  const minuteValues = useMemo(() => {
    const cur = hours ? draft % 60 : draft;
    const from = hours ? 0 : Math.max(min, minuteStep);
    const to = hours ? 59 : max;
    const list: number[] = [];
    for (let v = hours ? 0 : from; v <= to; v += minuteStep) list.push(v);
    if (!list.includes(cur)) list.push(cur);
    return list.sort((a, b) => a - b);
  }, [hours, draft, min, max, minuteStep]);

  const text = minutes > 0 ? formatDuration(minutes) : emptyText;
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        if (o) setOpen(true);
        else close(!cancelled.current);
        cancelled.current = false;
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          id={id}
          aria-label={`${label}: ${minutes > 0 ? formatDuration(minutes) : 'not set'}`}
          className={cn(
            compact
              ? 'flex h-full w-full items-center justify-end px-2 text-[0.78rem] tabular-nums hover:bg-accent/60 cursor-pointer'
              : 'inline-flex h-8 w-full items-center gap-2 rounded-md border border-input bg-card px-2.5 text-left text-[0.82rem] tabular-nums transition-colors hover:bg-accent focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none cursor-pointer',
            minutes > 0 ? '' : 'text-muted-foreground',
            className,
          )}
        >
          {!compact && <Clock className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />}
          <span className="truncate">{compact && minutes <= 0 ? '–' : text}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-3" align="start" aria-label={label} onOpenAutoFocus={(e) => e.preventDefault()} onEscapeKeyDown={() => (cancelled.current = true)}>
        {presets.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Quick picks">
            {presets.map((p) => (
              <button
                type="button"
                key={p}
                onClick={() => {
                  commit(p);
                  setOpen(false);
                }}
                aria-pressed={minutes === p}
                className={cn(
                  'h-7 rounded-md border px-2 text-xs tabular-nums transition-colors cursor-pointer pointer-coarse:h-9',
                  minutes === p ? 'border-primary bg-primary/10 font-medium text-primary' : 'hover:bg-accent',
                )}
              >
                {PRESET_LABEL[p] ?? formatDuration(p)}
              </button>
            ))}
          </div>
        )}
        <div className="relative flex items-stretch justify-center gap-1">
          {/* The band shows which numbers are picked. */}
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-1/2 h-9 -translate-y-1/2 rounded-md bg-muted" />
          {hours ? (
            <>
              <Wheel label="Hours" unit="h" values={hourValues} value={Math.floor(draft / 60)} onChange={(h) => setDraft(clamp(h * 60 + (draft % 60)))} autoFocus />
              <Wheel label="Minutes" unit="min" values={minuteValues} value={draft % 60} onChange={(m) => setDraft(clamp(Math.floor(draft / 60) * 60 + m))} />
            </>
          ) : (
            <Wheel label="Minutes" unit="min" values={minuteValues} value={draft} onChange={(m) => setDraft(clamp(m))} autoFocus />
          )}
        </div>
        <div className="mt-3 flex items-center justify-between gap-2">
          {min === 0 ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                commit(0);
                setOpen(false);
              }}
            >
              Clear
            </Button>
          ) : (
            <span />
          )}
          <span className="text-xs tabular-nums text-muted-foreground" aria-live="polite">
            {formatDuration(draft)}
          </span>
          <Button size="sm" onClick={() => close(true)}>
            Done
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
LABELLABLE.add(DurationPicker);

const ITEM = 36;

/** One scroll wheel. Snaps to a number; keyboard: arrows, Page Up/Down, Home/End. */
function Wheel({ label, unit, values, value, onChange, autoFocus }: { label: string; unit: string; values: number[]; value: number; onChange: (v: number) => void; autoFocus?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const idBase = useId();
  const settle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const index = Math.max(0, values.indexOf(value));

  // Keep the wheel on the value when it changes from outside (presets, the other wheel, keys).
  useEffect(() => {
    const el = ref.current;
    if (el && Math.round(el.scrollTop / ITEM) !== index) el.scrollTop = index * ITEM;
  }, [index]);
  useEffect(() => {
    if (autoFocus) requestAnimationFrame(() => ref.current?.focus({ preventScroll: true }));
  }, [autoFocus]);

  const go = (i: number) => {
    const next = Math.min(values.length - 1, Math.max(0, i));
    onChange(values[next]);
    ref.current?.scrollTo({ top: next * ITEM, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };

  return (
    <div className="relative flex items-center">
      <div
        ref={ref}
        role="listbox"
        tabIndex={0}
        aria-label={label}
        aria-activedescendant={`${idBase}-${index}`}
        onScroll={(e) => {
          const el = e.currentTarget;
          clearTimeout(settle.current);
          settle.current = setTimeout(() => {
            const i = Math.min(values.length - 1, Math.max(0, Math.round(el.scrollTop / ITEM)));
            if (values[i] !== value) onChange(values[i]);
          }, 90);
        }}
        onKeyDown={(e) => {
          const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 5, PageUp: -5 }[e.key];
          if (step) go(index + step);
          else if (e.key === 'Home') go(0);
          else if (e.key === 'End') go(values.length - 1);
          else return;
          e.preventDefault();
        }}
        className="relative z-10 h-[180px] w-16 snap-y snap-mandatory overflow-y-auto rounded-md [scrollbar-width:none] focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-scrollbar]:hidden"
        style={{ paddingBlock: ITEM * 2, maskImage: 'linear-gradient(transparent, #000 30%, #000 70%, transparent)', WebkitMaskImage: 'linear-gradient(transparent, #000 30%, #000 70%, transparent)' }}
      >
        {values.map((v, i) => (
          <div
            key={v}
            id={`${idBase}-${i}`}
            role="option"
            aria-selected={i === index}
            onClick={() => go(i)}
            className={cn('flex h-9 snap-center items-center justify-center text-base tabular-nums cursor-pointer select-none', i === index ? 'font-semibold text-foreground' : 'text-muted-foreground')}
          >
            {String(v).padStart(2, '0')}
          </div>
        ))}
      </div>
      <span className="relative z-10 w-7 text-xs text-muted-foreground" aria-hidden>
        {unit}
      </span>
    </div>
  );
}
