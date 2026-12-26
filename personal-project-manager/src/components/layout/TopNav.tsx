/**
 * The menu along the top, for the Bento and Dock layouts (no sidebar). Pages show as pills on wide
 * screens, in the same sections as the sidebar (Home · Plan · Work · Personal · Look back), with a
 * divider and the section name between groups. Today and Projects carry their sub-pages in a small
 * menu, as they do in the sidebar. On narrower screens the menu button opens the sidebar as a drawer.
 * The Planner has its own button beside the search, so it stays in sight on every screen size.
 * The Dock layout shows Home, Plan and Work here; Personal and Look back sit in the dock at the bottom.
 */
import { useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, LifeBuoy, Maximize2, Menu, Moon, Plus, Search, Settings, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip } from '@/components/ui/tooltip';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ProjectDot } from '@/components/common/badges';
import { TimerWidget } from '@/components/timer/TimerWidget';
import { toggleTheme } from '@/hooks/useShortcuts';
import { navigate, useRoute } from '@/hooks/useRoute';
import { useWorkspace } from '@/hooks/useData';
import { openProject, openQuickAdd, toggleFullscreenMode, uiStore } from '@/store/ui';
import { isActiveProject } from '@/lib/metrics';
import { cn } from '@/lib/utils';
import { Logo } from './Logo';
import { PlannerButton } from './PlannerButton';
import { DOCK_BAR_SECTIONS, EXTRA_ITEMS, FOOT_ITEMS, groupNav, useNavItems, type NavItem } from './nav';
import { useMinimalisticMode } from '@/lib/minimalMode';

const pill = (on: boolean) =>
  cn(
    'h-8 shrink-0 rounded-full text-[0.82rem] font-medium transition-colors cursor-pointer',
    on ? 'bg-card text-foreground shadow-[var(--shadow-soft)] ring-1 ring-inset ring-border' : 'text-muted-foreground hover:text-foreground',
  );

