import type { Rating } from '@/types/models';
import { cn } from '@/lib/utils';

export function RatingInput({ value, onChange, label }: { value: Rating; onChange: (v: Rating) => void; label: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs text-muted-foreground w-20">{label}</span>
      <div className="flex gap-1" role="radiogroup" aria-label={label}>
        {([1, 2, 3, 4, 5] as Rating[]).map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            onClick={() => onChange(n)}
            className={cn(
              'size-6 rounded-md text-[0.72rem] font-semibold tabular-nums transition-colors cursor-pointer',
              n <= value ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-accent',
            )}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}
