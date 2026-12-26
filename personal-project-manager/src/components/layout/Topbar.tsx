import { Maximize2, Menu, Moon, Plus, Search, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/input';
import { Tooltip } from '@/components/ui/tooltip';
import { TimerWidget } from '@/components/timer/TimerWidget';
import { toggleTheme } from '@/hooks/useShortcuts';
import { openQuickAdd, toggleFullscreenMode, uiStore, useUI } from '@/store/ui';
import { cn, modKey } from '@/lib/utils';
import { usingMemoryFallback } from '@/db/database';
import { PlannerButton } from './PlannerButton';
import { useMinimalisticMode } from '@/lib/minimalMode';

export function Topbar() {
  const [minimal, setMinimal] = useMinimalisticMode();
  const hints = useUI((s) => s.keyHints);
  return (
    <header className="glass sticky top-0 z-30 flex h-12 items-center gap-2 border-b px-3 sm:px-4">
      <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => uiStore.set({ mobileNavOpen: true })} aria-label="Open navigation">
        <Menu />
      </Button>
      <button
        onClick={() => uiStore.set({ paletteOpen: true })}
        data-keys="mod K"
        className="flex h-8 min-w-0 flex-1 sm:flex-initial sm:w-full max-w-[380px] items-center gap-2 rounded-lg border bg-card/80 px-2.5 text-[0.8rem] text-muted-foreground shadow-[var(--shadow-soft)] transition-colors hover:border-primary/30 hover:text-foreground cursor-pointer"
      >
        <Search className="size-3.5" />
        <span className="flex-1 text-left truncate">Search projects, tasks, notes, goals…</span>
        <span className={cn('hidden sm:inline-flex items-center gap-0.5', hints && 'invisible')}>
          <Kbd>{modKey}</Kbd>
          <Kbd>K</Kbd>
        </span>
      </button>
      {usingMemoryFallback && (
        <Tooltip content="This browser blocked IndexedDB for this page. Data is kept in LocalStorage backups instead.">
          <span className="hidden md:inline rounded-md bg-amber-500/10 px-2 py-1 text-[0.68rem] font-medium text-amber-700 dark:text-amber-300">Compatibility storage</span>
        </Tooltip>
      )}
      <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-1.5">
        <PlannerButton />
        <TimerWidget />
        <Tooltip content="Minimalistic Mode (Alt+M)">
          <button
            type="button"
            className="eo-mm-toggle !min-h-8 !text-xs"
            data-eo-minimal-toggle
            data-keys="alt M"
            aria-pressed={minimal}
            aria-label="Minimalistic Mode"
            onClick={() => setMinimal(!minimal)}
          >
            <span className="eo-mm-l">Minimal</span>
            <span className="eo-mm-s">{minimal ? 'On' : 'Off'}</span>
          </button>
        </Tooltip>
        <Tooltip content="Full screen immersion (Alt+F)">
          <Button variant="ghost" size="icon" className="max-sm:hidden" onClick={toggleFullscreenMode} aria-label="Enter full screen" data-keys="alt F">
            <Maximize2 className="size-4" />
          </Button>
        </Tooltip>
        <Tooltip content="Light / dark (Shift D)">
          <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label="Toggle theme" data-keys="shift D">
            <Sun className="hidden dark:block" />
            <Moon className="dark:hidden" />
          </Button>
        </Tooltip>
        <Button variant="outline" onClick={() => openQuickAdd()} className="gap-1 max-sm:size-8 max-sm:px-0" aria-label="New task" data-keys="N">
          <Plus /> <span className="hidden sm:inline">New task</span>
        </Button>
      </div>
    </header>
  );
}