/** Today and Projects open a small menu with their sub-pages, like the sidebar's fold-outs. */
function PagePill({ item }: { item: NavItem }) {
  const route = useRoute();
  const { projects, progress } = useWorkspace();
  const hasSubs = item.name === 'today' || item.name === 'projects';
  const subActive = item.name === 'today' && EXTRA_ITEMS.some((i) => i.name === route.name);
  const on = route.name === item.name || subActive;
  if (!hasSubs)
    return (
      <button data-keys={item.shortcut} onClick={() => navigate(item.name)} aria-current={on ? 'page' : undefined} title={`${item.label} (${item.shortcut})`} className={cn(pill(on), 'px-2.5 min-[1820px]:px-3')}>
        {item.label}
      </button>
    );
  const active = projects.filter(isActiveProject).slice(0, 8);
  return (
    <span className={cn(pill(on), 'flex items-center')}>
      <button data-keys={item.shortcut} onClick={() => navigate(item.name)} aria-current={route.name === item.name ? 'page' : undefined} title={`${item.label} (${item.shortcut})`} className="h-full rounded-l-full pl-2.5 pr-1 cursor-pointer min-[1820px]:pl-3">
        {item.label}
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button aria-label={`${item.label} sub-pages`} title="Show more" className="flex h-full items-center rounded-r-full pl-0.5 pr-2 opacity-70 hover:opacity-100 cursor-pointer">
            <ChevronDown className="size-3.5" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-[13rem]">
          {item.name === 'today' ? (
            EXTRA_ITEMS.map((i) => (
              <DropdownMenuItem key={i.name} onSelect={() => navigate(i.name)} className={cn(route.name === i.name && 'bg-accent')}>
                <i.icon /> <span className="flex-1">{i.label}</span>
                <span className="text-[0.65rem] text-muted-foreground">{i.shortcut}</span>
              </DropdownMenuItem>
            ))
          ) : (
            <>
              <DropdownMenuLabel>Active projects</DropdownMenuLabel>
              {active.length === 0 && <div className="px-2 py-1.5 text-[0.78rem] text-muted-foreground">No active projects</div>}
              {active.map((p) => (
                <DropdownMenuItem key={p.id} onSelect={() => navigate('projects', p.id)} className={cn(route.name === 'projects' && route.param === p.id && 'bg-accent')}>
                  <ProjectDot color={p.color} />
                  <span className="flex-1 truncate">{p.name}</span>
                  <span className="text-[0.65rem] tabular-nums text-muted-foreground">{progress.get(p.id) ?? 0}%</span>
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => openProject(null)}>
                <Plus /> New project
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </span>
  );
}

/** Which pages don't fit on the bar at this width. They move into a "More" menu instead of being cut off. */
function useCutOff(pages: string) {
  const list = useRef<HTMLDivElement>(null);
  const [cut, setCut] = useState<string[]>([]);
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const measure = () => {
      const end = el.getBoundingClientRect().right + 1;
      const out = [...el.querySelectorAll<HTMLElement>('[data-nav-pill]')].filter((p) => p.getBoundingClientRect().right > end).map((p) => p.dataset.navPill!);
      setCut((was) => (was.join() === out.join() ? was : out));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [pages]);
  return { list, cut };
}

export function TopNav({ dock = false }: { dock?: boolean }) {
  const route = useRoute();
  const [minimal, setMinimal] = useMinimalisticMode();
  const groups = groupNav(useNavItems().filter((i) => !FOOT_ITEMS.has(i.name))).filter((g) => !dock || !DOCK_BAR_SECTIONS.has(g.section.id));
  const items = groups.flatMap((g) => g.items).filter((i) => i.name !== 'planner');
  const { list, cut } = useCutOff(items.map((i) => i.name).join());
  const rest = items.filter((i) => cut.includes(i.name));
  return (
    <header className="glass sticky top-0 z-30 flex h-12 items-center gap-2 border-b px-3 sm:px-4">
      <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => uiStore.set({ mobileNavOpen: true })} aria-label="Open navigation">
        <Menu />
      </Button>
      <button onClick={() => navigate('dashboard')} className="flex shrink-0 items-center gap-2 rounded-lg pr-1 cursor-pointer" aria-label="Sundial home">
        <Logo size={28} />
        <span className="hidden text-[0.95rem] font-semibold tracking-tight sm:inline lg:max-xl:hidden">Sundial</span>
      </button>
      <nav aria-label="Pages" className={cn('hidden min-w-0 items-center rounded-full bg-muted p-1 lg:flex', dock ? 'mx-auto' : 'ml-3')}>
        <div ref={list} className="relative flex min-w-0 items-center gap-0.5 overflow-hidden">
          {groups.map(({ section, items }, gi) => (
            <div key={section.id} role="group" aria-label={section.label || 'Start'} className="flex shrink-0 items-center gap-0.5">
              {gi > 0 && <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-border" />}
              {section.label && (
                <span aria-hidden className="hidden shrink-0 select-none px-1.5 text-[0.62rem] font-semibold uppercase tracking-wider text-muted-foreground/70 min-[1820px]:inline">
                  {section.label}
                </span>
              )}
              {items.filter((i) => i.name !== 'planner').map((i) => (
                <span key={i.name} data-nav-pill={i.name} className={cn('flex shrink-0', cut.includes(i.name) && 'invisible')}>
                  <PagePill item={i} />
                </span>
              ))}
            </div>
          ))}
        </div>
        {rest.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className={cn(pill(rest.some((i) => i.name === route.name)), 'flex items-center gap-0.5 pl-2.5 pr-2')} aria-label="More pages" data-nav-more>
                {rest.find((i) => i.name === route.name)?.label ?? 'More'} <ChevronDown className="size-3.5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[13rem]">
              {rest.map((i) => (
                <DropdownMenuItem key={i.name} onSelect={() => navigate(i.name)} className={cn(route.name === i.name && 'bg-accent')}>
                  <i.icon /> <span className="flex-1">{i.label}</span>
                  <span className="text-[0.65rem] text-muted-foreground">{i.shortcut}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </nav>
      <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-1.5">
        <PlannerButton />
        <Tooltip content="Search (Ctrl K)">
          <Button variant="ghost" size="icon" onClick={() => uiStore.set({ paletteOpen: true })} aria-label="Search" data-keys="mod K">
            <Search />
          </Button>
        </Tooltip>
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
        {!dock && (
          <>
            <Tooltip content="Help!">
              <Button variant="ghost" size="icon" className={cn('max-sm:hidden lg:max-xl:hidden', route.name === 'help' && 'bg-accent text-foreground')} onClick={() => navigate('help')} aria-label="Help" data-keys="G H" aria-current={route.name === 'help' ? 'page' : undefined}>
                <LifeBuoy />
              </Button>
            </Tooltip>
            <Tooltip content="Settings">
              <Button variant="ghost" size="icon" className={cn('max-sm:hidden', route.name === 'settings' && 'bg-accent text-foreground')} onClick={() => navigate('settings')} aria-label="Settings" data-keys="G S" aria-current={route.name === 'settings' ? 'page' : undefined}>
                <Settings />
              </Button>
            </Tooltip>
          </>
        )}
        <Button onClick={() => openQuickAdd()} className="gap-1 rounded-full max-sm:size-8 max-sm:px-0 lg:max-xl:size-9 lg:max-xl:px-0" aria-label="New task" data-keys="N">
          <Plus /> <span className="hidden sm:inline lg:max-xl:hidden">New task</span>
        </Button>
      </div>
    </header>
  );
}
