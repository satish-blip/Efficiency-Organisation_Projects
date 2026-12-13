import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';

export function StatCard({
  label,
  value,
  icon,
  hint,
  tone = 'default',
  onClick,
  index = 0,
}: {
  label: string;
  value: ReactNode;
  icon: ReactNode;
  hint?: ReactNode;
  tone?: 'default' | 'danger' | 'warning' | 'success';
  onClick?: () => void;
  index?: number;
}) {
  const toneClass = {
    default: 'text-primary bg-primary/10',
    danger: 'text-red-600 dark:text-red-400 bg-red-500/10',
    warning: 'text-amber-600 dark:text-amber-400 bg-amber-500/10',
    success: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10',
  }[tone];
  return (
    <motion.button
      type="button"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.03, duration: 0.25 }}
      onClick={onClick}
      className={cn(
        'print-card group flex flex-col gap-3 rounded-xl border bg-card p-4 text-left shadow-[var(--shadow-soft)] transition-all',
        onClick && 'cursor-pointer hover:-translate-y-0.5 hover:shadow-[var(--shadow-float)] hover:border-primary/30',
      )}
    >
      <div className="flex items-center justify-between">
        <span className="text-[0.72rem] font-medium text-muted-foreground">{label}</span>
        <span className={cn('flex size-7 items-center justify-center rounded-lg [&_svg]:size-3.5', toneClass)}>{icon}</span>
      </div>
      <div className="text-2xl font-semibold tracking-tight tabular-nums">{value}</div>
      {hint && <div className="text-[0.7rem] text-muted-foreground -mt-1.5">{hint}</div>}
    </motion.button>
  );
}
