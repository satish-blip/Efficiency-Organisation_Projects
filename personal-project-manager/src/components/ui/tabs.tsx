import * as React from 'react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';

/** Segmented control with an animated active indicator. */
export function Segmented<V extends string>({
  value,
  onChange,
  options,
  className,
  size = 'default',
}: {
  value: V;
  onChange: (v: V) => void;
  options: { value: V; label: React.ReactNode; icon?: React.ReactNode }[];
  className?: string;
  size?: 'default' | 'sm';
}) {
  const id = React.useId();
  return (
    <div role="tablist" className={cn('inline-flex items-center rounded-lg bg-muted p-0.5 border border-border/60', className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={cn(
              'relative inline-flex items-center gap-1.5 rounded-md font-medium transition-colors cursor-pointer [&_svg]:size-3.5',
              size === 'sm' ? 'h-6 px-2 text-[0.72rem]' : 'h-7 px-2.5 text-[0.78rem]',
              active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {active && (
              <motion.span
                layoutId={`seg-${id}`}
                className="absolute inset-0 rounded-md bg-card shadow-sm ring-1 ring-border/60"
                transition={{ type: 'spring', bounce: 0.15, duration: 0.35 }}
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              {o.icon}
              {o.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
