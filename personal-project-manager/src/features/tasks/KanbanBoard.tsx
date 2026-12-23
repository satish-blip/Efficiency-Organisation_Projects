import { RenameInput } from '@/components/common/RenameInput';
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { CheckSquare, Clock, Link2, Paperclip, Pencil, Plus } from 'lucide-react';
import { DueLabel, PriorityBadge, ProjectDot, TagList, TaskMarkers } from '@/components/common/badges';
import { Progress } from '@/components/ui/progress';
import { useWorkspace } from '@/hooks/useData';
import { db } from '@/db/database';
import { updateTask } from '@/db/repository';
import { openQuickAdd, openTask } from '@/store/ui';
import { setActiveSelection } from '@/store/clipboard';
import { TASK_STATUS_META } from '@/lib/constants';
import { checklistStats } from '@/lib/markdown';
import { TASK_STATUSES, type Task, type TaskStatus } from '@/types/models';
import { cn, formatHours } from '@/lib/utils';

type Columns = Record<TaskStatus, string[]>;

function buildColumns(tasks: Task[]): Columns {
  const cols = { todo: [], in_progress: [], review: [], done: [] } as Columns;
  [...tasks].sort((a, b) => a.order - b.order).forEach((t) => cols[t.status].push(t.id));
  return cols;
}

/** On a project's own board every card is in that project, so the cards leave its name out. */
const HideProject = createContext(false);

function TaskCard({ task, overlay }: { task: Task; overlay?: boolean }) {
  const { homeOf } = useWorkspace();
  const hideProject = useContext(HideProject);
  const home = hideProject ? undefined : homeOf(task);
  const checks = checklistStats(task.notes);
  const [editing, setEditing] = useState(false);
  return (
    <div
      onMouseEnter={() => !overlay && setActiveSelection({ kind: 'tasks', ids: [task.id], label: task.title })}
      style={task.color ? { borderLeftWidth: 3, borderLeftColor: task.color } : undefined}
      className={cn(
        // min-w-0 + overflow-wrap:anywhere: a long URL or unbroken word wraps inside the card instead of
        // stretching the column across the board.
        'group min-w-0 rounded-lg border bg-card p-3 text-left shadow-[var(--shadow-soft)] transition-shadow [overflow-wrap:anywhere]',
        overlay ? 'rotate-[1.5deg] shadow-[var(--shadow-float)] ring-1 ring-primary/30' : 'hover:shadow-[var(--shadow-float)] hover:border-primary/25',
      )}
    >
      <div className="mb-1.5 flex items-center gap-1.5">
        <PriorityBadge priority={task.priority} task={overlay ? undefined : task} />
        <TaskMarkers task={task} />
        <span className="ml-auto flex items-center gap-1">
          <DueLabel task={task} className="text-[0.7rem]" />
          {!overlay && !editing && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setEditing(true); }}
              className="rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:bg-accent hover:text-foreground group-hover:opacity-100 cursor-pointer"
              aria-label={`Rename ${task.title}`}
              title="Rename task"
            >
              <Pencil className="size-3" />
            </button>
          )}
        </span>
      </div>
      {editing ? (
        <RenameInput
          value={task.title}
          label="Rename task"
          className="w-full px-1 text-[0.82rem] font-medium"
          onDone={(title) => {
            setEditing(false);
            if (title) void updateTask(task.id, { title });
          }}
        />
      ) : (
        <p className={cn('break-words text-[0.82rem] font-medium leading-snug [overflow-wrap:anywhere]', task.status === 'done' && 'text-muted-foreground line-through decoration-muted-foreground/40')}>{task.title}</p>
      )}
      {home && (
        <p className="mt-1 flex items-center gap-1.5 text-[0.7rem] text-muted-foreground">
          <ProjectDot color={home.color} /> <span className="truncate">{home.label}</span>
        </p>
      )}
      {task.tags.length > 0 && (
        <div className="mt-2">
          <TagList tags={task.tags} max={3} />
        </div>
      )}
      {task.progress > 0 && task.status !== 'done' && <Progress value={task.progress} size="sm" className="mt-2.5" label={`${task.title} progress`} />}
      <div className="mt-2.5 flex items-center gap-3 text-[0.68rem] text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <Clock className="size-3" /> {formatHours(task.actualHours)}/{formatHours(task.estimatedHours)}
        </span>
        {checks.total > 0 && (
          <span className="inline-flex items-center gap-1">
            <CheckSquare className="size-3" /> {checks.done}/{checks.total}
          </span>
        )}
        {task.dependencies.length > 0 && (
          <span className="inline-flex items-center gap-1">
            <Link2 className="size-3" /> {task.dependencies.length}
          </span>
        )}
        {task.attachments.length > 0 && (
          <span className="inline-flex items-center gap-1">
            <Paperclip className="size-3" /> {task.attachments.length}
          </span>
        )}
      </div>
    </div>
  );
}

