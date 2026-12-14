import { draggableProps } from '@/lib/drag';
import { useMemo } from 'react';
import { Bar, Doughnut, Line } from 'react-chartjs-2';
import { format } from 'date-fns';
import { AlarmClock, CalendarClock, Check, CheckCircle2, ChevronRight, Flame, FolderKanban, ListTodo, Newspaper, Sparkles, Target, TrendingUp, X } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Progress, Ring } from '@/components/ui/progress';
import { StatCard } from '@/components/common/StatCard';
import { DueLabel, PriorityBadge, ProjectDot, TaskStatusBadge } from '@/components/common/badges';
import { baseOptions, ChartLegend, SERIES, useChartTheme } from '@/components/common/charts';
import { QuickCaptureBar } from '@/components/common/QuickCaptureBar';
import { useWorkspace } from '@/hooks/useData';
import { updateTask } from '@/db/repository';
import { toast } from '@/store/toast';
import { usePersistentState } from '@/hooks/usePersistentState';
import { navigate } from '@/hooks/useRoute';
import { useSettings } from '@/store/settings';
import { openProject, openStartFresh, openTask } from '@/store/ui';
import { updateSettings } from '@/store/settings';
import { isOverdue, completedPerWeek, createdPerWeek, dashboardStats, goalProgress, lastWeeks, periodInterval, priorityDistribution, timeByProject, velocityPerWeek } from '@/lib/metrics';
import { PRIORITY_META } from '@/lib/constants';
import { PRIORITIES } from '@/types/models';
import { sortTasks } from '@/lib/filters';
import { cn, daysUntil, formatHours } from '@/lib/utils';
import { AdvancedOptions, useMinimalisticMode } from '@/lib/minimalMode';
import { startPomodoro } from '@/store/timer';

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export function DashboardPage() {
  const { projects, tasks, timeEntries, goals, progress, projectById } = useWorkspace();
  const owner = useSettings((s) => s.ownerName);
  const weekStartsOn = useSettings((s) => s.weekStartsOn);
  const focusTarget = useSettings((s) => s.weeklyFocusTargetHours);
  const theme = useChartTheme();
  const [showCharts, setShowCharts] = usePersistentState('dashboard-charts', false);
  const sampleFlag = useSettings((s) => s.sampleData);
  const showSample = sampleFlag && projects.some((p) => p.name === 'Actuarial Pricing Software');

  const stats = useMemo(() => dashboardStats(projects, tasks, timeEntries, weekStartsOn, focusTarget), [projects, tasks, timeEntries, weekStartsOn, focusTarget]);
  const weeks = useMemo(() => lastWeeks(8, weekStartsOn), [weekStartsOn]);
  const completed = completedPerWeek(tasks, weeks);
  const created = createdPerWeek(tasks, weeks);
  const velocity = velocityPerWeek(tasks, weeks);
  const dist = priorityDistribution(tasks);
  const month = periodInterval('month', new Date());
  const timeAlloc = timeByProject(timeEntries, projects, month).slice(0, 6);
  const upNext = sortTasks(tasks.filter((t) => t.status !== 'done'), { key: 'priority', direction: 'desc' }, projects).slice(0, 7);
  const deadlines = tasks
    .filter((t) => t.status !== 'done' && t.dueDate && (daysUntil(t.dueDate) ?? 99) >= 0 && (daysUntil(t.dueDate) ?? 99) <= 14)
    .sort((a, b) => (a.dueDate! < b.dueDate! ? -1 : 1))
    .slice(0, 6);

  const [minimal] = useMinimalisticMode();
  // Minimalistic Mode: the three things to do next (overdue first, then the smart-priority order).
  const today = [...upNext].sort((a, b) => Number(isOverdue(b)) - Number(isOverdue(a))).slice(0, 3);

  const scoreColor = stats.productivityScore >= 70 ? '#2b9a66' : stats.productivityScore >= 40 ? '#d4a017' : '#e5484d';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-muted-foreground">{format(new Date(), 'EEEE, d MMMM yyyy')}</p>
          <h1 className="mt-0.5 text-2xl font-semibold tracking-tight">
            {greeting()}, {owner}
          </h1>
          <p className="mt-1 text-[0.82rem] text-muted-foreground">
            {stats.overdue > 0 ? `${stats.overdue} overdue · ` : ''}
            {stats.tasksThisWeek} tasks due this week · {stats.completedThisWeek} completed so far
          </p>
        </div>
        <div className="flex flex-wrap gap-2 no-print">
          <Button variant="outline" onClick={() => navigate('briefing')}>
            <Newspaper /> Today's briefing
          </Button>
          <AdvancedOptions label="More actions" className="eo-adv-inline">
            <Button variant="outline" onClick={() => openProject(null)}>
              <FolderKanban /> New project
            </Button>
          </AdvancedOptions>
        </div>
      </div>

      <QuickCaptureBar className="no-print" />

      {minimal && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Your next step</CardTitle>
              <CardDescription>The {today.length === 1 ? 'task' : `${today.length} tasks`} to do next. Open one, or start a 25-minute focus session on the first.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {today.length === 0 && <p className="text-sm text-muted-foreground">Nothing open. Add a task to get started.</p>}
            <ol className="divide-y rounded-lg border">
              {today.map((t, i) => {
                const p = t.projectId ? projectById.get(t.projectId) : undefined;
                return (
                  <li key={t.id} {...draggableProps({ kind: 'task', id: t.id, label: t.title })} className="cursor-grab active:cursor-grabbing">
                    <button onClick={() => openTask(t.id)} className="flex min-h-12 w-full items-center gap-3 px-4 py-3 text-left hover:bg-accent/50 cursor-pointer">
                      <span className="w-5 text-sm font-semibold text-muted-foreground">{i + 1}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[0.95rem] font-medium">{t.title}</span>
                        {p && <span className="text-[0.8rem] text-muted-foreground">{p.name}</span>}
                      </span>
                      <DueLabel task={t} className="text-right text-sm" />
                    </button>
                  </li>
                );
              })}
            </ol>
            {today[0] && (
              <Button size="lg" className="h-auto min-h-11 max-w-full whitespace-normal py-2 text-left" onClick={() => { startPomodoro(today[0].id); navigate('focus'); }}>
                <Target /> Start focus on “{today[0].title}”
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      {showSample && !minimal && (
        <div className="no-print flex flex-wrap items-center gap-3 rounded-xl border border-primary/25 bg-primary/[0.06] px-4 py-3">
          <Sparkles className="size-4 shrink-0 text-primary" />
          <p className="min-w-0 flex-1 text-[0.82rem]">
            <b>You're exploring sample data.</b> <span className="text-muted-foreground">When you're ready, clear it and set up your own goals and projects.</span>
          </p>
          <Button size="sm" onClick={openStartFresh}>
            Start fresh with my work
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={() => updateSettings({ sampleData: false })} aria-label="Keep sample data and hide this message">
            <X />
          </Button>
        </div>
      )}

      <AdvancedOptions block label="Stats, charts and all open work" summary={`${stats.overdue} overdue · ${stats.tasksThisWeek} due this week`}>
      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Up next</CardTitle>
              <CardDescription>Highest smart-priority open work</CardDescription>
            </div>
            <Button variant="ghost" size="sm" onClick={() => navigate('tasks')}>
              All tasks
            </Button>
          </CardHeader>
          <div className="divide-y">
            {upNext.map((t) => {
              const p = t.projectId ? projectById.get(t.projectId) : undefined;
              return (
                <div key={t.id} {...draggableProps({ kind: 'task', id: t.id, label: t.title })} className="group flex w-full cursor-grab items-center gap-3 px-5 py-2.5 transition-colors hover:bg-accent/50 active:cursor-grabbing">
                  <button
                    onClick={async () => {
                      await updateTask(t.id, { status: 'done' });
                      toast('Marked done', { description: t.title, tone: 'success', action: { label: 'Undo', onClick: () => void updateTask(t.id, { status: t.status, progress: t.progress }) } });
                    }}
                    className="flex size-4 shrink-0 items-center justify-center rounded-full border-2 border-muted-foreground/40 text-transparent transition-colors hover:border-emerald-600 hover:text-emerald-600 cursor-pointer"
                    aria-label={`Mark ${t.title} done`}
                    title="Mark done"
                  >
                    <Check className="size-2.5" strokeWidth={4} />
                  </button>
                  <button onClick={() => openTask(t.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer">
                  <PriorityBadge priority={t.priority} task={t} compact />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[0.82rem] font-medium">{t.title}</span>
                    {p && (
                      <span className="flex items-center gap-1.5 text-[0.7rem] text-muted-foreground">
                        <ProjectDot color={p.color} /> {p.name}
                      </span>
                    )}
                  </span>
                  <TaskStatusBadge status={t.status} />
                  <DueLabel task={t} className="w-20 text-right text-xs" />
                  </button>
                </div>
              );
            })}
          </div>
        </Card>
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Goals</CardTitle>
                <CardDescription>Long-term progress</CardDescription>
              </div>
              <Button variant="ghost" size="sm" onClick={() => navigate('goals')}>
                <Target /> View
              </Button>
            </CardHeader>
            <CardContent className="space-y-3.5">
              {goals.map((g) => {
                const v = goalProgress(g, projects, progress);
                return (
                  <button key={g.id} onClick={() => navigate('goals', g.id)} className="block w-full text-left cursor-pointer group">
                    <div className="mb-1.5 flex items-center justify-between text-[0.8rem]">
                      <span className="truncate font-medium group-hover:text-primary">{g.title}</span>
                      <span className="tabular-nums text-muted-foreground">{v}%</span>
                    </div>
                    <Progress value={v} color={g.color} />
                  </button>
                );
              })}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Upcoming deadlines</CardTitle>
                <CardDescription>Next 14 days</CardDescription>
              </div>
              <TrendingUp className="size-4 text-muted-foreground" />
            </CardHeader>
            <CardContent className="space-y-1 px-3">
              {deadlines.length === 0 && <p className="px-2 py-4 text-xs text-muted-foreground">Nothing due in the next two weeks.</p>}
              {deadlines.map((t) => (
                <button key={t.id} {...draggableProps({ kind: 'task', id: t.id, label: t.title })} onClick={() => openTask(t.id)} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[0.8rem] hover:bg-accent/60 cursor-pointer">
                  <ProjectDot color={t.projectId ? projectById.get(t.projectId)?.color : undefined} />
                  <span className={cn('flex-1 truncate', t.milestone && 'font-medium')}>{t.title}</span>
                  <DueLabel task={t} className="text-xs" />
                </button>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard index={0} label="Active projects" value={stats.activeProjects} icon={<FolderKanban />} onClick={() => navigate('projects')} />
        <StatCard index={1} label="Completed projects" value={stats.completedProjects} icon={<CheckCircle2 />} tone="success" onClick={() => navigate('projects', null, { status: 'completed' })} />
        <StatCard index={2} label="Tasks this week" value={stats.tasksThisWeek} icon={<ListTodo />} onClick={() => navigate('tasks', null, { view: 'smart:week' })} />
        <StatCard index={3} label="Overdue tasks" value={stats.overdue} icon={<AlarmClock />} tone={stats.overdue ? 'danger' : 'success'} onClick={() => navigate('tasks', null, { view: 'smart:overdue' })} />
        <StatCard index={4} label="Upcoming deadlines" value={stats.upcoming} hint="Next 14 days" icon={<CalendarClock />} tone="warning" onClick={() => navigate('calendar')} />
        <StatCard index={5} label="High priority" value={stats.highPriority} hint="Critical + high, open" icon={<Flame />} tone="danger" onClick={() => navigate('tasks', null, { view: 'smart:critical' })} />
      </div>

      <details className="group no-print" open={showCharts} onToggle={(e) => setShowCharts(e.currentTarget.open)}>
        <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-1 py-1.5 text-sm font-medium text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
          <ChevronRight className="size-4 transition-transform group-open:rotate-90" /> Insights and charts
          <span className="text-xs font-normal">· productivity {stats.productivityScore} · {Math.round(stats.completionRate)}% complete · {formatHours(stats.focusHours)} focus</span>
        </summary>
        {showCharts && <div className="mt-3 space-y-5">
      <Card>
        <div className="grid divide-y md:grid-cols-[1.1fr_repeat(4,1fr)] md:divide-x md:divide-y-0">
          <div className="flex items-center gap-4 p-5">
            <Ring value={stats.productivityScore} size={68} stroke={6} color={scoreColor}>
              <span className="text-base">{stats.productivityScore}</span>
            </Ring>
            <div>
              <p className="text-sm font-semibold">Productivity score</p>
              <p className="text-[0.72rem] leading-snug text-muted-foreground">On-time delivery, weekly progress and tracked focus vs. your {focusTarget}h target.</p>
            </div>
          </div>
          {[
            { label: 'Completion rate', value: `${stats.completionRate}%`, bar: stats.completionRate, hint: 'All tasks done' },
            { label: 'Weekly progress', value: `${stats.weeklyProgress}%`, bar: stats.weeklyProgress, hint: `${stats.completedThisWeek} of ${stats.plannedThisWeek} planned` },
            { label: 'Focus hours', value: formatHours(stats.focusHours), bar: (stats.focusHours / Math.max(1, focusTarget)) * 100, hint: 'Pomodoro + deep work' },
            { label: 'Time tracked', value: formatHours(stats.trackedHours), bar: (stats.trackedHours / Math.max(1, focusTarget)) * 100, hint: 'This week' },
          ].map((m) => (
            <div key={m.label} className="space-y-2 p-5">
              <p className="text-[0.72rem] font-medium text-muted-foreground">{m.label}</p>
              <p className="text-xl font-semibold tabular-nums tracking-tight">{m.value}</p>
              <Progress value={m.bar} size="sm" />
              <p className="text-[0.68rem] text-muted-foreground">{m.hint}</p>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Task completion trend</CardTitle>
              <CardDescription>Completed vs. created, last 8 weeks</CardDescription>
            </div>
            <ChartLegend items={[{ label: 'Completed', color: SERIES[0] }, { label: 'Created', color: SERIES[1] }]} />
          </CardHeader>
          <CardContent className="h-60">
            <Line
              data={{
                labels: weeks.map((w) => w.label),
                datasets: [
                  { label: 'Completed', data: completed, borderColor: SERIES[0], backgroundColor: `${SERIES[0]}22`, fill: true, tension: 0.35, pointRadius: 2.5, borderWidth: 2 },
                  { label: 'Created', data: created, borderColor: SERIES[1], backgroundColor: 'transparent', tension: 0.35, pointRadius: 2.5, borderWidth: 2, borderDash: [4, 4] },
                ],
              }}
              options={baseOptions<'line'>(theme)}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Weekly velocity</CardTitle>
              <CardDescription>Estimated hours delivered per week</CardDescription>
            </div>
            <span className="text-xs text-muted-foreground">
              Avg <b className="text-foreground">{formatHours(velocity.reduce((a, b) => a + b, 0) / velocity.length)}</b>
            </span>
          </CardHeader>
          <CardContent className="h-60">
            <Bar
              data={{
                labels: weeks.map((w) => w.label),
                datasets: [{ label: 'Hours delivered', data: velocity, backgroundColor: weeks.map((_, i) => (i === weeks.length - 1 ? theme.primary : `${theme.primary}66`)), borderRadius: 6, maxBarThickness: 34 }],
              }}
              options={baseOptions<'bar'>(theme)}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Priority distribution</CardTitle>
              <CardDescription>Open tasks by smart priority</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="flex items-center gap-6">
            <div className="relative h-48 w-48 shrink-0">
              <Doughnut
                data={{
                  labels: PRIORITIES.map((p) => PRIORITY_META[p].label),
                  datasets: [{ data: PRIORITIES.map((p) => dist[p]), backgroundColor: PRIORITIES.map((p) => PRIORITY_META[p].color), borderWidth: 0, spacing: 2, borderRadius: 4 }],
                }}
                options={{ cutout: '72%', plugins: { legend: { display: false } }, maintainAspectRatio: false }}
              />
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-semibold tabular-nums">{Object.values(dist).reduce((a, b) => a + b, 0)}</span>
                <span className="text-[0.68rem] text-muted-foreground">open tasks</span>
              </div>
            </div>
            <div className="flex-1 space-y-2.5">
              {PRIORITIES.map((p) => {
                const total = Math.max(1, Object.values(dist).reduce((a, b) => a + b, 0));
                return (
                  <div key={p}>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="size-2 rounded-[3px]" style={{ background: PRIORITY_META[p].color }} />
                        {PRIORITY_META[p].label}
                      </span>
                      <span className="tabular-nums text-muted-foreground">{dist[p]}</span>
                    </div>
                    <Progress value={(dist[p] / total) * 100} color={PRIORITY_META[p].color} size="sm" />
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Time allocation</CardTitle>
              <CardDescription>Tracked hours by project, {format(new Date(), 'MMMM')}</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="h-[216px]">
            {timeAlloc.length === 0 ? (
              <p className="py-16 text-center text-xs text-muted-foreground">No time tracked this month yet. Start the timer from the top bar.</p>
            ) : (
              <Bar
                data={{
                  labels: timeAlloc.map((t) => t.label),
                  datasets: [{ label: 'Hours', data: timeAlloc.map((t) => t.hours), backgroundColor: timeAlloc.map((t) => t.color), borderRadius: 5, maxBarThickness: 18 }],
                }}
                options={baseOptions<'bar'>(theme, {
                  indexAxis: 'y',
                  scales: { x: { grid: { color: theme.grid, display: true } }, y: { grid: { display: false }, ticks: { callback: function (v) { const l = String(this.getLabelForValue(Number(v))); return l.length > 26 ? `${l.slice(0, 25)}…` : l; } } } },
                })}
              />
            )}
          </CardContent>
        </Card>
      </div>
        </div>}
      </details>
      </AdvancedOptions>
    </div>
  );
}
