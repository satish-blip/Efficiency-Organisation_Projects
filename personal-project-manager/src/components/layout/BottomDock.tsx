/**
 * The Dock layout's floating bar: the pages that are not on the top tabs, and a task box.
 * On phones the task box gives way to a + button that opens quick add.
 */
import { Plus } from 'lucide-react';
import { Tooltip } from '@/components/ui/tooltip';
import { QuickCaptureBar } from '@/components/common/QuickCaptureBar';
import { navigate, useRoute } from '@/hooks/useRoute';
import { openQuickAdd } from '@/store/ui';
import { cn } from '@/lib/utils';
import { useNavItems } from './nav';
import { DOCK_TABS } from './TopNav';

export function BottomDock() {
  const route = useRoute();
  const items = useNavItems().filter((i) => !DOCK_TABS.has(i.name));
  return (
    <nav
      aria-label="Dock"
      className="no-print fixed bottom-3 left-1/2 z-30 flex w-[min(820px,calc(100%-1.5rem))] -translate-x-1/2 items-center gap-1 rounded-[1.4rem] border bg-popover/95 p-1.5 shadow-[0_12px_40px_hsl(var(--shadow-color)/0.18)] backdrop-blur"
    >
      <div className="flex min-w-0 items-center gap-0.5 overflow-x-auto">
        {items.map((i) => {
          const Icon = i.icon;
          const on = route.name === i.name;
          return (
            <Tooltip key={i.name} content={`${i.label} (${i.shortcut})`}>
              <button
                onClick={() => navigate(i.name)}
                aria-label={i.label}
                aria-current={on ? 'page' : undefined}
                className={cn('flex size-11 shrink-0 items-center justify-center rounded-2xl transition-colors cursor-pointer', on ? 'bg-primary/12 text-primary' : 'text-muted-foreground hover:bg-accent hover:text-foreground')}
              >
                <Icon className="size-[1.15rem]" />
              </button>
            </Tooltip>
          );
        })}
      </div>
      <span aria-hidden className="mx-1 hidden h-7 w-px shrink-0 bg-border sm:block" />
      <QuickCaptureBar placeholder="Add a task…" className="hidden min-w-0 flex-1 rounded-2xl border-0 bg-muted py-2.5 shadow-none sm:block" />
      <button onClick={() => openQuickAdd()} aria-label="New task" className="ml-auto flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground cursor-pointer sm:hidden">
        <Plus className="size-5" />
      </button>
    </nav>
  );
}
