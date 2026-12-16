import { motion } from 'framer-motion';
import { ChevronsLeft, ChevronsRight, Plus } from 'lucide-react';
import { useNavItems, type NavItem } from './nav';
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
const CORE = new Set(['dashboard', 'today', 'tasks', 'projects', 'team']);
/** Shown at the foot of the sidebar, not in the main list. */
const FOOT = new Set(['settings', 'help']);

function NavButton({ item, active, collapsed, onClick }: { item: NavItem; active: boolean; collapsed: boolean; onClick: () => void }) {
  const Icon = item.icon;
  const onDrop = NAV_DROPS[item.name];
  const drop = useDropTarget({ accept: onDrop ? ['task'] : [], onDrop });
  const btn = (
    <button
      onClick={onClick}
      {...(onDrop ? drop.props : {})}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'group relative flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-[0.82rem] font-medium transition-colors cursor-pointer',
        active ? 'text-foreground' : 'text-muted-foreground hover:bg-accent/70 hover:text-foreground',
        collapsed && 'justify-center px-0',
        drop.active && 'outline-1 outline-dashed outline-primary/50',
        drop.over && 'bg-primary/10 text-primary outline-primary outline-solid',
      )}
    >
      {active && (
        <motion.span
          layoutId="nav-active"
          className="absolute inset-0 rounded-md bg-card shadow-[var(--shadow-soft)] ring-1 ring-border"
          transition={{ type: 'spring', bounce: 0.15, duration: 0.4 }}
        />
      )}
      <Icon className={cn('relative z-10 size-4 shrink-0', active && 'text-primary')} />
      {!collapsed && <span className="relative z-10 flex-1 text-left truncate">{item.label}</span>}
      {!collapsed && <span className="relative z-10 hidden text-[0.65rem] font-normal text-muted-foreground/60 group-hover:inline">{item.shortcut}</span>}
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

  return (
    <aside
      className={cn(
        'flex h-full flex-col border-r bg-sidebar transition-[width] duration-200 ease-out',
        collapsed ? 'w-[60px]' : 'w-[236px]',
      )}
    >
      <div className={cn('flex h-14 items-center gap-2 px-3', collapsed && 'justify-center px-0')}>
        <Logo />
        {!collapsed && (
          <div className="flex-1 leading-tight">
            <div className="text-[0.9rem] font-semibold tracking-tight">Orbit</div>
            <div className="text-[0.65rem] text-muted-foreground">Personal workspace</div>
          </div>
        )}
        {!mobile && !collapsed && (
          <button onClick={() => updateSettings({ sidebarCollapsed: true })} className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer" aria-label="Collapse sidebar">
            <ChevronsLeft className="size-4" />
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto px-2 pb-3">
        <div className="space-y-0.5">
          {NAV_ITEMS.filter((i) => !FOOT.has(i.name))
            .filter((item) => !minimal || CORE.has(item.name))
            .map((item) => (
              <NavButton key={item.name} item={item} active={route.name === item.name} collapsed={collapsed} onClick={() => go(item.name)} />
            ))}
        </div>

        <AdvancedOptions block label="More views" summary={minimal && !CORE.has(route.name) && !FOOT.has(route.name) && NAV_ITEMS.some((i) => i.name === route.name) ? `On: ${NAV_ITEMS.find((i) => i.name === route.name)?.label ?? ''}` : undefined}>
        {minimal && (
          <div className="space-y-0.5">
            {NAV_ITEMS.filter((i) => !FOOT.has(i.name))
              .filter((item) => !CORE.has(item.name))
              .map((item) => (
                <NavButton key={item.name} item={item} active={route.name === item.name} collapsed={false} onClick={() => go(item.name)} />
              ))}
          </div>
        )}
        {!collapsed && (
          <div className="mt-5">
            <div className="mb-1 flex items-center justify-between px-2.5">
              <span className="text-[0.7rem] font-semibold uppercase tracking-wider text-muted-foreground">Active projects</span>
              <button onClick={() => openProject(null)} className="-m-1 rounded p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer" aria-label="New project" title="New project">
                <Plus className="size-3.5" />
              </button>
            </div>
            <div className="space-y-px">
              {active.map((p) => (
                <SidebarProject key={p.id} project={p} progress={progress.get(p.id) ?? 0} current={route.name === 'projects' && route.param === p.id} onOpen={() => go('projects', p.id)} />
              ))}
            </div>
          </div>
        )}
        </AdvancedOptions>
      </nav>

      <div className="border-t p-2">
        <NavButton item={NAV_ITEMS.find((i) => i.name === 'help')!} active={route.name === 'help'} collapsed={collapsed} onClick={() => go('help')} />
        <NavButton item={NAV_ITEMS.find((i) => i.name === 'settings')!} active={route.name === 'settings'} collapsed={collapsed} onClick={() => go('settings')} />
        {!mobile && collapsed && (
          <button onClick={() => updateSettings({ sidebarCollapsed: false })} className="mt-1 flex h-8 w-full items-center justify-center rounded-md text-muted-foreground hover:bg-accent cursor-pointer" aria-label="Expand sidebar">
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
