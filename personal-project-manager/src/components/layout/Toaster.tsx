import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { dismissToast, useToasts } from '@/store/toast';

export function Toaster() {
  const toasts = useToasts();
  return (
    <div className="orbit-toasts pointer-events-none fixed bottom-4 right-4 z-[100] flex w-[340px] max-w-[calc(100vw-2rem)] flex-col gap-2">
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, x: 40 }}
            className="pointer-events-auto flex items-start gap-2.5 rounded-lg border bg-popover p-3 shadow-[var(--shadow-float)]"
            role="status"
          >
            {t.tone === 'success' ? (
              <CheckCircle2 className="mt-px size-4 text-emerald-500" />
            ) : t.tone === 'error' ? (
              <XCircle className="mt-px size-4 text-red-500" />
            ) : (
              <Info className="mt-px size-4 text-primary" />
            )}
            <div className="flex-1 min-w-0">
              <p className="text-[0.8rem] font-medium">{t.title}</p>
              {t.description && <p className="mt-0.5 text-xs text-muted-foreground line-clamp-3 break-words">{t.description}</p>}
            </div>
            {t.action && (
              <button
                className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                onClick={() => {
                  t.action?.onClick();
                  dismissToast(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
            <button onClick={() => dismissToast(t.id)} className="text-muted-foreground hover:text-foreground cursor-pointer" aria-label="Dismiss">
              <X className="size-3.5" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
