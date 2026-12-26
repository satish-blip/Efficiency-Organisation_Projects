import { useMemo, useState } from 'react';
import { Bar, Doughnut, Line, Chart } from 'react-chartjs-2';
import { addDays, startOfDay } from 'date-fns';
import type { ChartData } from 'chart.js';
import { baseOptions, ChartLegend, SERIES, useChartTheme } from '@/components/common/charts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { NativeSelect } from '@/components/ui/input';
import { Segmented } from '@/components/ui/tabs';
import { Progress, Ring } from '@/components/ui/progress';
import { FullscreenWrap } from '@/components/common/FullscreenWrap';
import { useWorkspace } from '@/hooks/useData';
import { useSettings } from '@/store/settings';
import { burndown, completedPerWeek, dashboardStats, entryHomes, inInterval, lastWeeks, priorityDistribution, timeByCategory, velocityPerWeek } from '@/lib/metrics';
import { PRIORITY_META } from '@/lib/constants';
import { PRIORITIES } from '@/types/models';
import { formatHours, parseDate, round, sum } from '@/lib/utils';

/** Trends (the Review page's second tab): this week's scores, burndown, velocity, distributions, completion rate, progress. */
export function Trends() {
  const { tasks, projects, goals, timeEntries, progress } = useWorkspace();
  const weekStartsOn = useSettings((s) => s.weekStartsOn);
  const focusTarget = useSettings((s) => s.weeklyFocusTargetHours);
  const stats = useMemo(() => dashboardStats(projects, tasks, timeEntries, weekStartsOn, focusTarget), [projects, tasks, timeEntries, weekStartsOn, focusTarget]);
  const scoreColor = stats.productivityScore >= 70 ? '#2b9a66' : stats.productivityScore >= 40 ? '#d4a017' : '#e5484d';
  const theme = useChartTheme();
  const [projectId, setProjectId] = useState<string>('');
  const [weeksBack, setWeeksBack] = useState<'8' | '12' | '26'>('12');

  const scope = useMemo(() => (projectId ? tasks.filter((t) => t.projectId === projectId) : tasks), [tasks, projectId]);
  // Burndown follows the scope picker: one project over its own dates, or all work over ±30 days.
  const project = projects.find((p) => p.id === projectId);
  const bdScope = scope;
  const weeks = useMemo(() => lastWeeks(Number(weeksBack), weekStartsOn), [weeksBack, weekStartsOn]);

  // Burndown window: the project's span (if selected), otherwise the last 30 days → next 30 days.
  const bdInterval = useMemo(() => {
    const today = startOfDay(new Date());
    const s = parseDate(project?.startDate) ?? addDays(today, -30);
    const e = parseDate(project?.endDate) ?? addDays(today, 30);
    return { start: s, end: e < s ? addDays(s, 30) : e };
  }, [project]);
  const bd = useMemo(() => burndown(bdScope, bdInterval), [bdScope, bdInterval]);

  const velocity = velocityPerWeek(scope, weeks);
  const completed = completedPerWeek(scope, weeks);
  // The current week is still running, so the average uses only the finished weeks before it.
  const finished = velocity.slice(0, -1);
  const avgVelocity = round(sum(finished) / Math.max(1, finished.length), 1);
  const dist = priorityDistribution(scope);
  const scopedEntries = projectId ? timeEntries.filter((e) => e.projectId === projectId) : timeEntries;
  const byCategory = timeByCategory(scopedEntries, projects, undefined, entryHomes(projects, goals, tasks));

  // Completion rate per week: share of tasks due that week that were done by the end of the week.
  const completionRate = weeks.map((w) => {
    const due = scope.filter((t) => inInterval(t.dueDate, w));
    if (!due.length) return null;
    const done = due.filter((t) => t.status === 'done' && (parseDate(t.completedAt) ?? new Date(8.64e15)) <= w.end);
    return Math.round((done.length / due.length) * 100);
  });
  const onTimeRate = weeks.map((w) => {
    const done = scope.filter((t) => t.status === 'done' && inInterval(t.completedAt, w));
    if (!done.length) return null;
    const onTime = done.filter((t) => !t.dueDate || (parseDate(t.completedAt)! <= addDays(parseDate(t.dueDate)!, 1)));
    return Math.round((onTime.length / done.length) * 100);
  });

  const progressList = (projectId ? projects.filter((p) => p.id === projectId) : projects.filter((p) => p.status !== 'cancelled')).map((p) => ({ p, v: progress.get(p.id) ?? 0 })).sort((a, b) => b.v - a.v);

  return (
    <FullscreenWrap title="Trends & Analytics">
      {({ fullscreen, toggleButton }) => (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight">Trends</h2>
          <p data-guide className="text-[0.8rem] text-muted-foreground">Delivery, throughput and time over the last {weeksBack} weeks</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 no-print">
            <NativeSelect aria-label="Project scope" className="w-60" value={projectId} onChange={setProjectId} placeholder="All projects" options={projects.map((p) => ({ value: p.id, label: p.name }))} />
            <Segmented
              value={weeksBack}
              onChange={setWeeksBack}
              options={[
                { value: '8', label: '8w' },
                { value: '12', label: '12w' },
                { value: '26', label: '26w' },
              ]}
            />
            {!fullscreen && toggleButton}
        </div>
      </div>

      <Card>
        <div className="grid divide-y md:grid-cols-[1.1fr_repeat(4,1fr)] md:divide-x md:divide-y-0">
          <div className="flex items-center gap-3 p-4">
            <Ring value={stats.productivityScore} size={68} stroke={6} color={scoreColor}>
              <span className="text-base">{stats.productivityScore}</span>
            </Ring>
            <div>
              <p className="text-sm font-semibold">This week's score</p>
              <p data-guide className="text-[0.72rem] leading-snug text-muted-foreground">On-time delivery, weekly progress and tracked focus vs. your {focusTarget}h target.</p>
            </div>
          </div>
          {[
            { label: 'Completion rate', value: `${stats.completionRate}%`, bar: stats.completionRate, hint: 'All tasks done' },
            { label: 'Weekly progress', value: `${stats.weeklyProgress}%`, bar: stats.weeklyProgress, hint: `${stats.completedThisWeek} of ${stats.plannedThisWeek} planned` },
            { label: 'Focus hours', value: formatHours(stats.focusHours), bar: (stats.focusHours / Math.max(1, focusTarget)) * 100, hint: 'Pomodoro + deep work' },
            { label: 'Time tracked', value: formatHours(stats.trackedHours), bar: (stats.trackedHours / Math.max(1, focusTarget)) * 100, hint: 'This week' },
          ].map((m) => (
            <div key={m.label} className="space-y-2 p-4">
              <p className="text-[0.72rem] font-medium text-muted-foreground">{m.label}</p>
              <p className="text-xl font-semibold tabular-nums tracking-tight">{m.value}</p>
              <Progress value={m.bar} size="sm" />
              <p className="text-[0.68rem] text-muted-foreground">{m.hint}</p>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Burndown</CardTitle>
              <CardDescription>Remaining estimated hours · {project ? project.name : 'all projects, last 30 days to next 30'}</CardDescription>
            </div>
            <ChartLegend items={[{ label: 'Remaining', color: SERIES[0] }, { label: 'Ideal', color: theme.text }]} />
          </CardHeader>
          <CardContent className="h-64">
            <Line
              data={{
                labels: bd.labels,
                datasets: [
                  { label: 'Remaining', data: bd.actual, borderColor: SERIES[0], backgroundColor: `${SERIES[0]}1f`, fill: true, tension: 0.25, pointRadius: 0, borderWidth: 2, spanGaps: false },
                  { label: 'Ideal', data: bd.ideal, borderColor: theme.text, borderDash: [5, 5], pointRadius: 0, borderWidth: 1.2, fill: false },
                ],
              }}
              options={baseOptions<'line'>(theme, { scales: { x: { ticks: { maxTicksLimit: 8 } } } })}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Velocity</CardTitle>
              <CardDescription data-guide>Estimated hours and tasks delivered per week</CardDescription>
            </div>
            <span className="text-xs text-muted-foreground">
              Avg <b className="text-foreground">{formatHours(avgVelocity)}</b>/wk <span className="hidden sm:inline">over {finished.length} finished weeks</span>
            </span>
          </CardHeader>
          <CardContent className="h-64">
            <Chart
              type="bar"
              data={
                {
                labels: weeks.map((w) => w.label),
                datasets: [
                  { type: 'bar' as const, label: 'Hours delivered', data: velocity, backgroundColor: `${SERIES[0]}cc`, borderRadius: 5, maxBarThickness: 28, order: 2 },
                  { type: 'line' as const, label: 'Tasks completed', data: completed, borderColor: SERIES[2], backgroundColor: SERIES[2], pointRadius: 3, tension: 0.3, borderWidth: 2, yAxisID: 'y1', order: 1 },
                  { type: 'line' as const, label: 'Average', data: weeks.map(() => avgVelocity), borderColor: theme.text, borderDash: [4, 4], pointRadius: 0, borderWidth: 1, order: 0 },
                ],
                } as unknown as ChartData<'bar'>
              }
              options={baseOptions<'bar'>(theme, { scales: { y1: { position: 'right', beginAtZero: true, grid: { display: false }, border: { display: false }, ticks: { precision: 0, color: theme.text } } } })}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Task completion rate</CardTitle>
              <CardDescription data-guide>Due-that-week completion and on-time delivery, %</CardDescription>
            </div>
            <ChartLegend items={[{ label: 'Completed by week end', color: SERIES[1] }, { label: 'On time', color: SERIES[3] }]} />
          </CardHeader>
          <CardContent className="h-64">
            <Line
              data={{
                labels: weeks.map((w) => w.label),
                datasets: [
                  { label: 'Completion rate', data: completionRate, borderColor: SERIES[1], backgroundColor: SERIES[1], tension: 0.3, pointRadius: 3, borderWidth: 2, spanGaps: true },
                  { label: 'On-time rate', data: onTimeRate, borderColor: SERIES[3], backgroundColor: SERIES[3], tension: 0.3, pointRadius: 3, borderWidth: 2, spanGaps: true },
                ],
              }}
              options={baseOptions<'line'>(theme, { scales: { y: { max: 100, ticks: { callback: (v) => `${v}%` } } } })}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Priority distribution</CardTitle>
              <CardDescription data-guide>Open tasks by priority</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="flex h-64 items-center gap-6">
            <div className="h-full w-1/2">
              <Doughnut
                data={{
                  labels: PRIORITIES.map((p) => PRIORITY_META[p].label),
                  datasets: [{ data: PRIORITIES.map((p) => dist[p]), backgroundColor: PRIORITIES.map((p) => PRIORITY_META[p].color), borderWidth: 0, spacing: 2, borderRadius: 4 }],
                }}
                options={{ cutout: '68%', maintainAspectRatio: false, plugins: { legend: { display: false } } }}
              />
            </div>
            <div className="flex-1 space-y-2">
              {PRIORITIES.map((p) => (
                <div key={p} className="flex items-center justify-between text-[0.8rem]">
                  <span className="inline-flex items-center gap-2">
                    <span className="size-2.5 rounded-[3px]" style={{ background: PRIORITY_META[p].color }} />
                    {PRIORITY_META[p].label}
                  </span>
                  <span className="font-semibold tabular-nums">{dist[p]}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Time distribution · all time</CardTitle>
              <CardDescription data-guide>Every hour ever tracked, by category. Period review shows a date range.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="flex h-64 items-center gap-6">
            <div className="h-full w-1/2">
              <Doughnut
                data={{ labels: byCategory.map((c) => c.label), datasets: [{ data: byCategory.map((c) => c.hours), backgroundColor: SERIES, borderWidth: 0, spacing: 2, borderRadius: 4 }] }}
                options={{ cutout: '68%', maintainAspectRatio: false, plugins: { legend: { display: false } } }}
              />
            </div>
            <div className="flex-1 space-y-2">
              {byCategory.map((c, i) => (
                <div key={c.label} className="flex items-center justify-between gap-2 text-[0.8rem]">
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: SERIES[i % SERIES.length] }} />
                    <span className="truncate">{c.label}</span>
                  </span>
                  <span className="font-semibold tabular-nums">{formatHours(c.hours)}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Project progress</CardTitle>
              <CardDescription data-guide>Completion across projects</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="h-64">
            <Bar
              data={{
                labels: progressList.map((x) => x.p.name),
                datasets: [{ label: 'Progress %', data: progressList.map((x) => x.v), backgroundColor: progressList.map((x) => x.p.color), borderRadius: 4, maxBarThickness: 14 }],
              }}
              options={baseOptions<'bar'>(theme, {
                indexAxis: 'y',
                scales: {
                  x: { max: 100, grid: { display: true, color: theme.grid }, ticks: { callback: (v) => `${v}%` } },
                  y: { grid: { display: false }, ticks: { callback: function (v) { const l = String(this.getLabelForValue(Number(v))); return l.length > 24 ? `${l.slice(0, 23)}…` : l; } } },
                },
              })}
            />
          </CardContent>
        </Card>
      </div>
    </div>
      )}
    </FullscreenWrap>
  );
}
