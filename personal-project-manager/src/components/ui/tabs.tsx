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
  const ref = React.useRef<HTMLDivElement>(null);
  // Too many tabs for a phone: the row scrolls sideways and keeps the chosen one in view (without
  // scrolling the page around it).
  React.useEffect(() => {
    const box = ref.current;
    const tab = box?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!box || !tab || box.scrollWidth <= box.clientWidth) return;
    const left = tab.offsetLeft - box.offsetLeft;
    if (left < box.scrollLeft || left + tab.offsetWidth > box.scrollLeft + box.clientWidth) box.scrollLeft = left - 8;
  }, [value]);
  return (
    <div ref={ref} role="tablist" className={cn('no-scrollbar inline-flex max-w-full items-center overflow-x-auto rounded-lg bg-muted p-0.5 border border-border/60 [scrollbar-width:none]', className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={cn(
              'relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md font-medium transition-colors cursor-pointer [&_svg]:size-3.5',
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
