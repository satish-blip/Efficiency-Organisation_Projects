import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, CircleDot, Columns3, Copy, Flag, Folder, GripVertical, Link2, Maximize2, Plus, Trash2, X, Zap } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/empty';
import { ProjectDot, TagList, TaskMarkers } from '@/components/common/badges';
import { DateCell, NumberCell, PriorityCell, ProgressCell, ProjectCell, StatusCell, TitleCell } from './cells';
import { useWorkspace } from '@/hooks/useData';
import { usePersistentState } from '@/hooks/usePersistentState';
import { bulkUpdateTasks, chainTasks, copyTasks, deleteTasks, newTask, saveTask, updateTask } from '@/db/repository';
import { db } from '@/db/database';
import { openTask } from '@/store/ui';
import { toast } from '@/store/toast';
import { PRIORITY_META, TASK_STATUS_META } from '@/lib/constants';
import { openDependencyCount } from '@/lib/filters';
import { riskLabel, riskScore, suggestUrgency } from '@/lib/priority';
import { parseQuickAdd, quickTaskFields } from '@/lib/quickParse';
import { PRIORITIES, TASK_STATUSES, type Task, type TaskSort, type TaskSortKey } from '@/types/models';
import { cn, formatHours, pluralize, sum } from '@/lib/utils';
import { ListChecks } from 'lucide-react';
import { draggableProps, useDropTarget } from '@/lib/drag';
import { setTaskField } from '@/lib/dropActions';
import type { ReactNode } from 'react';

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

type ColumnId = 'project' | 'status' | 'priority' | 'due' | 'progress' | 'estimated' | 'actual' | 'tags' | 'risk' | 'owner';

interface ColumnDef {
  id: ColumnId;
  label: string;
  width: string;
  sortKey?: TaskSortKey;
}

const COLUMNS: ColumnDef[] = [
  { id: 'project', label: 'Project', width: '180px', sortKey: 'project' },
  { id: 'status', label: 'Status', width: '118px' },
  { id: 'priority', label: 'Priority', width: '112px', sortKey: 'priority' },
  { id: 'due', label: 'Due date', width: '128px', sortKey: 'deadline' },
  { id: 'progress', label: 'Progress', width: '130px', sortKey: 'progress' },
  { id: 'estimated', label: 'Estimated', width: '88px', sortKey: 'estimated' },
  { id: 'actual', label: 'Actual', width: '88px', sortKey: 'actual' },
  { id: 'risk', label: 'Risk', width: '84px', sortKey: 'risk' },
  { id: 'tags', label: 'Tags', width: '160px' },
  { id: 'owner', label: 'Owner', width: '100px' },
];

const DEFAULT_VISIBLE: ColumnId[] = ['project', 'status', 'priority', 'due', 'progress', 'estimated', 'actual'];

export type GroupBy = 'project' | 'status' | 'priority' | 'none';

