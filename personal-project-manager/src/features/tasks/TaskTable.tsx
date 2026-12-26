import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { addDays, nextMonday } from 'date-fns';
import { ArrowDown, ArrowUp, CalendarDays, Check, ChevronDown, ChevronRight, CircleDot, Columns3, Copy, FileOutput, Flag, Folder, GripVertical, Link2, Maximize2, Plus, Trash2, X } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/empty';
import { DueLabel, PriorityBadge, ProjectDot, TagList, TaskMarkers, TaskStatusBadge } from '@/components/common/badges';
import { DateCell, DurationCell, PriorityCell, ProgressCell, ProjectCell, StatusCell, TitleCell } from './cells';
import { useWorkspace } from '@/hooks/useData';
import { usePersistentState } from '@/hooks/usePersistentState';
import { bulkUpdateTasks, chainTasks, copyTasks, undoChange, updateTask } from '@/db/repository';
import { askDeleteTasks } from '@/lib/deleteActions';
import { db } from '@/db/database';
import { openQuickAdd, openTask } from '@/store/ui';
import { toast } from '@/store/toast';
import { PRIORITY_META, resolveTaskColor, TASK_STATUS_META } from '@/lib/constants';
import { setActiveSelection } from '@/store/clipboard';
import { openDependencyCount } from '@/lib/filters';
import { riskLabel, riskScore } from '@/lib/priority';
import { PRIORITIES, TASK_STATUSES, type Task, type TaskSort, type TaskSortKey } from '@/types/models';
import { cn, formatHours, parseDate, pluralize, sum, toISODate } from '@/lib/utils';
import { ListChecks } from 'lucide-react';
import { draggableProps, useDropTarget } from '@/lib/drag';
import { setTaskField } from '@/lib/dropActions';
import type { ReactNode } from 'react';
import { useSettings } from '@/store/settings';
import { personOptions, useTeam } from '@/hooks/useTeam';
import { NativeSelect } from '@/components/ui/input';
import { openHandover } from '@/components/forms/HandoverDialog';
import { finishedDate } from '@/components/common/DraftFields';

/** A table group takes tasks dropped from another group, and gives them its status, priority or project. */
function GroupDrop({ label, defaults, enabled, children }: { label: string; defaults: Partial<Task>; enabled: boolean; children: ReactNode }) {
  const drop = useDropTarget({
    accept: enabled ? ['task'] : [],
    onDrop: (item) => void setTaskField(item.id, defaults, `Moved to ${label}`),
  });
  return (
    <div {...drop.props} data-drop-group={label} className={cn('transition-colors', drop.active && 'bg-primary/[0.02]', drop.over && 'bg-primary/[0.07] outline-2 -outline-offset-2 outline-dashed outline-primary/60')}>
      {children}
    </div>
  );
}

type ColumnId = 'assignee' | 'project' | 'status' | 'priority' | 'due' | 'progress' | 'estimated' | 'actual' | 'tags' | 'risk';

interface ColumnDef {
  id: ColumnId;
  label: string;
  width: string;
  sortKey?: TaskSortKey;
}

const COLUMNS: ColumnDef[] = [
  { id: 'project', label: 'Project', width: '180px', sortKey: 'project' },
  { id: 'assignee', label: 'Assignee', width: '140px' },
  { id: 'status', label: 'Status', width: '118px' },
  { id: 'priority', label: 'Priority', width: '112px', sortKey: 'priority' },
  { id: 'due', label: 'Due date', width: '128px', sortKey: 'deadline' },
  { id: 'progress', label: 'Progress', width: '130px', sortKey: 'progress' },
  { id: 'estimated', label: 'Estimated', width: '88px', sortKey: 'estimated' },
  { id: 'actual', label: 'Actual', width: '88px', sortKey: 'actual' },
  { id: 'risk', label: 'Risk', width: '84px', sortKey: 'risk' },
  { id: 'tags', label: 'Tags', width: '160px' },
];

