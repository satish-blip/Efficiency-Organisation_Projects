import { useMemo } from 'react';
import { ArrowLeft, CalendarDays, Clock, GanttChartSquare, KanbanSquare, NotebookPen, Pencil, Plus, Table2, Target, User, Wallet } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Ring } from '@/components/ui/progress';
import { Segmented } from '@/components/ui/tabs';
import { EmptyState } from '@/components/ui/empty';
import { PriorityBadge, ProjectStatusBadge, TagList } from '@/components/common/badges';
import { TaskTable } from '@/features/tasks/TaskTable';
import { KanbanBoard } from '@/features/tasks/KanbanBoard';
import { GanttChart } from '@/features/timeline/GanttChart';
import { useWorkspace } from '@/hooks/useData';
import { navigate } from '@/hooks/useRoute';
import { usePersistentState } from '@/hooks/usePersistentState';
import { openProject, openQuickAdd } from '@/store/ui';
import { newNote, saveNote } from '@/db/repository';
import { DEFAULT_SORT, sortTasks } from '@/lib/filters';
import { excerpt } from '@/lib/markdown';
import { isOverdue } from '@/lib/metrics';
import { cn, daysUntil, formatDate, formatHours, sum, timeAgo } from '@/lib/utils';
import type { TaskSort } from '@/types/models';

