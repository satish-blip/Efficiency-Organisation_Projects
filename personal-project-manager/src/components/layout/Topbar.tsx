import { Crosshair, Menu, Moon, Plus, Search, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/input';
import { Tooltip } from '@/components/ui/tooltip';
import { TimerWidget } from '@/components/timer/TimerWidget';
import { navigate } from '@/hooks/useRoute';
import { toggleTheme } from '@/hooks/useShortcuts';
import { openQuickAdd, uiStore } from '@/store/ui';
import { modKey } from '@/lib/utils';
import { usingMemoryFallback } from '@/db/database';
import { MinimalisticModeToggle } from '@/lib/minimalMode';

export function Topbar() {
  return (
    <header className="glass sticky top-0 z-30 flex h-14 items-center gap-2 border-b px-3 sm:px-5">
      <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => uiStore.set({ mobileNavOpen: true })} aria-label="Open navigation">
        <Menu />
      </Button>
      <button
        onClick={() => uiStore.set({ paletteOpen: true })}
        className="flex h-8 min-w-0 flex-1 sm:flex-initial sm:w-full max-w-[380px] items-center gap-2 rounded-lg border bg-card/80 px-2.5 text-[0.8rem] text-muted-foreground shadow-[var(--shadow-soft)] transition-colors hover:border-primary/30 hover:text-foreground cursor-pointer"
      >
        <Search className="size-3.5" />
        <span className="flex-1 text-left truncate">Search projects, tasks, notes, goals…</span>
        <span className="hidden sm:inline-flex items-center gap-0.5">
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
        <MinimalisticModeToggle />
        <TimerWidget />
        <Tooltip content="Focus mode (F)">
          <Button variant="ghost" size="icon" className="hidden sm:inline-flex" onClick={() => navigate('focus')} aria-label="Focus mode">
            <Crosshair />
          </Button>
        </Tooltip>
        <Tooltip content="Toggle theme (Shift D)">
          <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label="Toggle theme">
            <Sun className="hidden dark:block" />
            <Moon className="dark:hidden" />
          </Button>
        </Tooltip>
        <Button onClick={() => openQuickAdd()} className="gap-1 max-sm:size-8 max-sm:px-0" aria-label="New task">
          <Plus /> <span className="hidden sm:inline">New task</span>
        </Button>
      </div>
    </header>
  );
}
