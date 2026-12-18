/**
 * The menu along the top, for the Bento and Dock layouts (no sidebar). Pages show as pills on wide
 * screens; on narrower ones the menu button opens the usual sidebar as a drawer.
 * The Dock layout shows only the main pages here: the rest sit in the dock at the bottom.
 */
import { LifeBuoy, Menu, Moon, Plus, Search, Settings, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip } from '@/components/ui/tooltip';
import { TimerWidget } from '@/components/timer/TimerWidget';
import { toggleTheme } from '@/hooks/useShortcuts';
import { navigate, useRoute } from '@/hooks/useRoute';
import { openQuickAdd, uiStore } from '@/store/ui';
import { cn } from '@/lib/utils';
import { Logo } from './Logo';
import { useNavItems } from './nav';

/** Pages on the Dock layout's top tabs; the others are in the dock. */
export const DOCK_TABS = new Set(['dashboard', 'today', 'tasks', 'projects', 'goals', 'notes']);
const FOOT = new Set(['settings', 'help']);

export function TopNav({ dock = false }: { dock?: boolean }) {
  const route = useRoute();
  const items = useNavItems().filter((i) => !FOOT.has(i.name) && (!dock || DOCK_TABS.has(i.name)));
  return (
    <header className="glass sticky top-0 z-30 flex h-14 items-center gap-2 border-b px-3 sm:px-5">
      <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => uiStore.set({ mobileNavOpen: true })} aria-label="Open navigation">
        <Menu />
      </Button>
      <button onClick={() => navigate('dashboard')} className="flex shrink-0 items-center gap-2 rounded-lg pr-1 cursor-pointer" aria-label="Orbit home">
        <Logo size={28} />
        <span className="hidden text-[0.95rem] font-semibold tracking-tight sm:inline">Orbit</span>
      </button>
      <nav aria-label="Pages" className={cn('hidden min-w-0 items-center gap-0.5 overflow-x-auto rounded-full bg-muted p-1 lg:flex', dock ? 'mx-auto' : 'ml-3')}>
        {items.map((i) => {
          const on = route.name === i.name;
          return (
            <button
              key={i.name}
              onClick={() => navigate(i.name)}
              aria-current={on ? 'page' : undefined}
              title={`${i.label} (${i.shortcut})`}
              className={cn(
                'h-8 shrink-0 rounded-full px-3 text-[0.82rem] font-medium transition-colors cursor-pointer',
                on ? 'bg-card text-foreground shadow-[var(--shadow-soft)] ring-1 ring-border' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {i.label}
            </button>
          );
        })}
      </nav>
      <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-1.5">
        <Tooltip content="Search (Ctrl K)">
          <Button variant="ghost" size="icon" onClick={() => uiStore.set({ paletteOpen: true })} aria-label="Search">
            <Search />
          </Button>
        </Tooltip>
        <TimerWidget />
        <Tooltip content="Light / dark (Shift D)">
          <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label="Toggle theme">
            <Sun className="hidden dark:block" />
            <Moon className="dark:hidden" />
          </Button>
        </Tooltip>
        {!dock && (
          <>
            <Tooltip content="Help!">
              <Button variant="ghost" size="icon" className={cn('max-sm:hidden', route.name === 'help' && 'bg-accent text-foreground')} onClick={() => navigate('help')} aria-label="Help" aria-current={route.name === 'help' ? 'page' : undefined}>
                <LifeBuoy />
              </Button>
            </Tooltip>
            <Tooltip content="Settings">
              <Button variant="ghost" size="icon" className={cn(route.name === 'settings' && 'bg-accent text-foreground')} onClick={() => navigate('settings')} aria-label="Settings" aria-current={route.name === 'settings' ? 'page' : undefined}>
                <Settings />
              </Button>
            </Tooltip>
          </>
        )}
        <Button onClick={() => openQuickAdd()} className="gap-1 rounded-full max-sm:size-8 max-sm:px-0" aria-label="New task">
          <Plus /> <span className="hidden sm:inline">New task</span>
        </Button>
      </div>
    </header>
  );
}