function SortableCard({ task }: { task: Task }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id, data: { status: task.status } });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn('touch-manipulation select-none outline-none focus-visible:ring-2 focus-visible:ring-ring/50 rounded-lg', isDragging && 'opacity-30')}
      {...attributes}
      {...listeners}
      onClick={() => openTask(task.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') openTask(task.id);
        listeners?.onKeyDown?.(e);
      }}
    >
      <TaskCard task={task} />
    </div>
  );
}

function Column({ status, ids, byId }: { status: TaskStatus; ids: string[]; byId: Map<string, Task> }) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const meta = TASK_STATUS_META[status];
  // Stable arrays matter here: SortableContext re-measures whenever its items array changes.
  const all = useMemo(() => ids.map((id) => byId.get(id)).filter((t): t is Task => !!t), [ids, byId]);
  const hours = all.reduce((a, t) => a + t.estimatedHours, 0);
  // A long Done column buries the board: show the most recently finished unless asked.
  const [expanded, setExpanded] = useState(false);
  const DONE_LIMIT = 12;
  // Thousands of cards would take many seconds to draw, so a column shows them a hundred at a time.
  const PAGE = 100;
  const [limit, setLimit] = useState(PAGE);
  // Keep the column's own order (so drag positions match) and only hide the older ones. A card being
  // dragged in has no completion time yet: it counts as the newest, so it never vanishes mid-drag.
  const tasks = useMemo(() => {
    if (status !== 'done' || expanded) {
      if (all.length <= limit) return all;
      // A card being dragged in always shows, wherever it lands.
      return all.filter((t, i) => i < limit || t.status !== status);
    }
    if (all.length <= DONE_LIMIT) return all;
    const recent = new Set(
      [...all]
        .sort((a, b) => (b.status !== 'done' ? '~' : b.completedAt ?? '').localeCompare(a.status !== 'done' ? '~' : a.completedAt ?? ''))
        .slice(0, DONE_LIMIT)
        .map((t) => t.id),
    );
    return all.filter((t) => recent.has(t.id));
  }, [all, status, expanded, limit]);
  const shownIds = useMemo(() => (tasks === all ? ids : tasks.map((t) => t.id)), [tasks, all, ids]);
  return (
    <div className="flex w-[290px] shrink-0 flex-col rounded-xl bg-muted/50 border border-border/60 sm:w-auto sm:min-w-0 sm:flex-1">
      <div className="flex items-center gap-2 px-3 pt-3 pb-2">
        <span className="size-2 rounded-full" style={{ background: meta.color }} />
        <span className="text-[0.8rem] font-semibold">{meta.label}</span>
        <span className="rounded-md bg-card px-1.5 text-[0.68rem] font-medium text-muted-foreground tabular-nums ring-1 ring-border">{all.length}</span>
        <span className="ml-auto text-[0.68rem] text-muted-foreground">{formatHours(hours)}</span>
        <button onClick={() => openQuickAdd({ status })} className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer" aria-label={`Add task to ${meta.label}`}>
          <Plus className="size-3.5" />
        </button>
      </div>
      <SortableContext id={status} items={shownIds} strategy={verticalListSortingStrategy}>
        <div ref={setNodeRef} className={cn('flex min-h-[120px] flex-1 flex-col gap-2 rounded-b-xl p-2 transition-colors', isOver && 'bg-primary/5')}>
          {tasks.map((t) => (
            // No layout animation here: when a filter changes, cards would fly in from stale
            // positions and leave a floating card behind. dnd-kit already animates reordering.
            <div key={t.id} className="min-w-0">
              <SortableCard task={t} />
            </div>
          ))}
          {tasks.length < all.length && (
            <button onClick={() => (status === 'done' && !expanded ? setExpanded(true) : setLimit((n) => n + PAGE))} className="rounded-md py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer">
              {status === 'done' && !expanded ? `Show ${all.length <= PAGE ? 'all ' : ''}${Math.min(all.length, PAGE)}${all.length <= PAGE ? '' : ` of ${all.length}`} done` : `Show ${Math.min(PAGE, all.length - tasks.length)} more (${all.length - tasks.length} hidden)`}
            </button>
          )}
          {tasks.length === 0 && <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed py-8 text-xs text-muted-foreground">Drop tasks here</div>}
        </div>
      </SortableContext>
    </div>
  );
}

