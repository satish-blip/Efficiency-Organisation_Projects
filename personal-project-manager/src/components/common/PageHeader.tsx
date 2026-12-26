import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';
import { useUI } from '@/store/ui';

/**
 * One slim row: the name of the page, its numbers and its buttons.
 * `description` is for facts (counts, the date) and always shows. `guide` explains the page and shows
 * on a line of its own while Guiding text is on in Settings.
 */
export function PageHeader({ title, description, guide, actions, icon }: { title: string; description?: string; guide?: string; actions?: ReactNode; icon?: ReactNode }) {
  // Full-screen Immersion floats its Plan / Notes / Exit pill in the top right corner: keep the page's buttons clear of it.
  const immersive = useUI((s) => s.fullscreenMode);
  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      data-page-header
      className={cn('mb-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5', immersive && 'pt-9 lg:pt-0 lg:pr-64')}
    >
      <div className="flex min-w-0 items-center gap-2">
        {icon && <div className="hidden size-7 shrink-0 items-center justify-center rounded-md border bg-card text-primary shadow-[var(--shadow-soft)] sm:flex [&_svg]:size-4">{icon}</div>}
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2.5">
            <h1 className="text-lg font-semibold leading-7 tracking-tight">{title}</h1>
            {description && <p className="text-[0.78rem] text-muted-foreground">{description}</p>}
          </div>
          {guide && <p data-guide className="text-[0.78rem] text-muted-foreground">{guide}</p>}
        </div>
      </div>
      {actions && <div className="no-print flex flex-wrap items-center gap-2">{actions}</div>}
    </motion.div>
  );
}
