import { draggableProps } from '@/lib/drag';
import { useMemo } from 'react';
import { format } from 'date-fns';
import { AlarmClock, ArrowRight, CalendarClock, Check, FolderKanban, LineChart, ListTodo, Newspaper, Sparkles, Sun, Target, X } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { StatCard } from '@/components/common/StatCard';
import { DueLabel, PriorityBadge, ProjectDot } from '@/components/common/badges';
import { QuickCaptureBar } from '@/components/common/QuickCaptureBar';
import { useWorkspace } from '@/hooks/useData';
import { updateTask } from '@/db/repository';
import { toast } from '@/store/toast';
import { navigate } from '@/hooks/useRoute';
import { updateSettings, useSettings } from '@/store/settings';
import { openStartFresh, openTask } from '@/store/ui';
import { dashboardStats, goalProgress, isOverdue } from '@/lib/metrics';
import { sortTasks } from '@/lib/filters';
import { cn, daysUntil } from '@/lib/utils';
import { AdvancedOptions, useMinimalisticMode } from '@/lib/minimalMode';
import { startPomodoro } from '@/store/timer';
import type { Task } from '@/types/models';

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

/**
 * Home: where things stand, kept calm. What to do next, goals, what is due soon and four counts.
 * Charts and trends live on Review; planning the day happens on Today.
 */
export function DashboardPage() {
  const { projects, tasks, timeEntries, goals, progress, projectById } = useWorkspace();
  const owner = useSettings((s) => s.ownerName);
  const weekStartsOn = useSettings((s) => s.weekStartsOn);
  const focusTarget = useSettings((s) => s.weeklyFocusTargetHours);
  const sampleFlag = useSettings((s) => s.sampleData);
  const showSample = sampleFlag && projects.some((p) => p.name === 'Actuarial Pricing Software');
  const [minimal] = useMinimalisticMode();

  const stats = useMemo(() => dashboardStats(projects, tasks, timeEntries, weekStartsOn, focusTarget), [projects, tasks, timeEntries, weekStartsOn, focusTarget]);
  // Up next: overdue first, then by priority (and the sooner due date within a priority).
  const upNext = useMemo(() => {
    const open = sortTasks(tasks.filter((t) => t.status !== 'done'), { key: 'priority', direction: 'desc' }, projects);
    return [...open].sort((a, b) => Number(isOverdue(b)) - Number(isOverdue(a))).slice(0, minimal ? 3 : 6);
  }, [tasks, projects, minimal]);
  const deadlines = tasks
    .filter((t) => t.status !== 'done' && t.dueDate && (daysUntil(t.dueDate) ?? 99) >= 0 && (daysUntil(t.dueDate) ?? 99) <= 14)
    .sort((a, b) => a.dueDate!.localeCompare(b.dueDate!) || a.title.localeCompare(b.title))
    .slice(0, 6);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">{format(new Date(), 'EEEE, d MMMM yyyy')}</p>
          <h1 className="mt-0.5 text-2xl font-semibold tracking-tight">
            {greeting()}, {owner}
          </h1>
          <p className="mt-1 text-[0.82rem] text-muted-foreground">
            {stats.overdue > 0 ? `${stats.overdue} overdue · ` : ''}
            {stats.tasksThisWeek} due this week · {stats.completedThisWeek} done so far
          </p>
        </div>
        <div className="flex flex-wrap gap-2 no-print">
          <Button onClick={() => navigate('today')}>
            <Sun /> Plan today
          </Button>
          <Button variant="outline" onClick={() => navigate('briefing')}>
            <Newspaper /> Briefing
          </Button>
        </div>
      </div>

      <QuickCaptureBar className="no-print" />

      {showSample && !minimal && (
        <div className="no-print flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-primary/25 bg-primary/[0.06] px-4 py-3">
          <Sparkles className="size-4 shrink-0 text-primary" />
          <p className="min-w-[12rem] flex-1 text-[0.82rem]">
            <b>You're exploring sample data.</b> <span className="text-muted-foreground">Clear it when you're ready to add your own work.</span>
          </p>
          <div className="flex items-center gap-1">
            <Button size="sm" onClick={openStartFresh}>
              Start fresh
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={() => updateSettings({ sampleData: false })} aria-label="Keep sample data and hide this message">
              <X />
            </Button>
          </div>
        </div>
      )}

      <div className={cn('grid gap-4', !minimal && 'xl:grid-cols-[1.4fr_1fr] xl:items-start')}>
        <Card className="min-w-0">
          <CardHeader>
            <div>
              <CardTitle>{minimal ? 'Your next step' : 'Up next'}</CardTitle>
              <CardDescription>{minimal ? 'The few things to do next.' : 'Overdue first, then by priority'}</CardDescription>
            </div>
            <Button variant="ghost" size="sm" onClick={() => navigate('tasks')}>
              All tasks
            </Button>
          </CardHeader>
          {upNext.length === 0 && <p className="px-5 pb-5 text-sm text-muted-foreground">Nothing open. Add a task above to get started.</p>}
          <div className="divide-y">
            {upNext.map((t) => (
              <UpNextRow key={t.id} task={t} projectName={t.projectId ? projectById.get(t.projectId)?.name : undefined} projectColor={t.projectId ? projectById.get(t.projectId)?.color : undefined} />
            ))}
          </div>
          {upNext[0] && (
            <div className="border-t px-5 py-3">
              <Button
                variant={minimal ? 'default' : 'outline'}
                size="sm"
                className="h-auto min-h-8 max-w-full whitespace-normal py-1.5 text-left"
                onClick={() => {
                  startPomodoro(upNext[0].id);
                  navigate('focus');
                }}
              >
                <Target /> Focus on “{upNext[0].title}”
              </Button>
            </div>
          )}
        </Card>

        {!minimal && (
          <div className="min-w-0 space-y-4">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Goals</CardTitle>
                  <CardDescription>Long-term progress</CardDescription>
                </div>
                <Button variant="ghost" size="sm" onClick={() => navigate('goals')}>
                  View
                </Button>
              </CardHeader>
              <CardContent className="space-y-3.5">
                {goals.length === 0 && <p className="text-xs text-muted-foreground">No goals yet.</p>}
                {[...goals].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.title.localeCompare(b.title)).map((g) => {
                  const v = goalProgress(g, projects, progress, tasks);
                  return (
                    <button key={g.id} onClick={() => navigate('goals', g.id)} className="group block w-full text-left cursor-pointer">
                      <div className="mb-1.5 flex items-center justify-between gap-2 text-[0.8rem]">
                        <span className="truncate font-medium group-hover:text-primary">{g.title}</span>
                        <span className="tabular-nums text-muted-foreground">{v}%</span>
                      </div>
                      <Progress value={v} color={g.color} label={`${g.title} progress`} />
                    </button>
                  );
                })}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Due soon</CardTitle>
                  <CardDescription>Next 14 days</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-1 px-3">
                {deadlines.length === 0 && <p className="px-2 py-4 text-xs text-muted-foreground">Nothing due in the next two weeks.</p>}
                {deadlines.map((t) => (
                  <button key={t.id} {...draggableProps({ kind: 'task', id: t.id, label: t.title })} onClick={() => openTask(t.id)} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[0.8rem] hover:bg-accent/60 cursor-pointer">
                    <ProjectDot color={t.projectId ? projectById.get(t.projectId)?.color : undefined} />
                    <span className={cn('min-w-0 flex-1 truncate', t.milestone && 'font-medium')}>{t.title}</span>
                    <DueLabel task={t} className="shrink-0 whitespace-nowrap text-xs" />
                  </button>
                ))}
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      {/* Minimalistic Mode tucks the counts behind one button instead of dropping them. */}
      <AdvancedOptions block label="Stats and trends">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard index={0} label="Active projects" value={stats.activeProjects} hint="Planning or under way" icon={<FolderKanban />} onClick={() => navigate('projects', null, { status: 'active-set' })} />
            <StatCard index={1} label="Overdue" value={stats.overdue} icon={<AlarmClock />} tone={stats.overdue ? 'danger' : 'success'} onClick={() => navigate('tasks', null, { view: 'smart:overdue' })} />
            <StatCard index={2} label="Due this week" value={stats.tasksThisWeek} icon={<ListTodo />} onClick={() => navigate('tasks', null, { view: 'smart:week' })} />
            <StatCard index={3} label="Due in 14 days" value={stats.upcoming} icon={<CalendarClock />} tone="warning" onClick={() => navigate('calendar')} />
          </div>
          <button onClick={() => navigate('review', null, { tab: 'trends' })} className="no-print inline-flex items-center gap-1.5 text-[0.8rem] font-medium text-muted-foreground hover:text-foreground cursor-pointer">
            <LineChart className="size-4" /> Charts, velocity and trends are on Review <ArrowRight className="size-3.5" />
          </button>
        </div>
      </AdvancedOptions>
    </div>
  );
}

