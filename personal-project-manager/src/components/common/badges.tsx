import { AlertTriangle, ArrowDown, ArrowUp, Bell, ChevronsUp, Diamond, Equal, Repeat } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Tooltip } from '@/components/ui/tooltip';
import { PRIORITY_META, PROJECT_STATUS_META, TASK_STATUS_META } from '@/lib/constants';
import { priorityScore } from '@/lib/priority';
import { cn, daysUntil, relativeDue, shortDate } from '@/lib/utils';
import type { Priority, Project, ProjectStatus, Task, TaskStatus } from '@/types/models';
import { FREQUENCY_LABEL } from '@/lib/projectRecurrence';

const PRIORITY_ICON = { critical: ChevronsUp, high: ArrowUp, medium: Equal, low: ArrowDown };

export function PriorityBadge({ priority, task, compact }: { priority: Priority; task?: Task; compact?: boolean }) {
  const meta = PRIORITY_META[priority];
  const Icon = PRIORITY_ICON[priority];
  const badge = (
    <Badge tone={meta.tone} className="gap-0.5">
      <Icon className="size-3" />
      {!compact && meta.label}
    </Badge>
  );
  if (!task) return badge;
  return (
    <Tooltip
      content={
        <span>
          Score {priorityScore(task)} = I{task.importance} × Im{task.impact} × U{task.urgency}
          {task.priorityOverride ? ' · manual override' : ''}
        </span>
      }
    >
      {badge}
    </Tooltip>
  );
}

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  const meta = TASK_STATUS_META[status];
  return (
    <Badge tone={meta.tone} dot>
      {meta.label}
    </Badge>
  );
}

export function ProjectStatusBadge({ status }: { status: ProjectStatus }) {
  const meta = PROJECT_STATUS_META[status];
  return (
    <Badge tone={meta.tone} dot>
      {meta.label}
    </Badge>
  );
}

export function DueLabel({ task, className }: { task: Pick<Task, 'dueDate' | 'status'> & { completedAt?: string | null }; className?: string }) {
  if (task.status === 'done') {
    const when = task.completedAt ?? task.dueDate;
    return <span className={cn('inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400', className)}>✓ {when ? shortDate(when) : 'Done'}</span>;
  }
  if (!task.dueDate) return <span className={cn('text-muted-foreground/60', className)}>No date</span>;
  const d = daysUntil(task.dueDate) ?? 0;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 tabular-nums',
        d < 0 && 'text-red-600 dark:text-red-400 font-medium',
        d === 0 && 'text-amber-600 dark:text-amber-400 font-medium',
        className,
      )}
    >
      {d < 0 && <AlertTriangle className="size-3" />}
      {relativeDue(task.dueDate)}
    </span>
  );
}

export function TaskMarkers({ task }: { task: Task }) {
  return (
    <>
      {task.milestone && (
        <Tooltip content="Milestone">
          <Diamond className="size-3 shrink-0 fill-amber-500 text-amber-500" />
        </Tooltip>
      )}
      {task.reminderAt && task.status !== 'done' && (
        <Tooltip content={`Reminder ${task.reminderAt.slice(0, 10)} ${task.reminderAt.slice(11, 16)}`}>
          <Bell className="size-3 shrink-0 text-primary" />
        </Tooltip>
      )}
      {task.recurrence && (
        <Tooltip content={`Repeats ${task.recurrence.frequency}`}>
          <Repeat className="size-3 shrink-0 text-muted-foreground" />
        </Tooltip>
      )}
    </>
  );
}

export function ProjectDot({ color, className }: { color?: string; className?: string }) {
  return <span className={cn('inline-block size-2 shrink-0 rounded-[3px]', className)} style={{ background: color ?? '#8b8d98' }} />;
}

export function TagList({ tags, max = 3 }: { tags: string[]; max?: number }) {
  if (!tags.length) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {tags.slice(0, max).map((t) => (
        <span key={t} className="rounded bg-muted px-1.5 py-px text-[0.68rem] text-muted-foreground">
          #{t}
        </span>
      ))}
      {tags.length > max && <span className="text-[0.68rem] text-muted-foreground">+{tags.length - max}</span>}
    </span>
  );
}

/** Marks a project that repeats (or belongs to a repeating series). */
export function RepeatBadge({ project }: { project: Pick<Project, 'recurrence' | 'seriesId'> }) {
  if (!project.recurrence && !project.seriesId) return null;
  const label = project.recurrence ? FREQUENCY_LABEL[project.recurrence.frequency].adjective : 'Series';
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-primary/8 px-1.5 py-0.5 text-[0.68rem] font-medium text-primary" title={project.recurrence ? `Repeats ${label.toLowerCase()}` : 'Earlier period of a repeating project'}>
      <Repeat className="size-3" /> {label}
    </span>
  );
}
