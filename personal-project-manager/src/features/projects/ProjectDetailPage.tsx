import { AskList, useAsks } from '@/features/notes/Asks';
import { openHandover } from '@/components/forms/HandoverDialog';
import { openMerge } from '@/components/forms/MergeDialog';
import { openCopyProject } from '@/components/forms/CopyProjectDialog';
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CalendarDays, CalendarPlus, Copy, FileOutput, ListTodo, Repeat, Clock, GanttChartSquare, KanbanSquare, Merge, NotebookPen, Pencil, Plus, Table2, Target, Trash2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Ring } from '@/components/ui/progress';
import { Segmented } from '@/components/ui/tabs';
import { EmptyState } from '@/components/ui/empty';
import { PriorityBadge, ProjectStatusBadge, RepeatBadge, TagList } from '@/components/common/badges';
import { TaskTable } from '@/features/tasks/TaskTable';
import { QuickCaptureBar } from '@/components/common/QuickCaptureBar';
import { KanbanBoard } from '@/features/tasks/KanbanBoard';
import { GanttChart } from '@/features/timeline/GanttChart';
import { useWorkspace } from '@/hooks/useData';
import { navigate } from '@/hooks/useRoute';
import { usePersistentState } from '@/hooks/usePersistentState';
import { openProject, openQuickAdd } from '@/store/ui';
import { newNote, saveNote, updateProject } from '@/db/repository';
import { askDeleteNote, askDeleteProject } from '@/lib/deleteActions';
import { DeleteButton } from '@/components/common/DeleteButton';
import { setActiveSelection } from '@/store/clipboard';
import { FREQUENCY_LABEL, createNextPeriod, nextCreationDate, nextPeriodStart, seriesName } from '@/lib/projectRecurrence';
import { toast } from '@/store/toast';
import { DEFAULT_SORT, sortTasks } from '@/lib/filters';
import { excerpt } from '@/lib/markdown';
import { isOverdue } from '@/lib/metrics';
import { cn, daysUntil, formatDate, formatHours, sum, timeAgo, toISODate } from '@/lib/utils';
import { ProjectRaci } from '@/features/team/ProjectRaci';
import { useSettings } from '@/store/settings';
import { Users } from 'lucide-react';
import type { TaskSort } from '@/types/models';


