import { cn } from '@/lib/utils';

export function Progress({ value, className, color, size = 'default', label = 'Progress' }: { value: number; className?: string; color?: string; size?: 'default' | 'sm' | 'lg'; /** What is measured, for screen readers. */ label?: string }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={v}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn('relative w-full overflow-hidden rounded-full bg-muted', size === 'sm' ? 'h-1' : size === 'lg' ? 'h-2.5' : 'h-1.5', className)}
    >
      <div
        className="h-full rounded-full transition-[width] duration-500 ease-out"
        style={{ width: `${v}%`, background: color ?? (v === 100 ? '#2b9a66' : 'var(--primary)') }}
      />
    </div>
  );
}

/** Circular progress ring. */
export function Ring({ value, size = 44, stroke = 4, color, children }: { value: number; size?: number; stroke?: number; color?: string; children?: React.ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--muted)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color ?? 'var(--primary)'}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c - (v / 100) * c}
          style={{ transition: 'stroke-dashoffset 600ms ease-out' }}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center text-[0.68rem] font-semibold tabular-nums">{children ?? (v >= 100 ? <span aria-label="100%" className="text-[0.85rem]">✓</span> : `${v}%`)}</div>
    </div>
  );
}