// Hours columns are one click away in the column picker; a personal planner leads with what and when.
const DEFAULT_VISIBLE: ColumnId[] = ['project', 'status', 'priority', 'due', 'progress'];

export type GroupBy = 'project' | 'status' | 'priority' | 'assignee' | 'none';

/** Set or move the due date of several tasks at once, with Undo. */
async function reschedule(ids: string[], due: (t: Task) => string | null, label: string) {
  const before = (await db.tasks.bulkGet(ids)).filter((x): x is Task => !!x);
  const entry = await bulkUpdateTasks(before.map((t) => t.id), (t) => ({ dueDate: due(t) }), `reschedule ${pluralize(before.length, 'task')}`);
  toast(`Rescheduled ${pluralize(before.length, 'task')}`, { tone: 'success', description: label, action: undoChange(entry) });
}

const GROUP_PAGE_SIZE = 100;
/** Up to this many rows are drawn at once; in a longer table, groups are drawn as they are scrolled to. */
const DRAW_ALL_ROWS = 300;
const ROW_PX = 40;

/** A group's rows, drawn when it comes near the screen. Until then an empty box of the same height keeps the scroll bar honest. */
function WhenNear({ rows, lazy, children }: { rows: number; lazy: boolean; children: () => ReactNode }) {
  const [near, setNear] = useState(!lazy);
  const ref = useRef<HTMLDivElement>(null);
  const show = near || !lazy;
  useEffect(() => {
    const el = ref.current;
    if (show || !el) return;
    const io = new IntersectionObserver((seen) => seen.some((s) => s.isIntersecting) && setNear(true), { rootMargin: '800px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [show]);
  return show ? <>{children()}</> : <div ref={ref} style={{ height: rows * ROW_PX }} aria-hidden />;
}

function useIsDesktopViewport(): boolean {
  const [desktop, setDesktop] = useState(() => (typeof window === 'undefined' ? true : window.matchMedia('(min-width: 640px)').matches));
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 640px)');
    const onChange = () => setDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return desktop;
}

export function TaskTable({ tasks, sort, onSort, groupBy }: { tasks: Task[]; sort: TaskSort; onSort: (s: TaskSort) => void; groupBy: GroupBy }) {
  const isDesktopView = useIsDesktopViewport();
  const { projects, projectById, goalById, taskById } = useWorkspace();
  const [visible, setVisible] = usePersistentState<ColumnId[]>('table-columns', DEFAULT_VISIBLE);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [groupLimits, setGroupLimits] = useState<Record<string, number>>({});
  // The group header already names the project, so the column would only repeat it.
  const teamMode = useSettings((s) => s.teamMode);
  const team = useTeam();
  // Assignee is a Team mode column only; personal mode never sees it.
  const columns = teamMode ? COLUMNS : COLUMNS.filter((c) => c.id !== 'assignee');
  const [showAssignee, setShowAssignee] = usePersistentState('table-assignee', true);
  const isOn = (id: ColumnId) => (id === 'assignee' ? showAssignee : visible.includes(id));
  const cols = columns.filter((c) => isOn(c.id) && !(groupBy === 'project' && c.id === 'project') && !(groupBy === 'assignee' && c.id === 'assignee'));
  // One template for the header and every row. The last 36px track holds the column picker in the
  // header and is empty in rows, so header labels sit exactly over their cells.
  const template = `52px minmax(240px,1fr) ${cols.map((c) => c.width).join(' ')} 36px`;

  const groups = useMemo(() => {
    if (groupBy === 'none') return [{ key: 'all', label: 'All tasks', color: 'var(--primary)', tasks, defaults: {} as Partial<Task> }];
    if (groupBy === 'status')
      return TASK_STATUSES.map((s) => ({ key: s, label: TASK_STATUS_META[s].label, color: TASK_STATUS_META[s].color, tasks: tasks.filter((t) => t.status === s), defaults: { status: s } as Partial<Task> }));
    if (groupBy === 'priority')
      return PRIORITIES.map((p) => ({ key: p, label: PRIORITY_META[p].label, color: PRIORITY_META[p].color, tasks: tasks.filter((t) => t.priority === p), defaults: { priority: p, priorityOverride: true } as Partial<Task> }));
    if (groupBy === 'assignee' && teamMode) {
      const who = Array.from(new Set(tasks.map((t) => t.assigneeId ?? '')));
      return who
        .map((id) => ({ key: id || 'me', label: team.nameOf(id || null), color: 'var(--primary)', tasks: tasks.filter((t) => (t.assigneeId ?? '') === id), defaults: { assigneeId: id || null } as Partial<Task> }))
        .sort((a, b) => (a.key === 'me' ? -1 : b.key === 'me' ? 1 : a.label.localeCompare(b.label)));
    }
    // Projects first, then goals (for tasks that belong straight to a goal), then Unattached last.
    const groupOf = (t: Task) => (t.projectId && projectById.has(t.projectId) ? t.projectId : t.goalId && goalById.has(t.goalId) ? `goal:${t.goalId}` : 'none');
    const rank = (key: string) => (key === 'none' ? 2 : key.startsWith('goal:') ? 1 : 0);
    const byGroup = new Map<string, Task[]>();
    for (const t of tasks) {
      const key = groupOf(t);
      const list = byGroup.get(key);
      if (list) list.push(t);
      else byGroup.set(key, [t]);
    }
    return [...byGroup]
      .map(([id, list]) => {
        if (id === 'none') return { key: id, label: 'Unattached', color: '#8b8d98', tasks: list, defaults: { projectId: null, goalId: null } as Partial<Task> };
        if (id.startsWith('goal:')) {
          const g = goalById.get(id.slice(5))!;
          return { key: id, label: `Goal · ${g.title}`, color: g.color, tasks: list, defaults: { projectId: null, goalId: g.id } as Partial<Task> };
        }
        const p = projectById.get(id)!;
        return { key: id, label: p.name, color: p.color, tasks: list, defaults: { projectId: p.id, goalId: null } as Partial<Task> };
      })
      .sort((a, b) => rank(a.key) - rank(b.key) || a.label.localeCompare(b.label));
  }, [groupBy, tasks, projectById, goalById, teamMode, team]);

  const allSelected = tasks.length > 0 && tasks.every((t) => selected.has(t.id));
  const toggle = (id: string) => setSelected((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });
  const ids = Array.from(selected).filter((id) => taskById.has(id));
  useEffect(() => {
    if (ids.length > 0) {
      const first = taskById.get(ids[0]);
      setActiveSelection({ kind: 'tasks', ids, label: ids.length === 1 ? first?.title : undefined });
    }
  }, [ids.join(','), taskById]);
  const showHours = visible.includes('estimated') || visible.includes('actual');

  const header = (c: ColumnDef) => {
    const active = c.sortKey && sort.key === c.sortKey;
    return (
      <button
        key={c.id}
        disabled={!c.sortKey}
        onClick={() => c.sortKey && onSort({ key: c.sortKey, direction: active && sort.direction === 'desc' ? 'asc' : 'desc' })}
        className={cn('flex min-w-0 items-center gap-1 whitespace-nowrap px-2 text-left', (c.id === 'estimated' || c.id === 'actual') && 'justify-end pr-5', ' text-[0.7rem] font-medium text-muted-foreground', c.sortKey && 'hover:text-foreground cursor-pointer', active && 'text-foreground')}
      >
        {c.label}
        {active && (sort.direction === 'asc' ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
      </button>
    );
  };

  const cell = (c: ColumnDef, t: Task) => {
    switch (c.id) {
      case 'assignee':
        return (
          <span className="flex h-full items-center px-1">
            <NativeSelect aria-label="Assignee" className="h-7 w-full border-transparent bg-transparent shadow-none hover:border-border" value={t.assigneeId ?? ''} onChange={(v) => void updateTask(t.id, { assigneeId: v || null })} options={personOptions(team)} />
          </span>
        );
      case 'project':
        return <ProjectCell task={t} projects={projects} projectById={projectById} />;
      case 'status':
        return <StatusCell task={t} />;
      case 'priority':
        return <PriorityCell task={t} />;
      case 'due':
        return <DateCell task={t} />;
      case 'progress':
        return <ProgressCell task={t} />;
      case 'estimated':
        return <DurationCell hours={t.estimatedHours} onCommit={(v) => void updateTask(t.id, { estimatedHours: v })} label={`Estimate for ${t.title}`} />;
      case 'actual':
        return (
          <div className={cn('h-full', t.estimatedHours > 0 && t.actualHours > t.estimatedHours && '[&_input]:text-red-600 dark:[&_input]:text-red-400')}>
            <DurationCell hours={t.actualHours} onCommit={(v) => void updateTask(t.id, { actualHours: v })} label={`Time spent on ${t.title}`} />
          </div>
        );
      case 'risk': {
        const r = riskScore(t, openDependencyCount(t, taskById));
        const l = riskLabel(r);
        return (
          <span className={cn('flex h-full items-center px-2 text-[0.72rem] font-medium', l === 'High' ? 'text-red-600 dark:text-red-400' : l === 'Medium' ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground')}>
            {t.status === 'done' ? '–' : `${l} · ${r}`}
          </span>
        );
      }
      case 'tags':
        return (
          <span className="flex h-full items-center overflow-hidden px-2">
            <TagList tags={t.tags} max={2} />
          </span>
        );
    }
  };

  if (tasks.length === 0) {
    return (
      <div className="rounded-xl border bg-card">
        <EmptyState icon={<ListChecks />} title="No tasks match" description="Clear filters or add a new task." />
      </div>
    );
  }

  return (
    <div className="relative">
      <div className="overflow-x-auto rounded-xl border bg-card max-sm:overflow-x-hidden shadow-[var(--shadow-soft)]">
        <div className="sm:min-w-fit">
          <div className="sticky top-0 z-10 grid h-9 items-center border-b bg-muted/40 max-sm:hidden" style={{ gridTemplateColumns: template }}>
            <div className="flex justify-center">
              <Checkbox checked={allSelected ? true : selected.size ? 'indeterminate' : false} onCheckedChange={(c) => setSelected(c ? new Set(tasks.map((t) => t.id)) : new Set())} aria-label="Select all" />
            </div>
            <button onClick={() => onSort({ key: 'title', direction: sort.key === 'title' && sort.direction === 'asc' ? 'desc' : 'asc' })} className="flex items-center gap-1 px-1 text-left text-[0.7rem] font-medium text-muted-foreground hover:text-foreground cursor-pointer">
              Task {sort.key === 'title' && (sort.direction === 'asc' ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
            </button>
            {cols.map(header)}
            <div className="flex justify-center">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon-sm" className="max-w-full !min-w-0" aria-label="Choose columns" title="Choose columns">
                    <Columns3 />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuLabel>Visible columns</DropdownMenuLabel>
                  {columns.map((c) => (
                    <DropdownMenuCheckboxItem key={c.id} checked={isOn(c.id)} onCheckedChange={(on) => c.id === 'assignee' ? setShowAssignee(on) : setVisible(on ? COLUMNS.filter((x) => x.id === c.id || visible.includes(x.id)).map((x) => x.id) : visible.filter((x) => x !== c.id))}>
                      {c.label}
                    </DropdownMenuCheckboxItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          {groups.map((g) => {
            const isCollapsed = collapsed.has(g.key);
            const est = sum(g.tasks.map((t) => t.estimatedHours));
            const act = sum(g.tasks.map((t) => t.actualHours));
            const done = g.tasks.filter((t) => t.status === 'done').length;
            return (
              <GroupDrop key={g.key} label={g.label} defaults={g.defaults} enabled={groupBy !== 'none'}>
                {groupBy !== 'none' && (
                  <div className="flex h-10 items-center gap-2 border-b bg-card px-3">
                    <button onClick={() => setCollapsed((s) => { const n = new Set(s); if (n.has(g.key)) n.delete(g.key); else n.add(g.key); return n; })} className="rounded p-0.5 hover:bg-accent cursor-pointer" aria-expanded={!isCollapsed} aria-label={`${g.label} group`}>
                      {isCollapsed ? <ChevronRight className="size-4" /> : <ChevronDown className="size-4" />}
                    </button>
                    {/* The colour sits in a dot: a project's own colour is not always readable as text. */}
                    <span className="inline-flex min-w-0 items-center gap-1.5 text-[0.82rem] font-semibold" title={g.label}>
                      {g.color && <span className="size-2 shrink-0 rounded-full" style={{ background: g.color }} aria-hidden />}
                      <span className="truncate">{g.label}</span>
                    </span>
                    <span className="shrink-0 text-[0.7rem] text-muted-foreground">
                      {pluralize(g.tasks.length, 'task')} · {done} done
                      {showHours && <span className="max-sm:hidden"> · {formatHours(act)} / {formatHours(est)}</span>}
                    </span>
                  </div>
                )}
                {!isCollapsed && (
                  <WhenNear rows={Math.min(g.tasks.length, groupLimits[g.key] ?? GROUP_PAGE_SIZE) + 1} lazy={tasks.length > DRAW_ALL_ROWS}>
                {() => {
                  const limit = groupLimits[g.key] ?? GROUP_PAGE_SIZE;
                  const shownTasks = g.tasks.length > limit ? g.tasks.slice(0, limit) : g.tasks;
                  const remaining = g.tasks.length - shownTasks.length;
                  const rowsNode = (
                    <>
                      {shownTasks.map((t) => (
                        <div key={t.id}>
                          {!isDesktopView ? (
                            <MobileTaskRow task={t} color={g.color} />
                          ) : (
                            <div
                              data-drag-preview
                              onMouseEnter={() => {
                                if (ids.length === 0) setActiveSelection({ kind: 'tasks', ids: [t.id], label: t.title });
                              }}
                              className={cn('group grid h-10 items-stretch border-b bg-card text-sm transition-colors hover:bg-accent/30', selected.has(t.id) && 'bg-primary/5')}
                              style={{ gridTemplateColumns: template }}
                            >
                              <div className="relative flex items-center justify-center gap-0.5">
                                <span className="absolute inset-y-0 left-0 w-[3px]" style={{ background: t.color || resolveTaskColor(t, projectById, goalById) || g.color }} />
                                <span {...draggableProps({ kind: 'task', id: t.id, label: t.title })} className="cursor-grab rounded p-0.5 text-muted-foreground/40 hover:bg-accent hover:text-foreground active:cursor-grabbing" role="img" aria-label={`Drag ${t.title}`} title="Drag to another group, a project in the sidebar, or the dock">
                                  <GripVertical className="size-3.5" />
                                </span>
                                <Checkbox checked={selected.has(t.id)} onCheckedChange={() => toggle(t.id)} aria-label={`Select ${t.title}`} />
                              </div>
                              <div className="flex min-w-0 items-center gap-1.5 border-r pr-2">
                                <TitleCell task={t} onOpen={() => openTask(t.id)} />
                                <TaskMarkers task={t} />
                                {t.dependencies.length > 0 && <span className="shrink-0 rounded bg-muted px-1 text-[0.65rem] text-muted-foreground" title="Dependencies">⛓ {t.dependencies.length}</span>}
                                <button onClick={() => openTask(t.id)} className="shrink-0 rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-accent hover:text-foreground group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100 cursor-pointer" aria-label={`Open ${t.title}`} title="Open all details">
                                  <Maximize2 className="size-3.5" />
                                </button>
                              </div>
                              {cols.map((c) => (
                                <div key={c.id} className="min-w-0 border-r">
                                  {cell(c, t)}
                                </div>
                              ))}
                              <div aria-hidden />
                            </div>
                          )}
                        </div>
                      ))}
                      {remaining > 0 && (
                        <button
                          type="button"
                          onClick={() => setGroupLimits((m) => ({ ...m, [g.key]: limit + GROUP_PAGE_SIZE }))}
                          className="flex h-9 w-full items-center justify-center gap-1.5 border-b bg-muted/20 px-4 text-xs font-medium text-primary transition-colors hover:bg-accent/40 cursor-pointer"
                        >
                          Show {Math.min(GROUP_PAGE_SIZE, remaining)} more ({remaining} remaining)
                        </button>
                      )}
                      {/* Add right where the tasks are: the new task lands in this group. */}
                      <button
                        onClick={() => openQuickAdd({ ...g.defaults })}
                        className="flex h-9 w-full items-center gap-1.5 border-b bg-card px-4 text-left text-[0.78rem] text-muted-foreground transition-colors hover:bg-accent/40 hover:text-foreground cursor-pointer"
                      >
                        <Plus className="size-3.5 shrink-0" /> <span className="truncate">Add task{groupBy === 'project' && g.key !== 'none' ? ` to ${g.label.replace(/^Goal · /, '')}` : ''}</span>
                      </button>
                    </>
                  );
                  if (g.tasks.length > 50) return <div>{rowsNode}</div>;
                  return (
                    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.18 }} className="overflow-hidden">
                      {rowsNode}
                    </motion.div>
                  );
                }}
                  </WhenNear>
                )}
              </GroupDrop>
            );
          })}
        </div>
      </div>

      <AnimatePresence>
        {ids.length > 0 && (
          <motion.div initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }} className="fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-xl border bg-popover p-1.5 pl-3 shadow-[var(--shadow-float)]">
            <span className="mr-2 text-xs font-semibold">{ids.length} selected</span>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm">
                  <CircleDot /> Status
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                {TASK_STATUSES.map((s) => (
                  <DropdownMenuItem key={s} onSelect={() => void bulkUpdateTasks(ids, { status: s }).then(() => toast(`Updated ${pluralize(ids.length, 'task')}`, { tone: 'success' }))}>
                    <span className="size-2.5 rounded-sm" style={{ background: TASK_STATUS_META[s].color }} /> {TASK_STATUS_META[s].label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm">
                  <Flag /> Priority
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                {PRIORITIES.map((p) => (
                  <DropdownMenuItem key={p} onSelect={() => void bulkUpdateTasks(ids, { priority: p, priorityOverride: true })}>
                    <span className="size-2.5 rounded-sm" style={{ background: PRIORITY_META[p].color }} /> {PRIORITY_META[p].label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm">
                  <Folder /> Project
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-60">
                <DropdownMenuItem onSelect={() => void bulkUpdateTasks(ids, { projectId: null })}>No project</DropdownMenuItem>
                {projects.map((p) => (
                  <DropdownMenuItem key={p.id} onSelect={() => void bulkUpdateTasks(ids, { projectId: p.id })}>
                    <ProjectDot color={p.color} /> <span className="truncate">{p.name}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm">
                  <CalendarDays /> Due
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-56">
                <DropdownMenuLabel>Set the due date</DropdownMenuLabel>
                {[
                  { label: 'Today', date: () => new Date() },
                  { label: 'Tomorrow', date: () => addDays(new Date(), 1) },
                  { label: 'Next Monday', date: () => nextMonday(new Date()) },
                  { label: 'In a week', date: () => addDays(new Date(), 7) },
                ].map((o) => (
                  <DropdownMenuItem key={o.label} onSelect={() => void reschedule(ids, () => toISODate(o.date()), o.label)}>
                    {o.label}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuLabel>Move by</DropdownMenuLabel>
                {[1, 7, -1].map((n) => (
                  <DropdownMenuItem key={n} onSelect={() => void reschedule(ids, (t) => (t.dueDate ? toISODate(addDays(parseDate(t.dueDate)!, n)) : t.dueDate), `${n > 0 ? '+' : ''}${n} day${Math.abs(n) > 1 ? 's' : ''}`)}>
                    {n > 0 ? `${n} day${n > 1 ? 's' : ''} later` : `${-n} day earlier`}
                  </DropdownMenuItem>
                ))}
                <div className="p-1.5" onKeyDown={(e) => e.stopPropagation()}>
                  <input
                    type="date"
                    aria-label="Pick a due date"
                    className="h-7 w-full rounded-md border bg-transparent px-2 text-xs"
                    onChange={(e) => finishedDate(e.target.value) && void reschedule(ids, () => e.target.value, e.target.value)}
                  />
                </div>
                <DropdownMenuItem onSelect={() => void reschedule(ids, () => null, 'No due date')}>Clear due date</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button
              variant="ghost"
              size="sm"
              title="Make copies of the selected tasks"
              onClick={async () => {
                const ordered = tasks.filter((t) => selected.has(t.id)).map((t) => t.id);
                const copies = await copyTasks(ordered);
                setSelected(new Set(copies.map((c) => c.id)));
                toast(`Copied ${pluralize(copies.length, 'task')}`, { tone: 'success', description: 'The copies are selected, ready to move or edit.', action: { label: 'Undo', onClick: () => void db.tasks.bulkDelete(copies.map((c) => c.id)) } });
              }}
            >
              <Copy /> Copy
            </Button>
            <Button variant="ghost" size="sm" title="Excel or text file with the selected tasks, their subtasks and notes" onClick={() => openHandover({ kind: 'task', ids })}>
              <FileOutput /> Hand over
            </Button>
            {ids.length > 1 && (
              <Button
                variant="ghost"
                size="sm"
                title="Each selected task comes after the one above it"
                onClick={async () => {
                  const ordered = tasks.filter((t) => selected.has(t.id)).map((t) => t.id);
                  const before = await chainTasks(ordered);
                  toast(`Linked ${pluralize(ordered.length, 'task')} in order`, { tone: 'success', description: 'Each one now comes after the one above it.', action: { label: 'Undo', onClick: () => void db.tasks.bulkPut(before) } });
                }}
              >
                <Link2 /> Chain in order
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={() => void askDeleteTasks(ids, { after: () => setSelected(new Set()) })}
            >
              <Trash2 /> Delete
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={() => setSelected(new Set())} aria-label="Clear selection">
              <X />
            </Button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Phones: one card per task (title on top, status, priority and due date below) instead of a sideways-scrolling table. */
function MobileTaskRow({ task: t, color }: { task: Task; color: string }) {
  const done = t.status === 'done';
  return (
    <div className="relative flex items-start gap-3 border-b bg-card py-2.5 pl-4 pr-3 sm:hidden">
      <span className="absolute inset-y-0 left-0 w-[3px]" style={{ background: color }} />
      <button
        onClick={async () => {
          const entry = await updateTask(t.id, done ? { status: 'todo' } : { status: 'done' });
          if (!done) toast('Marked done', { description: t.title, tone: 'success', action: undoChange(entry) });
        }}
        className={cn('-m-2 flex size-10 shrink-0 items-center justify-center cursor-pointer')}
        aria-label={done ? `Mark ${t.title} not done` : `Mark ${t.title} done`}
      >
        <span className={cn('flex size-5 items-center justify-center rounded-full border-2', done ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-muted-foreground/50 text-transparent')}>
          <Check className="size-3" strokeWidth={4} />
        </span>
      </button>
      <button onClick={() => openTask(t.id)} className="min-w-0 flex-1 text-left cursor-pointer">
        <span className={cn('line-clamp-2 text-[0.88rem] font-medium leading-snug', done && 'text-muted-foreground line-through decoration-muted-foreground/40')}>{t.title}</span>
        <span className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
          <TaskStatusBadge status={t.status} />
          <PriorityBadge priority={t.priority} />
          <DueLabel task={t} className="ml-auto whitespace-nowrap" />
        </span>
      </button>
    </div>
  );
}