export function ProjectDetailPage({ id }: { id: string }) {
  const { projectById, tasks, progress, notes, goals, projects } = useWorkspace();
  const [tab, setTab] = usePersistentState<'board' | 'table' | 'timeline' | 'notes'>('project-tab', 'board');
  const [sort, setSort] = usePersistentState<TaskSort>('project-sort', DEFAULT_SORT);
  const project = projectById.get(id);
  const own = useMemo(() => tasks.filter((t) => t.projectId === id), [tasks, id]);
  const sorted = useMemo(() => sortTasks(own, sort, projects), [own, sort, projects]);

  if (!project) {
    return (
      <Card>
        <EmptyState icon={<NotebookPen />} title="Project not found" description="It may have been deleted." action={<Button onClick={() => navigate('projects')}>Back to projects</Button>} />
      </Card>
    );
  }

  const v = progress.get(id) ?? 0;
  const planned = sum(own.map((t) => t.estimatedHours));
  const actual = sum(own.map((t) => t.actualHours));
  const variance = actual - planned;
  const done = own.filter((t) => t.status === 'done').length;
  const overdue = own.filter((t) => isOverdue(t)).length;
  const remainingDays = daysUntil(project.endDate);
  const projectNotes = notes.filter((n) => n.projectId === id).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const linkedGoals = goals.filter((g) => g.projectIds.includes(id));

  return (
    <div className="space-y-5">
      <div>
        <button onClick={() => navigate('projects')} className="mb-3 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground cursor-pointer">
          <ArrowLeft className="size-3.5" /> Projects
        </button>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <span className="mt-1 h-9 w-1.5 shrink-0 rounded-full" style={{ background: project.color }} />
            <div className="min-w-0">
              <p className="text-[0.7rem] font-medium uppercase tracking-wider text-muted-foreground">{project.category}</p>
              <h1 className="text-2xl font-semibold tracking-tight">{project.name}</h1>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <ProjectStatusBadge status={project.status} />
                <PriorityBadge priority={project.priority} />
                <TagList tags={project.tags} max={5} />
              </div>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => openProject(id)}>
              <Pencil /> Edit
            </Button>
            <Button onClick={() => openQuickAdd({ projectId: id })}>
              <Plus /> Add task
            </Button>
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px] lg:items-start">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Card className="flex items-center gap-3 p-4">
            <Ring value={v} size={52} stroke={5} color={project.color} />
            <div>
              <p className="text-[0.7rem] text-muted-foreground">Progress</p>
              <p className="text-sm font-semibold">
                {done}/{own.length} tasks
              </p>
            </div>
          </Card>
          <Card className="p-4">
            <p className="text-[0.7rem] text-muted-foreground">Planned vs actual</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">
              {formatHours(actual)} <span className="text-sm font-normal text-muted-foreground">/ {formatHours(planned)}</span>
            </p>
            <p className={cn('text-[0.7rem] font-medium', variance > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400')}>
              Variance {variance > 0 ? '+' : '−'}
              {formatHours(Math.abs(variance))}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-[0.7rem] text-muted-foreground">Overdue</p>
            <p className={cn('mt-1 text-lg font-semibold tabular-nums', overdue > 0 && 'text-red-600 dark:text-red-400')}>{overdue}</p>
            <p className="text-[0.7rem] text-muted-foreground">{own.filter((t) => t.status !== 'done').length} open tasks</p>
          </Card>
          <Card className="p-4">
            <p className="text-[0.7rem] text-muted-foreground">Time left</p>
            <p className={cn('mt-1 text-lg font-semibold tabular-nums', remainingDays !== null && remainingDays < 0 && project.status !== 'completed' && 'text-red-600 dark:text-red-400')}>
              {remainingDays === null ? '—' : remainingDays < 0 ? `${Math.abs(remainingDays)}d late` : `${remainingDays}d`}
            </p>
            <p className="text-[0.7rem] text-muted-foreground">Ends {formatDate(project.endDate) || 'not set'}</p>
          </Card>
        </div>
        <Card className="p-4 space-y-2.5 text-[0.78rem]">
          <p className="leading-relaxed text-muted-foreground">{project.description || 'No description.'}</p>
          <div className="grid grid-cols-2 gap-2 pt-1">
            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
              <User className="size-3.5" /> {project.owner}
            </span>
            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
              <CalendarDays className="size-3.5" /> {formatDate(project.startDate, 'd MMM')} → {formatDate(project.endDate, 'd MMM yy')}
            </span>
            {project.budget !== null && (
              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                <Wallet className="size-3.5" /> Budget {project.budget.toLocaleString()}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
              <Clock className="size-3.5" /> Updated {timeAgo(project.updatedAt)}
            </span>
          </div>
          {linkedGoals.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {linkedGoals.map((g) => (
                <button key={g.id} onClick={() => navigate('goals', g.id)} className="inline-flex items-center gap-1 rounded-md bg-primary/8 px-2 py-0.5 text-[0.7rem] font-medium text-primary hover:bg-primary/15 cursor-pointer">
                  <Target className="size-3" /> {g.title}
                </button>
              ))}
            </div>
          )}
          {project.notes && <p className="rounded-md bg-muted/60 p-2.5 text-[0.75rem] leading-relaxed">{project.notes}</p>}
        </Card>
      </div>

      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'board', label: 'Board', icon: <KanbanSquare /> },
          { value: 'table', label: 'Table', icon: <Table2 /> },
          { value: 'timeline', label: 'Timeline', icon: <GanttChartSquare /> },
          { value: 'notes', label: `Notes (${projectNotes.length})`, icon: <NotebookPen /> },
        ]}
      />

      {tab === 'board' && <KanbanBoard tasks={own} />}
      {tab === 'table' && <TaskTable tasks={sorted} sort={sort} onSort={setSort} groupBy="status" />}
      {tab === 'timeline' && <GanttChart tasks={own} />}
      {tab === 'notes' && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <button
            onClick={() => {
              const n = newNote({ type: 'project', projectId: id, title: `${project.name} note` });
              void saveNote(n).then(() => navigate('notes', n.id));
            }}
            className="flex min-h-[120px] flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed text-sm text-muted-foreground hover:border-primary/40 hover:text-foreground cursor-pointer"
          >
            <Plus className="size-4" /> New project note
          </button>
          {projectNotes.map((n) => (
            <Card key={n.id} className="cursor-pointer transition-shadow hover:shadow-[var(--shadow-float)]" onClick={() => navigate('notes', n.id)}>
              <CardHeader>
                <CardTitle className="truncate">{n.title}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="line-clamp-3 text-xs text-muted-foreground">{excerpt(n.content, 200)}</p>
                <p className="mt-2 text-[0.68rem] text-muted-foreground">Edited {timeAgo(n.updatedAt)}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