/** Kanban board: drag between columns to change status, within a column to reorder. */
export function KanbanBoard({ tasks, hideProject = false }: { tasks: Task[]; hideProject?: boolean }) {
  const byId = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  const [columns, setColumns] = useState<Columns>(() => buildColumns(tasks));
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    if (!activeId) setColumns(buildColumns(tasks));
  }, [tasks, activeId]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const findColumn = (id: string): TaskStatus | null => {
    if ((TASK_STATUSES as readonly string[]).includes(id)) return id as TaskStatus;
    return (Object.keys(columns) as TaskStatus[]).find((k) => columns[k].includes(id)) ?? null;
  };

  const onDragStart = (e: DragStartEvent) => setActiveId(String(e.active.id));

  // Moving a card to another column changes the layout, which can flip the collision back and
  // forth between the two columns. Allow one column change per frame so the board settles.
  const recentlyMoved = useRef(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => (recentlyMoved.current = false));
    return () => cancelAnimationFrame(frame);
  }, [columns]);

  const onDragOver = ({ active, over }: DragOverEvent) => {
    if (!over || recentlyMoved.current) return;
    const from = findColumn(String(active.id));
    const to = findColumn(String(over.id));
    if (!from || !to || from === to) return;
    recentlyMoved.current = true;
    setColumns((cols) => {
      if (cols[to].includes(String(active.id))) return cols;
      const fromItems = cols[from].filter((id) => id !== active.id);
      const overIndex = cols[to].indexOf(String(over.id));
      const toItems = [...cols[to]];
      toItems.splice(overIndex >= 0 ? overIndex : toItems.length, 0, String(active.id));
      return { ...cols, [from]: fromItems, [to]: toItems };
    });
  };

  const onDragEnd = async ({ active, over }: DragEndEvent) => {
    const id = String(active.id);
    const to = over ? findColumn(String(over.id)) : null;
    if (!to) {
      setActiveId(null);
      return;
    }
    let items = columns[to];
    const oldIndex = items.indexOf(id);
    const newIndex = items.indexOf(String(over!.id));
    if (oldIndex >= 0 && newIndex >= 0 && oldIndex !== newIndex) items = arrayMove(items, oldIndex, newIndex);
    setColumns((c) => ({ ...c, [to]: items }));
    const task = byId.get(id);
    if (task && task.status !== to) await updateTask(id, { status: to, order: items.indexOf(id) });
    await db.tasks.bulkUpdate(
      items.map((key, i) => ({ key, changes: { order: i } })).filter((u) => u.key !== id || task?.status === to),
    );
    setActiveId(null);
  };

  const active = activeId ? byId.get(activeId) : undefined;

  return (
    <HideProject.Provider value={hideProject}>
    <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={(e) => void onDragEnd(e)} onDragCancel={() => setActiveId(null)}>
      <div className="flex gap-3 overflow-x-auto pb-2">
        {TASK_STATUSES.map((s) => (
          <Column key={s} status={s} ids={columns[s]} byId={byId} />
        ))}
      </div>
      <DragOverlay dropAnimation={{ duration: 180, easing: 'cubic-bezier(0.2, 0, 0, 1)' }}>{active ? <TaskCard task={active} overlay /> : null}</DragOverlay>
    </DndContext>
    </HideProject.Provider>
  );
}
