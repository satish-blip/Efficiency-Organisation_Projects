/** Inline-editable table cells (Monday.com style). Each cell saves on change/blur. */
import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Progress } from '@/components/ui/progress';
import { PriorityBadge, ProjectDot, TaskStatusBadge } from '@/components/common/badges';
import { updateTask } from '@/db/repository';
import { useWorkspace } from '@/hooks/useData';
import { PRIORITY_META, TASK_STATUS_META } from '@/lib/constants';
import { PRIORITIES, TASK_STATUSES, type Project, type Task } from '@/types/models';
import { MAX_ESTIMATE_HOURS, cn, daysUntil, shortDate } from '@/lib/utils';
import { DurationPicker } from '@/components/common/DurationPicker';
import { ProgressControl } from '@/components/common/ProgressControl';
import { formatProgressFraction } from '@/lib/progressInput';
import { finishedDate, useDraft } from '@/components/common/DraftFields';

export function StatusCell({ task }: { task: Task }) {
  const meta = TASK_STATUS_META[task.status];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="flex h-full w-full items-center px-2 hover:bg-accent/60 cursor-pointer" aria-label={`Status: ${meta.label}`}>
          <TaskStatusBadge status={task.status} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center" className="w-44">
        {TASK_STATUSES.map((s) => (
          <DropdownMenuItem key={s} onSelect={() => void updateTask(task.id, { status: s })}>
            <span className="size-2.5 rounded-sm" style={{ background: TASK_STATUS_META[s].color }} />
            <span className="flex-1">{TASK_STATUS_META[s].label}</span>
            {s === task.status && <Check />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function PriorityCell({ task }: { task: Task }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="flex h-full w-full items-center px-2 hover:bg-accent/60 cursor-pointer">
          <PriorityBadge priority={task.priority} task={task} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-44">
        <DropdownMenuLabel>Priority</DropdownMenuLabel>
        {PRIORITIES.map((p) => (
          <DropdownMenuItem key={p} onSelect={() => void updateTask(task.id, { priority: p, priorityOverride: true })}>
            <span className="size-2.5 rounded-sm" style={{ background: PRIORITY_META[p].color }} />
            <span className="flex-1">{PRIORITY_META[p].label}</span>
            {task.priority === p && <Check />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function ProjectCell({ task, projects, projectById }: { task: Task; projects: Project[]; projectById: Map<string, Project> }) {
  const p = task.projectId ? projectById.get(task.projectId) : undefined;
  const { goals } = useWorkspace();
  const goal = !p && task.goalId ? goals.find((g) => g.id === task.goalId) : undefined;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="flex h-full w-full items-center gap-1.5 px-2 text-left text-[0.78rem] hover:bg-accent/60 cursor-pointer min-w-0">
          {p ? (
            <>
              <ProjectDot color={p.color} />
              <span className="truncate">{p.name}</span>
            </>
          ) : goal ? (
            <>
              <ProjectDot color={goal.color} />
              <span className="truncate">Goal · {goal.title}</span>
            </>
          ) : (
            <span className="text-muted-foreground">Unattached</span>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-64">
        <DropdownMenuItem onSelect={() => void updateTask(task.id, { projectId: null, goalId: null })}>Unattached</DropdownMenuItem>
        <DropdownMenuSeparator />
        {projects.map((x) => (
          <DropdownMenuItem key={x.id} onSelect={() => void updateTask(task.id, { projectId: x.id, goalId: null })}>
            <ProjectDot color={x.color} />
            <span className="flex-1 truncate">{x.name}</span>
            {x.id === task.projectId && <Check />}
          </DropdownMenuItem>
        ))}
        {goals.length > 0 && <DropdownMenuSeparator />}
        {goals.map((g) => (
          <DropdownMenuItem key={g.id} onSelect={() => void updateTask(task.id, { projectId: null, goalId: g.id })}>
            <ProjectDot color={g.color} />
            <span className="flex-1 truncate">Goal · {g.title}</span>
            {!task.projectId && g.id === task.goalId && <Check />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function DateCell({ task }: { task: Task }) {
  const due = useDraft(task.dueDate ?? '', (v) => (!v || finishedDate(v)) && void updateTask(task.id, { dueDate: v || null }), finishedDate);
  const d = daysUntil(task.dueDate);
  const late = task.status !== 'done' && d !== null && d < 0;
  // Shows "16 Dec" like the rest of SS; the native picker opens on click (its own text is hidden because it follows the browser locale).
  return (
    <label className={cn('relative flex h-full w-full items-center px-2 text-[0.78rem] tabular-nums hover:bg-accent/60 focus-within:bg-accent/60 cursor-pointer', late && 'text-red-600 dark:text-red-400 font-medium', !task.dueDate && 'text-muted-foreground')}>
      <span className="pointer-events-none">{task.dueDate ? shortDate(task.dueDate) : 'No date'}</span>
      <input
        type="date"
        value={due.value}
        onChange={(e) => due.change(e.target.value)}
        onBlur={due.leave}
        onClick={(e) => {
          try {
            e.currentTarget.showPicker?.();
          } catch {
            /* older browsers: the input still takes typing */
          }
        }}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        aria-label="Due date"
      />
    </label>
  );
}

/** Estimate or time spent: a time wheel instead of typing hours. Stored in hours. */
export function DurationCell({ hours, onCommit, label }: { hours: number; onCommit: (hours: number) => void; label: string }) {
  return <DurationPicker compact label={label} minutes={Math.round(hours * 60)} max={MAX_ESTIMATE_HOURS * 60} onChange={(m) => onCommit(Math.round((m / 60) * 100) / 100)} />;
}

export function ProgressCell({ task }: { task: Task }) {
  const frac = formatProgressFraction(task.progressCurrent, task.progressTarget);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          className="flex h-full w-full items-center gap-2 px-2 hover:bg-accent/60 cursor-pointer"
          title={frac ? `${task.progress}% (${frac})` : `${task.progress}%`}
        >
          <Progress value={task.progress} size="sm" className="flex-1" label={`${task.title} progress`} />
          <span className="w-9 shrink-0 whitespace-nowrap text-right text-[0.72rem] tabular-nums text-muted-foreground">{task.progress}%</span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-64">
        <p className="mb-2 text-xs font-medium">
          Progress · {task.progress}%{frac ? ` (${frac})` : ''}
        </p>
        <ProgressControl
          compact
          showPresets
          progress={task.progress}
          current={task.progressCurrent}
          target={task.progressTarget}
          onChange={(patch) => void updateTask(task.id, patch)}
          ariaLabel={`${task.title} progress`}
        />
      </PopoverContent>
    </Popover>
  );
}

export function TitleCell({ task, onOpen }: { task: Task; onOpen: () => void }) {
  const [draft, setDraft] = useState(task.title);
  useEffect(() => setDraft(task.title), [task.title]);
  return (
    <input
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => (draft.trim() && draft !== task.title ? void updateTask(task.id, { title: draft.trim() }) : setDraft(task.title))}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') {
          setDraft(task.title);
          (e.target as HTMLInputElement).blur();
        }
      }}
      onDoubleClick={onOpen}
      className={cn('w-full min-w-0 bg-transparent text-[0.8rem] font-medium outline-none rounded px-1 -mx-1 focus:bg-accent/60', task.status === 'done' && 'text-muted-foreground line-through decoration-muted-foreground/40')}
      aria-label="Task title"
    />
  );
}