/** One open task. Two lines on phones (title, then project and due date) so nothing runs off the edge. */
function UpNextRow({ task: t, projectName, projectColor }: { task: Task; projectName?: string; projectColor?: string }) {
  return (
    <div {...draggableProps({ kind: 'task', id: t.id, label: t.title })} className="group flex w-full cursor-grab items-start gap-3 px-5 py-2.5 transition-colors hover:bg-accent/50 active:cursor-grabbing">
      <button
        onClick={async () => {
          await updateTask(t.id, { status: 'done' });
          toast('Marked done', { description: t.title, tone: 'success', action: { label: 'Undo', onClick: () => void updateTask(t.id, { status: t.status, progress: t.progress }) } });
        }}
        className="relative mt-0.5 flex size-4 shrink-0 items-center before:absolute before:-inset-1.5 before:content-[''] max-sm:before:-inset-3 justify-center rounded-full border-2 border-muted-foreground/40 text-transparent transition-colors hover:border-emerald-600 hover:text-emerald-600 cursor-pointer"
        aria-label={`Mark ${t.title} done`}
        title="Mark done"
      >
        <Check className="size-2.5" strokeWidth={4} />
      </button>
      <button onClick={() => openTask(t.id)} className="flex min-w-0 flex-1 flex-col gap-0.5 text-left cursor-pointer sm:flex-row sm:items-center sm:gap-3">
        <span className="min-w-0 flex-1">
          <span className="block text-[0.84rem] font-medium leading-snug sm:truncate">{t.title}</span>
          {projectName && (
            <span className="flex min-w-0 items-center gap-1.5 text-[0.7rem] text-muted-foreground">
              <ProjectDot color={projectColor} /> <span className="truncate">{projectName}</span>
            </span>
          )}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          <PriorityBadge priority={t.priority} />
          <DueLabel task={t} className="whitespace-nowrap text-xs sm:w-28 sm:justify-end sm:text-right" />
        </span>
      </button>
    </div>
  );
}
