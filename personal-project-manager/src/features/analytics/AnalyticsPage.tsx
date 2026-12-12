import { useMemo, useState } from 'react';
import { Bar, Doughnut, Line, Chart } from 'react-chartjs-2';
import { addDays, startOfDay } from 'date-fns';
import { BarChart3 } from 'lucide-react';
import type { ChartData } from 'chart.js';
import { PageHeader } from '@/components/common/PageHeader';
import { baseOptions, ChartLegend, SERIES, useChartTheme } from '@/components/common/charts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { NativeSelect } from '@/components/ui/input';
import { Segmented } from '@/components/ui/tabs';
import { useWorkspace } from '@/hooks/useData';
import { useSettings } from '@/store/settings';
import { burndown, completedPerWeek, inInterval, lastWeeks, priorityDistribution, timeByCategory, velocityPerWeek } from '@/lib/metrics';
import { PRIORITY_META } from '@/lib/constants';
import { PRIORITIES } from '@/types/models';
import { PRIORITY_RANK } from '@/lib/priority';
import { formatHours, parseDate, round, sum } from '@/lib/utils';

/** Analytics dashboards (Chart.js): burndown, velocity, distributions, completion rate, progress. */
export default function AnalyticsPage() {
  const { tasks, projects, timeEntries, progress } = useWorkspace();
  const weekStartsOn = useSettings((s) => s.weekStartsOn);
  const theme = useChartTheme();
  const [projectId, setProjectId] = useState<string>('');
  const [weeksBack, setWeeksBack] = useState<'8' | '12' | '26'>('12');

  const scope = useMemo(() => (projectId ? tasks.filter((t) => t.projectId === projectId) : tasks), [tasks, projectId]);
  // Burndown is per project: the selected one, else the highest-priority active project.
  const project =
    projects.find((p) => p.id === projectId) ??
    [...projects].filter((p) => p.status === 'active').sort((a, b) => PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority] || (a.endDate ?? '9').localeCompare(b.endDate ?? '9'))[0];
  const bdScope = useMemo(() => (project ? tasks.filter((t) => t.projectId === project.id) : tasks), [tasks, project]);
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
  const avgVelocity = round(sum(velocity) / velocity.length, 1);
  const dist = priorityDistribution(scope);
  const scopedEntries = projectId ? timeEntries.filter((e) => e.projectId === projectId) : timeEntries;
  const byCategory = timeByCategory(scopedEntries, projects);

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
    <div className="space-y-4">
      <PageHeader
        icon={<BarChart3 />}
        title="Analytics"
        description="Delivery, throughput and time insights"
        actions={
          <>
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
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Burndown</CardTitle>
              <CardDescription>Remaining estimated hours · {project ? project.name : 'all work, ±30 days'}{!projectId && project ? ' (pick a project above to change)' : ''}</CardDescription>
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
              <CardDescription>Estimated hours and tasks delivered per week</CardDescription>
            </div>
            <span className="text-xs text-muted-foreground">
              Avg <b className="text-foreground">{formatHours(avgVelocity)}</b>/wk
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
              <CardDescription>Due-that-week completion and on-time delivery, %</CardDescription>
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
              <CardDescription>Open tasks by smart priority</CardDescription>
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
              <CardTitle>Time distribution</CardTitle>
              <CardDescription>Tracked hours by category (all time)</CardDescription>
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
              <CardDescription>Completion across projects</CardDescription>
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
  );
}
