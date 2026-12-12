import type { ReactNode } from 'react';
import { motion } from 'framer-motion';

export function PageHeader({ title, description, actions, icon }: { title: string; description?: string; actions?: ReactNode; icon?: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="mb-5 flex flex-wrap items-end justify-between gap-3"
    >
      <div className="flex items-center gap-3 min-w-0">
        {icon && <div className="hidden sm:flex size-9 items-center justify-center rounded-lg border bg-card text-primary shadow-[var(--shadow-soft)] [&_svg]:size-[18px]">{icon}</div>}
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          {description && <p className="text-[0.8rem] text-muted-foreground mt-0.5">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 no-print">{actions}</div>}
    </motion.div>
  );
}
