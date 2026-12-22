import { useEffect, useState } from 'react';
import { Input } from '@/components/ui/input';
import { formatProgressInputValue, parseProgressInput } from '@/lib/progressInput';
import { cn } from '@/lib/utils';

export interface ProgressPatch {
  progress: number;
  progressCurrent: number | null;
  progressTarget: number | null;
}

interface ProgressControlProps {
  progress: number;
  current?: number | null;
  target?: number | null;
  onChange: (patch: ProgressPatch) => void;
  ariaLabel?: string;
  compact?: boolean;
  showPresets?: boolean;
  onComplete100?: () => void;
}

/**
 * Combined manual progress slider + fraction/percentage input box (e.g. `20/100`, `45/320`, `65%`).
 */
export function ProgressControl({
  progress,
  current,
  target,
  onChange,
  ariaLabel = 'Progress',
  compact,
  showPresets,
  onComplete100,
}: ProgressControlProps) {
  const formatted = formatProgressInputValue(progress, current, target);
  const [text, setText] = useState(formatted);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setText(formatted);
  }, [formatted, focused]);

  const commit = (raw: string, revertIfInvalid: boolean) => {
    const parsed = parseProgressInput(raw);
    if (parsed) {
      onChange({
        progress: parsed.progress,
        progressCurrent: parsed.current,
        progressTarget: parsed.target,
      });
      if (revertIfInvalid) {
        setText(formatProgressInputValue(parsed.progress, parsed.current, parsed.target));
      }
    } else if (revertIfInvalid) {
      setText(formatted);
    }
  };

  const applyPercent = (nextPct: number) => {
    if (target != null && Number.isFinite(target) && target > 0) {
      const nextCurrent = Math.round((nextPct / 100) * target);
      onChange({ progress: nextPct, progressCurrent: nextCurrent, progressTarget: target });
    } else {
      onChange({ progress: nextPct, progressCurrent: null, progressTarget: null });
    }
  };

  return (
    <div className="min-w-0 space-y-1.5">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={progress}
          onChange={(e) => applyPercent(Number(e.target.value))}
          className={cn('min-w-[80px] flex-1 accent-[var(--primary)] cursor-pointer', compact ? 'h-6' : 'h-8')}
          aria-label={ariaLabel}
        />
        <Input
          type="text"
          inputMode="decimal"
          value={text}
          onFocus={(e) => {
            setFocused(true);
            e.currentTarget.select();
          }}
          onChange={(e) => {
            const v = e.target.value;
            setText(v);
            commit(v, false);
          }}
          onBlur={() => {
            setFocused(false);
            commit(text, true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commit(text, true);
              e.currentTarget.blur();
            } else if (e.key === 'Escape') {
              setText(formatted);
              e.currentTarget.blur();
            }
          }}
          placeholder="20/100"
          title="Enter a fraction (e.g. 20/100 pages) or percentage (e.g. 65%)"
          aria-label={`${ariaLabel} fraction or percentage`}
          className={cn(
            'shrink-0 font-mono tabular-nums',
            compact ? 'h-7 w-24 px-2 text-xs' : 'h-8 w-28 px-2.5 text-xs',
          )}
        />
      </div>
      {showPresets && (
        <div className="flex justify-between gap-1">
          {[0, 25, 50, 75, 100].map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => {
                applyPercent(v);
                if (v === 100) onComplete100?.();
              }}
              className="rounded bg-muted px-1.5 py-0.5 text-[0.7rem] hover:bg-accent cursor-pointer"
            >
              {v}%
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
