import { motion } from 'framer-motion';
import { ChevronDown, ChevronRight, ChevronsLeft, ChevronsRight, Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { EXTRA_ITEMS, groupNav, useNavItems, type NavItem } from './nav';
import { usePersistentState } from '@/hooks/usePersistentState';
import { Logo } from './Logo';
import { navigate, useRoute } from '@/hooks/useRoute';
import { useWorkspace } from '@/hooks/useData';
import { updateSettings, useSettings } from '@/store/settings';
import { openProject, uiStore } from '@/store/ui';
import { Tooltip } from '@/components/ui/tooltip';
import { ProjectDot } from '@/components/common/badges';
import { cn } from '@/lib/utils';
import { AdvancedOptions, useMinimalisticMode } from '@/lib/minimalMode';
import { draggableProps, useDropTarget, type DragItem } from '@/lib/drag';
import { linkNoteToProject, moveTaskToProject, planToday } from '@/lib/dropActions';
import { isActiveProject } from '@/lib/metrics';
import type { Project } from '@/types/models';

/** Sidebar entries that take a dropped task: Today plans it in the next free slot. */
const NAV_DROPS: Partial<Record<NavItem['name'], (item: DragItem) => void>> = {
  today: (i) => void planToday(i.id),
};

/** Minimalistic Mode keeps these views in sight; the rest sit under "More views". */
const CORE = new Set(['dashboard', 'today', 'planner', 'tasks', 'projects', 'goals', 'notes', 'flowcharts', 'team', 'passwords']);
/** Shown at the foot of the sidebar, not in the main list. */
const FOOT = new Set(['settings', 'help']);

function NavButton({ item, active, collapsed, onClick, sub = false, hint = true }: { item: NavItem; active: boolean; collapsed: boolean; onClick: () => void; sub?: boolean; hint?: boolean }) {
  const Icon = item.icon;
  const onDrop = NAV_DROPS[item.name];
  const drop = useDropTarget({ accept: onDrop ? ['task'] : [], onDrop });
  const btn = (
    <button
      onClick={onClick}
      {...(onDrop ? drop.props : {})}
      aria-current={active ? 'page' : undefined}
      data-keys={item.shortcut}
      data-keys-inset={hint ? undefined : 30}
      className={cn(
        'group relative flex w-full items-center gap-2.5 rounded-md px-2.5 font-medium transition-colors cursor-pointer',
        sub ? 'h-7 text-[0.78rem]' : 'h-8 text-[0.82rem]',
        active ? 'text-foreground' : 'text-muted-foreground hover:bg-accent/70 hover:text-foreground',
        collapsed && 'justify-center px-0',
        drop.active && 'outline-1 outline-dashed outline-primary/50',
        drop.over && 'bg-primary/10 text-primary outline-primary outline-solid',
      )}
    >
      {active && (
        <motion.span
          layoutId="nav-active"
          className="absolute inset-0 rounded-md bg-card shadow-[var(--shadow-soft)] ring-1 ring-inset ring-border"
          transition={{ type: 'spring', bounce: 0.15, duration: 0.4 }}
        />
      )}
      <Icon className={cn('relative z-10 shrink-0', sub ? 'size-3.5' : 'size-4', active && 'text-primary')} />
      {!collapsed && <span className="relative z-10 flex-1 text-left truncate">{item.label}</span>}
      {!collapsed && hint && <span className="relative z-10 hidden text-[0.65rem] font-normal text-muted-foreground/60 group-hover:inline">{item.shortcut}</span>}
    </button>
  );
  return collapsed ? (
    <Tooltip content={item.label} side="right">
      {btn}
    </Tooltip>
  ) : (
    btn
  );
}

export function Sidebar({ mobile = false }: { mobile?: boolean }) {
  const route = useRoute();
  const NAV_ITEMS = useNavItems();
  const collapsedSetting = useSettings((s) => s.sidebarCollapsed);
  const [minimal] = useMinimalisticMode();
  const collapsed = mobile || minimal ? false : collapsedSetting;
  const { projects, progress } = useWorkspace();
  const active = projects.filter(isActiveProject).slice(0, 8);
  const go = (n: NavItem['name'], param?: string) => {
    navigate(n, param);
    uiStore.set({ mobileNavOpen: false });
  };
  const groups = groupNav(NAV_ITEMS.filter((i) => !FOOT.has(i.name)));
  const [closedSections, setClosedSections] = usePersistentState<Record<string, boolean>>('sidebar-closed-sections', {});
  // Minimalistic Mode keeps sub-pages folded away unless opened there.
  const [openSubsNormal, setOpenSubsNormal] = usePersistentState<Record<string, boolean>>('sidebar-open-subs', { projects: true });
  const [openSubsMinimal, setOpenSubsMinimal] = usePersistentState<Record<string, boolean>>('sidebar-open-subs-minimal', {});
  const openSubs = minimal ? openSubsMinimal : openSubsNormal;
  const setOpenSubs = minimal ? setOpenSubsMinimal : setOpenSubsNormal;

  /** Sub-pages under a page: Today's briefing, Focus mode and shutdown, and the active projects under Projects. */
  const subsFor = (name: NavItem['name']): ReactNode => {
    if (name === 'today')
      return EXTRA_ITEMS.map((i) => (
        <NavButton key={i.name} item={i} sub active={route.name === i.name} collapsed={false} onClick={() => go(i.name)} />
      ));
    if (name === 'projects')
      return (
        <>
          {active.map((p) => (
            <SidebarProject key={p.id} project={p} progress={progress.get(p.id) ?? 0} current={route.name === 'projects' && route.param === p.id} onOpen={() => go('projects', p.id)} />
          ))}
          <button onClick={() => openProject(null)} className="flex h-7 w-full items-center gap-2 rounded-md px-2.5 text-[0.75rem] text-muted-foreground hover:bg-accent/70 hover:text-foreground cursor-pointer">
            <Plus className="size-3" /> New project
          </button>
        </>
      );
    return null;
  };

  return (
    <aside
      className={cn(
        'flex h-full flex-col border-r bg-sidebar transition-[width] duration-200 ease-out',
        collapsed ? 'w-[60px]' : 'w-[236px]',
      )}
    >
      <div className={cn('flex h-12 items-center gap-2 px-3', collapsed && 'justify-center px-0')}>
        <button
          type="button"
          onClick={() => go('dashboard')}
          className={cn('flex min-w-0 items-center gap-2 rounded-lg text-left transition-opacity hover:opacity-80 cursor-pointer', !collapsed && 'flex-1')}
          aria-label="Sundial home"
          title="Go to Home"
        >
          <Logo />
          {!collapsed && (
            <div className="min-w-0 flex-1 leading-tight">
              <div className="text-[0.95rem] font-semibold tracking-tight">Sundial</div>
            </div>
          )}
        </button>
        {!mobile && !collapsed && (
          <button onClick={() => updateSettings({ sidebarCollapsed: true })} className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer" aria-label="Collapse sidebar" data-keys="[">
            <ChevronsLeft className="size-4" />
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto px-2 pb-3" aria-label="Pages">
        {groups.map(({ section, items }, gi) => {
          const shown = items.filter((i) => !minimal || CORE.has(i.name));
          if (!shown.length) return null;
          const closed = !collapsed && !!section.label && !!closedSections[section.id];
          // A folded section still shows the page you are on.
          const visible = closed ? shown.filter((i) => i.name === route.name) : shown;
          return (
            <div key={section.id} className={cn(gi > 0 && (collapsed ? 'mt-2 border-t pt-2' : 'mt-3'))} role="group" aria-label={section.label || 'Start'}>
              {section.label && !collapsed && (
                <button
                  onClick={() => setClosedSections((c) => ({ ...c, [section.id]: !c[section.id] }))}
                  aria-expanded={!closed}
                  title={closed ? `Show ${section.label}` : `Fold ${section.label}`}
                  className="group/sec mb-0.5 flex h-6 w-full items-center gap-1 rounded px-2.5 text-[0.68rem] font-semibold uppercase tracking-wider text-muted-foreground/80 hover:text-foreground cursor-pointer"
                >
                  <span className="flex-1 text-left">{section.label}</span>
                  <ChevronDown className={cn('size-3 transition-transform', closed ? '-rotate-90' : 'opacity-0 group-hover/sec:opacity-100 group-focus-visible/sec:opacity-100')} />
                </button>
              )}
              <div className="space-y-0.5">
                {visible.map((item) => {
                  const children = collapsed ? null : subsFor(item.name);
                  const btn = <NavButton item={item} active={route.name === item.name} collapsed={collapsed} onClick={() => go(item.name)} hint={!children} />;
                  if (!children) return <div key={item.name}>{btn}</div>;
                  const open = !!openSubs[item.name];
                  return (
                    <div key={item.name}>
                      <div className="relative">
                        {btn}
                        <button
                          onClick={() => setOpenSubs((o) => ({ ...o, [item.name]: !o[item.name] }))}
                          aria-expanded={open}
                          aria-label={`${open ? 'Hide' : 'Show'} ${item.label} sub-pages`}
                          title={open ? 'Hide' : 'Show more'}
                          className="absolute right-1 top-1/2 z-20 -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
                        >
                          {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                        </button>
                      </div>
                      {open && <div className="mb-1 ml-[1.15rem] mt-0.5 space-y-px border-l pl-1.5">{children}</div>}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}

        <AdvancedOptions block label="More views" summary={minimal && !CORE.has(route.name) && !FOOT.has(route.name) && NAV_ITEMS.some((i) => i.name === route.name) ? `On: ${NAV_ITEMS.find((i) => i.name === route.name)?.label ?? ''}` : undefined}>
          {minimal && (
            <div className="space-y-0.5">
              {groups
                .flatMap((g) => g.items)
                .filter((item) => !CORE.has(item.name))
                .map((item) => (
                  <NavButton key={item.name} item={item} active={route.name === item.name} collapsed={false} onClick={() => go(item.name)} />
                ))}
            </div>
          )}
        </AdvancedOptions>
      </nav>

      <div className="border-t p-2">
        <NavButton item={NAV_ITEMS.find((i) => i.name === 'help')!} active={route.name === 'help'} collapsed={collapsed} onClick={() => go('help')} />
        <NavButton item={NAV_ITEMS.find((i) => i.name === 'settings')!} active={route.name === 'settings'} collapsed={collapsed} onClick={() => go('settings')} />
        {!mobile && collapsed && (
          <button onClick={() => updateSettings({ sidebarCollapsed: false })} className="mt-1 flex h-8 w-full items-center justify-center rounded-md text-muted-foreground hover:bg-accent cursor-pointer" aria-label="Expand sidebar" data-keys="[">
            <ChevronsRight className="size-4" />
          </button>
        )}
      </div>
    </aside>
  );
}

/** A project in the sidebar: drop a task on it to move the task there, or a note to link it. */
function SidebarProject({ project: p, progress, current, onOpen }: { project: Project; progress: number; current: boolean; onOpen: () => void }) {
  const drop = useDropTarget({
    accept: ['task', 'note'],
    onDrop: (item) => void (item.kind === 'task' ? moveTaskToProject(item.id, p.id) : linkNoteToProject(item.id, p.id)),
  });
  return (
    <button
      onClick={onOpen}
      {...drop.props}
      {...draggableProps({ kind: 'project', id: p.id, label: p.name })}
      className={cn(
        'flex h-7 w-full items-center gap-2 rounded-md px-2.5 text-[0.78rem] text-muted-foreground hover:bg-accent/70 hover:text-foreground cursor-pointer',
        current && 'bg-accent text-foreground',
        drop.active && 'outline-1 outline-dashed outline-primary/40',
        drop.over && 'bg-primary/10 text-primary outline-primary outline-solid',
      )}
      aria-label={`${p.name}, ${progress}% done`}
      title={`${p.name} · ${progress}% done`}
    >
      <ProjectDot color={p.color} />
      <span className="flex-1 truncate text-left">{p.name}</span>
      <span className="text-[0.65rem] tabular-nums">{progress}%</span>
    </button>
  );
}