export function TaskTable({ tasks, sort, onSort, groupBy }: { tasks: Task[]; sort: TaskSort; onSort: (s: TaskSort) => void; groupBy: GroupBy }) {
  const { projects, projectById, taskById } = useWorkspace();
  const [visible, setVisible] = usePersistentState<ColumnId[]>('table-columns', DEFAULT_VISIBLE);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState<Record<string, string>>({});
  // The group header already names the project, so the column would only repeat it.
  const cols = COLUMNS.filter((c) => visible.includes(c.id) && !(groupBy === 'project' && c.id === 'project'));
  const template = `52px minmax(260px,1fr) ${cols.map((c) => c.width).join(' ')}`;

  const groups = useMemo(() => {
    if (groupBy === 'none') return [{ key: 'all', label: 'All tasks', color: 'var(--primary)', tasks, defaults: {} as Partial<Task> }];
    if (groupBy === 'status')
      return TASK_STATUSES.map((s) => ({ key: s, label: TASK_STATUS_META[s].label, color: TASK_STATUS_META[s].color, tasks: tasks.filter((t) => t.status === s), defaults: { status: s } as Partial<Task> }));
    if (groupBy === 'priority')
      return PRIORITIES.map((p) => ({ key: p, label: PRIORITY_META[p].label, color: PRIORITY_META[p].color, tasks: tasks.filter((t) => t.priority === p), defaults: { priority: p, priorityOverride: true } as Partial<Task> }));
    const ids = Array.from(new Set(tasks.map((t) => t.projectId ?? 'none')));
    return ids
      .map((id) => {
        const p = id === 'none' ? undefined : projectById.get(id);
        return { key: id, label: p?.name ?? 'No project', color: p?.color ?? '#8b8d98', tasks: tasks.filter((t) => (t.projectId ?? 'none') === id), defaults: { projectId: p?.id ?? null } as Partial<Task> };
      })
      .sort((a, b) => (a.key === 'none' ? 1 : b.key === 'none' ? -1 : a.label.localeCompare(b.label)));
  }, [groupBy, tasks, projectById]);

  const allSelected = tasks.length > 0 && tasks.every((t) => selected.has(t.id));
  const toggle = (id: string) => setSelected((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });
  const ids = Array.from(selected).filter((id) => taskById.has(id));

  const header = (c: ColumnDef) => {
    const active = c.sortKey && sort.key === c.sortKey;
    return (
      <button
        key={c.id}
        disabled={!c.sortKey}
        onClick={() => c.sortKey && onSort({ key: c.sortKey, direction: active && sort.direction === 'desc' ? 'asc' : 'desc' })}
        className={cn('flex items-center gap-1 px-2 text-left text-[0.7rem] font-medium text-muted-foreground', c.sortKey && 'hover:text-foreground cursor-pointer', active && 'text-foreground')}
      >
        {c.label}
        {active && (sort.direction === 'asc' ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
      </button>
    );
  };

  const cell = (c: ColumnDef, t: Task) => {
    switch (c.id) {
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
        return <NumberCell value={t.estimatedHours} onCommit={(v) => void updateTask(t.id, { estimatedHours: v })} label="Estimated hours" />;
      case 'actual':
        return (
          <div className={cn('h-full', t.estimatedHours > 0 && t.actualHours > t.estimatedHours && '[&_input]:text-red-600 dark:[&_input]:text-red-400')}>
            <NumberCell value={t.actualHours} onCommit={(v) => void updateTask(t.id, { actualHours: v })} label="Actual hours" />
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
      case 'owner':
        return <span className="flex h-full items-center truncate px-2 text-[0.78rem] text-muted-foreground">{t.owner}</span>;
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
      <div className="mb-2 flex items-center justify-end">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm">
              <Columns3 /> Columns
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>Visible columns</DropdownMenuLabel>
            {COLUMNS.map((c) => (
              <DropdownMenuCheckboxItem key={c.id} checked={visible.includes(c.id)} onCheckedChange={(on) => setVisible(on ? COLUMNS.filter((x) => x.id === c.id || visible.includes(x.id)).map((x) => x.id) : visible.filter((x) => x !== c.id))}>
                {c.label}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="overflow-x-auto rounded-xl border bg-card shadow-[var(--shadow-soft)]">
        <div className="min-w-fit">
          <div className="sticky top-0 z-10 grid h-9 items-center border-b bg-muted/40" style={{ gridTemplateColumns: template }}>
            <div className="flex justify-center">
              <Checkbox checked={allSelected ? true : selected.size ? 'indeterminate' : false} onCheckedChange={(c) => setSelected(c ? new Set(tasks.map((t) => t.id)) : new Set())} aria-label="Select all" />
            </div>
            <button onClick={() => onSort({ key: 'title', direction: sort.key === 'title' && sort.direction === 'asc' ? 'desc' : 'asc' })} className="flex items-center gap-1 px-1 text-left text-[0.7rem] font-medium text-muted-foreground hover:text-foreground cursor-pointer">
              Task {sort.key === 'title' && (sort.direction === 'asc' ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
            </button>
            {cols.map(header)}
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
                    <button onClick={() => setCollapsed((s) => { const n = new Set(s); if (n.has(g.key)) n.delete(g.key); else n.add(g.key); return n; })} className="rounded p-0.5 hover:bg-accent cursor-pointer" aria-label={isCollapsed ? 'Expand group' : 'Collapse group'}>
                      {isCollapsed ? <ChevronRight className="size-4" /> : <ChevronDown className="size-4" />}
                    </button>
                    <span className="text-[0.82rem] font-semibold" style={{ color: g.color }}>
                      {g.label}
                    </span>
                    <span className="text-[0.7rem] text-muted-foreground">
                      {pluralize(g.tasks.length, 'task')} · {done} done · {formatHours(act)} / {formatHours(est)}
                    </span>
                  </div>
                )}
                <AnimatePresence initial={false}>
                  {!isCollapsed && (
                    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.18 }} className="overflow-hidden">
                      {g.tasks.map((t) => (
                        <div key={t.id} data-drag-preview className={cn('group grid h-10 items-stretch border-b bg-card text-sm transition-colors hover:bg-accent/30', selected.has(t.id) && 'bg-primary/5')} style={{ gridTemplateColumns: template }}>
                          <div className="relative flex items-center justify-center gap-0.5">
                            <span className="absolute inset-y-0 left-0 w-[3px]" style={{ background: g.color }} />
                            <span {...draggableProps({ kind: 'task', id: t.id, label: t.title })} className="cursor-grab rounded p-0.5 text-muted-foreground/40 hover:bg-accent hover:text-foreground active:cursor-grabbing" aria-label={`Drag ${t.title}`} title="Drag to another group, a project in the sidebar, or the dock">
                              <GripVertical className="size-3.5" />
                            </span>
                            <Checkbox checked={selected.has(t.id)} onCheckedChange={() => toggle(t.id)} aria-label={`Select ${t.title}`} />
                          </div>
                          <div className="flex min-w-0 items-center gap-1.5 border-r pr-2">
                            <TitleCell task={t} onOpen={() => openTask(t.id)} />
                            <TaskMarkers task={t} />
                            {t.dependencies.length > 0 && <span className="shrink-0 rounded bg-muted px-1 text-[0.65rem] text-muted-foreground" title="Dependencies">⛓ {t.dependencies.length}</span>}
                            <button onClick={() => openTask(t.id)} className="shrink-0 rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-accent hover:text-foreground group-hover:opacity-100 focus:opacity-100 cursor-pointer" aria-label="Open task">
                              <Maximize2 className="size-3.5" />
                            </button>
                          </div>
                          {cols.map((c) => (
                            <div key={c.id} className="min-w-0 border-r last:border-r-0">
                              {cell(c, t)}
                            </div>
                          ))}
                        </div>
                      ))}
                      <div className="grid h-9 items-center border-b" style={{ gridTemplateColumns: template }}>
                        <div className="flex justify-center">
                          <Plus className="size-3.5 text-muted-foreground" />
                        </div>
                        <input
                          value={adding[g.key] ?? ''}
                          onChange={(e) => setAdding((a) => ({ ...a, [g.key]: e.target.value }))}
                          onKeyDown={async (e) => {
                            const title = (adding[g.key] ?? '').trim();
                            if (e.key === 'Enter' && title) {
                              const f = quickTaskFields(parseQuickAdd(title, projects), {}, g.defaults);
                              if (!f.title) return;
                              await saveTask(newTask({ ...f, urgency: suggestUrgency(f.dueDate ?? null) }));
                              setAdding((a) => ({ ...a, [g.key]: '' }));
                            }
                          }}
                          placeholder="+ Add task (try: Call bank fri !high)"
                          className="bg-transparent px-1 text-[0.8rem] outline-none placeholder:text-muted-foreground/60"
                          aria-label={`Add task to ${g.label}`}
                        />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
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
                <DropdownMenuItem onSelect={() => void bulkUpdateTasks(ids, { priorityOverride: false })}>Smart (from score)</DropdownMenuItem>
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
            <Button variant="ghost" size="sm" onClick={() => void bulkUpdateTasks(ids, { inSprint: true }).then(() => toast('Added to sprint', { tone: 'success' }))}>
              <Zap /> Sprint
            </Button>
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
              onClick={async () => {
                const snapshot = await db.tasks.bulkGet(ids);
                await deleteTasks(ids);
                setSelected(new Set());
                toast(`Deleted ${pluralize(ids.length, 'task')}`, { action: { label: 'Undo', onClick: () => void db.tasks.bulkPut(snapshot.filter((x): x is Task => !!x)) } });
              }}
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