export function ProjectDetailPage({ id }: { id: string }) {
  const { projectById, tasks, progress, notes, goals, projects } = useWorkspace();
  const [tab, setTab] = usePersistentState<'board' | 'table' | 'timeline' | 'notes' | 'raci'>('project-tab', 'board');
  const teamMode = useSettings((s) => s.teamMode);
  const [sort, setSort] = usePersistentState<TaskSort>('project-sort', DEFAULT_SORT);
  const project = projectById.get(id);
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState(project?.name ?? '');
  useEffect(() => {
    setNameDraft(project?.name ?? '');
    if (project) setActiveSelection({ kind: 'project', id: project.id, label: project.name });
  }, [project?.id, project?.name]);
  const commitRename = () => {
    setRenaming(false);
    const trimmed = nameDraft.trim();
    if (project && trimmed && trimmed !== project.name) void updateProject(project.id, { name: trimmed });
    else setNameDraft(project?.name ?? '');
  };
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
  const ownIds = new Set(own.map((t) => t.id));
  // Notes on the project itself and on any of its tasks, newest first.
  const projectNotes = notes.filter((n) => n.projectId === id || (n.taskId && ownIds.has(n.taskId))).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const taskTitle = new Map(own.map((t) => [t.id, t.title]));
  const linkedGoals = goals.filter((g) => g.projectIds.includes(id));
  const series = project.seriesId ? projects.filter((p) => p.seriesId === project.seriesId).sort((a, b) => (a.startDate ?? '').localeCompare(b.startDate ?? '')) : [];
  const r = project.recurrence;
  const nextOn = r ? nextCreationDate(r) : null;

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
              {renaming ? (
                <input
                  autoFocus
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  onBlur={commitRename}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitRename();
                    if (e.key === 'Escape') {
                      setNameDraft(project.name);
                      setRenaming(false);
                    }
                  }}
                  className="w-full max-w-lg rounded bg-background px-1.5 text-2xl font-semibold tracking-tight outline-none ring-1 ring-primary"
                  aria-label="Rename project"
                />
              ) : (
                <h1
                  onDoubleClick={() => setRenaming(true)}
                  title="Double-click to rename project"
                  className="group/h1 inline-flex items-center gap-2 text-2xl font-semibold tracking-tight cursor-text"
                >
                  {project.name}
                  <button
                    type="button"
                    onClick={() => setRenaming(true)}
                    className="rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-accent hover:text-foreground group-hover/h1:opacity-100 focus:opacity-100 cursor-pointer"
                    aria-label="Rename project"
                    title="Rename project"
                  >
                    <Pencil className="size-3.5" />
                  </button>
                </h1>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <ProjectStatusBadge status={project.status} />
                <PriorityBadge priority={project.priority} />
                <RepeatBadge project={project} />
                <TagList tags={project.tags} max={5} />
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => openProject(id)}>
              <Pencil /> Edit
            </Button>
            <Button variant="outline" onClick={() => openCopyProject(id)} title="Copy this project and its tasks">
              <Copy /> Copy
            </Button>
            {projects.length > 1 && (
              <Button variant="outline" onClick={() => openMerge('project', id)} title="Merge this project into another">
                <Merge /> Merge
              </Button>
            )}
            <Button variant="outline" onClick={() => openHandover({ kind: 'project', ids: [id] })} title="Hand over: Excel or text file with everything in this project">
              <FileOutput /> Hand over
            </Button>
            <Button variant="outline" className="hover:bg-destructive/10 hover:text-destructive" onClick={() => void askDeleteProject(id, { after: () => navigate('projects'), onUndo: () => navigate('projects', id) })}>
              <Trash2 /> Delete
            </Button>
            <Button onClick={() => openQuickAdd({ projectId: id })}>
              <Plus /> Add task
            </Button>
          </div>
        </div>
      </div>

      {/* Summary cards across the top, details underneath: no tall side card leaving a gap beside them. */}
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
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
            <p className={cn('text-[0.7rem] font-medium', variance > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400')}>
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
          <div className="flex flex-wrap gap-x-5 gap-y-2 pt-1">
            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
              <CalendarDays className="size-3.5" /> {formatDate(project.startDate, 'd MMM')} → {formatDate(project.endDate, 'd MMM yy')}
            </span>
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
          {(r || series.length > 1) && (
            <div className="space-y-2 rounded-md border p-2.5">
              {r ? (
                <>
                  <p className="flex items-start gap-1.5 leading-relaxed">
                    <Repeat className="mt-0.5 size-3.5 shrink-0 text-primary" />
                    <span>
                      Repeats every {FREQUENCY_LABEL[r.frequency].noun}.{' '}
                      {nextOn ? (
                        <>
                          <span className="font-medium">{seriesName(r.baseName, nextPeriodStart(r), r.frequency)}</span> will be created on {formatDate(toISODate(nextOn))}.
                        </>
                      ) : (
                        'The series has reached its stop date.'
                      )}
                    </span>
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {nextOn && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          const next = await createNextPeriod(id);
                          if (next) {
                            toast('Next period created', { description: next.name, tone: 'success' });
                            navigate('projects', next.id);
                          }
                        }}
                      >
                        <CalendarPlus /> Create next now
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        await updateProject(id, { recurrence: null });
                        toast('Stopped repeating', { description: 'Existing periods are kept.' });
                      }}
                    >
                      Stop repeating
                    </Button>
                  </div>
                </>
              ) : (
                <p className="flex items-center gap-1.5 text-muted-foreground">
                  <Repeat className="size-3.5" /> Earlier period of a repeating project.
                </p>
              )}
              {series.length > 1 && (
                <div className="flex flex-wrap gap-1">
                  {series.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => navigate('projects', p.id)}
                      className={cn('rounded-md px-1.5 py-0.5 text-[0.68rem] cursor-pointer', p.id === id ? 'bg-primary/15 font-medium text-primary' : 'bg-muted hover:bg-accent')}
                    >
                      {formatDate(p.startDate, 'MMM yy')}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {projectNotes.length > 0 && (
            <div className="space-y-1 pt-1">
              <div className="flex items-center justify-between">
                <p className="font-medium">Notes</p>
                <button onClick={() => setTab('notes')} className="text-[0.7rem] text-primary hover:underline cursor-pointer">
                  All {projectNotes.length}
                </button>
              </div>
              {projectNotes.slice(0, 3).map((n) => (
                <button key={n.id} onClick={() => navigate('notes', n.id)} className="flex w-full items-center gap-2 rounded px-1 py-0.5 text-left hover:bg-accent cursor-pointer">
                  <NotebookPen className="size-3 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">{n.title || 'Untitled'}</span>
                  <span className="shrink-0 text-[0.68rem] text-muted-foreground">{formatDate(n.createdAt, 'd MMM')}</span>
                </button>
              ))}
            </div>
          )}
          {project.notes && <p className="rounded-md bg-muted/60 p-2.5 text-[0.75rem] leading-relaxed">{project.notes}</p>}
        </Card>
      </div>

      <QuickCaptureBar defaults={{ projectId: id }} placeholder={`Add a task to ${project.name} and press Enter`} />

      <Segmented
        value={tab === 'raci' && !(teamMode && project.team) ? 'board' : tab}
        onChange={setTab}
        options={[
          { value: 'board', label: 'Board', icon: <KanbanSquare /> },
          { value: 'table', label: 'Table', icon: <Table2 /> },
          { value: 'timeline', label: 'Timeline', icon: <GanttChartSquare /> },
          { value: 'notes', label: `Notes (${projectNotes.length})`, icon: <NotebookPen /> },
          ...(teamMode && project.team ? [{ value: 'raci' as const, label: 'Accountability', icon: <Users /> }] : []),
        ]}
      />

      {tab === 'raci' && teamMode && project.team && <ProjectRaci project={project} />}
      {(tab === 'board' || (tab === 'raci' && !(teamMode && project.team))) && <KanbanBoard tasks={own} hideProject />}
      {tab === 'table' && <TaskTable tasks={sorted} sort={sort} onSort={setSort} groupBy="status" />}
      {tab === 'timeline' && <GanttChart tasks={own} groupByProject projects={[project]} />}
      {tab === 'notes' && <ProjectAsks noteIds={new Set(projectNotes.map((n) => n.id))} />}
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
                <div className="min-w-0">
                  <p className="text-[0.68rem] font-medium text-muted-foreground">{formatDate(n.createdAt, 'EEE d MMM yyyy')}</p>
                  <CardTitle className="truncate">{n.title || 'Untitled'}</CardTitle>
                </div>
                <DeleteButton label={`Delete the note ${n.title || 'Untitled'}`} className="-mr-1.5 -mt-1.5 shrink-0" onClick={() => void askDeleteNote(n.id)} />
              </CardHeader>
              <CardContent>
                {n.taskId && taskTitle.has(n.taskId) && (
                  <p className="mb-1 inline-flex max-w-full items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[0.68rem] text-muted-foreground">
                    <ListTodo className="size-3 shrink-0" /> <span className="truncate">{taskTitle.get(n.taskId)}</span>
                  </p>
                )}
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

/** Team mode: questions in this project's notes that are still waiting on someone. */
function ProjectAsks({ noteIds }: { noteIds: Set<string> }) {
  const { asks } = useAsks();
  const open = asks.filter((a) => !a.done && noteIds.has(a.noteId));
  if (!open.length) return null;
  return (
    <Card className="p-4" data-project-asks>
      <h2 className="mb-2 text-sm font-semibold">Waiting on input ({open.length})</h2>
      <AskList asks={open} showPerson />
    </Card>
  );
}
