import { printPage } from '@/lib/desktop';
import { useMemo, useState } from 'react';
import { Bar } from 'react-chartjs-2';
import { addDays, addMonths, addQuarters, addWeeks, differenceInCalendarDays, eachWeekOfInterval, endOfWeek, format, startOfDay } from 'date-fns';
import { ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight, Clock, Download, Printer } from 'lucide-react';
import { DueLabel, ProjectDot } from '@/components/common/badges';
import { baseOptions, ChartLegend, SERIES, useChartTheme } from '@/components/common/charts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/tabs';
import { useWorkspace } from '@/hooks/useData';
import { useSettings } from '@/store/settings';
import { openTask } from '@/store/ui';
import { dailyHours, entryHomes, hoursIn, inInterval, type Interval, type Period, periodInterval, plannedVsActual, timeByProject } from '@/lib/metrics';
import { computePortfolioHealth, type RagStatus } from '@/lib/portfolioHealth';
import { navigate } from '@/hooks/useRoute';
import { cn, downloadFile, formatDate, formatHours, parseDate, round, sum } from '@/lib/utils';
import type { Task } from '@/types/models';
import { homeKey } from '@/lib/taskHome';

const RAG_META: Record<RagStatus, { label: string; badge: string; dot: string }> = {
  green: { label: 'On track', badge: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300', dot: 'bg-emerald-500' },
  amber: { label: 'At risk', badge: 'bg-amber-500/10 text-amber-800 dark:text-amber-300', dot: 'bg-amber-500' },
  red: { label: 'Off track', badge: 'bg-red-500/10 text-red-700 dark:text-red-300', dot: 'bg-red-500' },
};

const TITLES: Record<Period, string> = { week: 'Weekly review', month: 'Monthly review', quarter: 'Quarterly review' };

function shift(period: Period, d: Date, n: number): Date {
  return period === 'week' ? addWeeks(d, n) : period === 'month' ? addMonths(d, n) : addQuarters(d, n);
}

function label(period: Period, iv: Interval): string {
  if (period === 'week') return `${format(iv.start, 'd MMM')} – ${format(iv.end, 'd MMM yyyy')}`;
  if (period === 'month') return format(iv.start, 'MMMM yyyy');
  return `Q${Math.floor(iv.start.getMonth() / 3) + 1} ${format(iv.start, 'yyyy')}`;
}

function Delta({ now, prev, invert, suffix = '' }: { now: number; prev: number; invert?: boolean; suffix?: string }) {
  const diff = round(now - prev, 1);
  if (diff === 0) return <span className="text-[0.7rem] text-muted-foreground">no change</span>;
  const good = invert ? diff < 0 : diff > 0;
  const Icon = diff > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn('inline-flex items-center text-[0.7rem] font-medium', good ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400')}>
      <Icon className="size-3" />
      {Math.abs(diff)}
      {suffix} vs previous
    </span>
  );
}

/** Weekly, monthly and quarterly reviews plus daily/weekly/monthly time reports (the Review page's first tab). */
export function PeriodReview() {
  const { tasks, projects, goals, timeEntries, homeOf, progress } = useWorkspace();
  const weekStartsOn = useSettings((s) => s.weekStartsOn);
  const theme = useChartTheme();
  const [period, setPeriod] = useState<Period>('week');
  const [anchor, setAnchor] = useState(() => new Date());
  const iv = periodInterval(period, anchor, weekStartsOn);
  const prevIv = periodInterval(period, shift(period, anchor, -1), weekStartsOn);

  const r = useMemo(() => {
    const today = startOfDay(new Date());
    const compute = (range: Interval) => {
      const completed = tasks.filter((t) => t.status === 'done' && inInterval(t.completedAt, range));
      const late = completed.filter((t) => {
        const due = parseDate(t.dueDate);
        const done = parseDate(t.completedAt);
        return due && done && startOfDay(done) > due;
      });
      // Still open and past due by the end of the period (or by today, for the current one),
      // however long ago the due date was. A task due last month that is still open is delayed now.
      const cutoff = range.end < today ? addDays(startOfDay(range.end), 1) : today;
      const overdueOpen = tasks.filter((t) => {
        const due = parseDate(t.dueDate);
        return t.status !== 'done' && !!due && due < cutoff;
      });
      const projectsDone = projects.filter((p) => p.status === 'completed' && inInterval(p.completedAt ?? p.endDate, range));
      const hours = hoursIn(timeEntries, range);
      const datedCompleted = completed.filter((t) => !!parseDate(t.dueDate));
      const onTime = datedCompleted.length ? Math.round(((datedCompleted.length - late.length) / datedCompleted.length) * 100) : null;
      const delivered = sum(completed.map((t) => t.estimatedHours));
      return { completed, late, overdueOpen, projectsDone, hours, onTime, delivered };
    };
    return { now: compute(iv), prev: compute(prevIv) };
  }, [tasks, projects, timeEntries, iv.start.getTime(), prevIv.start.getTime()]);

  const delayed: Task[] = [...r.now.late, ...r.now.overdueOpen];
  const buckets =
    period === 'week'
      ? dailyHours([], iv).map((d) => ({ label: d.label, start: startOfDay(d.date), end: new Date(startOfDay(d.date).getTime() + 86_399_999) }))
      : eachWeekOfInterval(iv, { weekStartsOn }).map((w) => ({
          label: format(w, 'd MMM'),
          start: w < iv.start ? iv.start : w,
          end: endOfWeek(w, { weekStartsOn }) > iv.end ? iv.end : endOfWeek(w, { weekStartsOn }),
        }));
  const completedSeries = buckets.map((b) => r.now.completed.filter((t) => inInterval(t.completedAt, b)).length);
  const hoursSeries = buckets.map((b) => round(hoursIn(timeEntries, b), 1));
  const entryHome = useMemo(() => entryHomes(projects, goals, tasks), [projects, goals, tasks]);
  const byProject = timeByProject(timeEntries, projects, iv, entryHome);
  const variance = plannedVsActual(projects, tasks).filter((x) => x.project.status !== 'cancelled');
  const portfolioHealth = useMemo(() => computePortfolioHealth(projects, tasks, timeEntries, progress), [projects, tasks, timeEntries, progress]);
  const days = differenceInCalendarDays(iv.end, iv.start) + 1;

  const exportMarkdown = () => {
    const lines = [
      `# ${TITLES[period]}: ${label(period, iv)}`,
      '',
      '## Summary',
      `- Tasks completed: **${r.now.completed.length}** (previous: ${r.prev.completed.length})`,
      `- Projects completed: **${r.now.projectsDone.length}**`,
      `- On-time rate: **${r.now.onTime == null ? '—' : `${r.now.onTime}%`}**`,
      `- Time tracked: **${formatHours(r.now.hours)}** (${formatHours(r.now.hours / days)} per day)`,
      `- Estimated hours delivered: **${formatHours(r.now.delivered)}**`,
      `- Delayed items: **${delayed.length}**`,
      '',
      '## Portfolio Health (RAG)',
      ...(portfolioHealth.length
        ? portfolioHealth.map((h) => `- **${h.project.name}** — ${RAG_META[h.rag].label} (${h.progress}% done, ${h.overdueTasks} overdue) · ${h.reasons.join('; ') || 'On schedule'}`)
        : ['- No active projects']),
      '',
      '## Projects completed',
      ...(r.now.projectsDone.length ? r.now.projectsDone.map((p) => `- ${p.name}`) : ['- None']),
      '',
      '## Tasks completed',
      ...(r.now.completed.length ? r.now.completed.map((t) => `- [x] ${t.title}${homeOf(t) ? ` (${homeOf(t)!.label})` : ''}`) : ['- None']),
      '',
      '## Delayed items',
      ...(delayed.length ? delayed.map((t) => `- ${t.title}: due ${formatDate(t.dueDate)}${t.status === 'done' ? `, completed ${formatDate(t.completedAt)}` : ', still open'}`) : ['- None']),
      '',
      '## Time by project',
      ...byProject.map((p) => `- ${p.label}: ${formatHours(p.hours)}`),
    ];
    downloadFile(`sundial-${period}-review-${format(iv.start, 'yyyy-MM-dd')}.md`, lines.join('\n'), 'text/markdown');
  };

  const kpis = [
    { label: 'Tasks completed', value: r.now.completed.length, delta: <Delta now={r.now.completed.length} prev={r.prev.completed.length} /> },
    { label: 'Projects completed', value: r.now.projectsDone.length, delta: <Delta now={r.now.projectsDone.length} prev={r.prev.projectsDone.length} /> },
    {
      label: 'On-time rate',
      value: r.now.onTime == null ? '—' : `${r.now.onTime}%`,
      delta: r.now.onTime != null && r.prev.onTime != null ? <Delta now={r.now.onTime} prev={r.prev.onTime} suffix="pp" /> : <span className="text-[0.7rem] text-muted-foreground">no dated tasks</span>,
    },
    { label: 'Time tracked', value: formatHours(r.now.hours), delta: <Delta now={round(r.now.hours, 1)} prev={round(r.prev.hours, 1)} suffix="h" /> },
    { label: 'Hours delivered', value: formatHours(r.now.delivered), delta: <Delta now={round(r.now.delivered, 1)} prev={round(r.prev.delivered, 1)} suffix="h" /> },
    { label: 'Delayed items', value: delayed.length, delta: <Delta now={delayed.length} prev={r.prev.late.length + r.prev.overdueOpen.length} invert /> },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight">{TITLES[period]}</h2>
          <p className="text-[0.8rem] text-muted-foreground">{label(period, iv)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 no-print">
            <Segmented
              value={period}
              onChange={(p) => {
                setPeriod(p);
                setAnchor(new Date());
              }}
              options={[
                { value: 'week', label: 'Week' },
                { value: 'month', label: 'Month' },
                { value: 'quarter', label: 'Quarter' },
              ]}
            />
            <div className="flex">
              <Button variant="outline" size="icon" className="rounded-r-none" onClick={() => setAnchor((a) => shift(period, a, -1))} aria-label="Previous period">
                <ChevronLeft />
              </Button>
              <Button variant="outline" className="rounded-none border-x-0" onClick={() => setAnchor(new Date())}>
                Current
              </Button>
              <Button variant="outline" size="icon" className="rounded-l-none" onClick={() => setAnchor((a) => shift(period, a, 1))} aria-label="Next period">
                <ChevronRight />
              </Button>
            </div>
            <Button variant="outline" onClick={exportMarkdown}>
              <Download /> Markdown
            </Button>
            <Button variant="outline" onClick={() => void printPage()}>
              <Printer /> Print
            </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {kpis.map((k) => (
          <Card key={k.label} className="p-4">
            <p className="text-[0.72rem] font-medium text-muted-foreground">{k.label}</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums tracking-tight">{k.value}</p>
            <div className="mt-1">{k.delta}</div>
          </Card>
        ))}
      </div>

      <div className="grid gap-3 lg:grid-cols-[1.5fr_1fr]">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Trend</CardTitle>
              <CardDescription data-guide>Tasks completed and hours tracked per {period === 'week' ? 'day' : 'week'}</CardDescription>
            </div>
            <ChartLegend items={[{ label: 'Tasks completed', color: SERIES[0] }, { label: 'Hours tracked', color: SERIES[1] }]} />
          </CardHeader>
          <CardContent className="h-64">
            <Bar
              data={{
                labels: buckets.map((b) => b.label),
                datasets: [
                  { label: 'Tasks completed', data: completedSeries, backgroundColor: SERIES[0], borderRadius: 4, maxBarThickness: 26, yAxisID: 'y' },
                  { label: 'Hours tracked', data: hoursSeries, backgroundColor: `${SERIES[1]}aa`, borderRadius: 4, maxBarThickness: 26, yAxisID: 'y1' },
                ],
              }}
              options={baseOptions<'bar'>(theme, { scales: { y1: { position: 'right', grid: { display: false }, border: { display: false }, beginAtZero: true, ticks: { color: theme.text } } } })}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-1.5">
                <Clock className="size-3.5" /> Time by project
              </CardTitle>
              <CardDescription>{formatHours(r.now.hours)} tracked this period</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {byProject.length === 0 && <p className="py-6 text-center text-xs text-muted-foreground">No time tracked in this period.</p>}
            {byProject.slice(0, 8).map((p) => (
              <div key={p.id}>
                <div className="mb-1 flex justify-between text-xs">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <ProjectDot color={p.color} />
                    <span className="truncate">{p.label}</span>
                  </span>
                  <span className="tabular-nums text-muted-foreground">{formatHours(p.hours)}</span>
                </div>
                <div className="h-1.5 rounded-full bg-muted">
                  <div className="h-full rounded-full" style={{ width: `${(p.hours / Math.max(...byProject.map((x) => x.hours))) * 100}%`, background: p.color }} />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Completed</CardTitle>
              <CardDescription>
                {r.now.completed.length} tasks · {r.now.projectsDone.length} projects
              </CardDescription>
            </div>
            <Button variant="ghost" size="sm" className="no-print" onClick={() => navigate('tasks', null, { layout: 'completed' })}>
              Any dates, or Excel <ChevronRight />
            </Button>
          </CardHeader>
          <div className="max-h-80 divide-y overflow-y-auto border-t">
            {r.now.projectsDone.map((p) => (
              <div key={p.id} className="flex items-center gap-2 bg-emerald-500/5 px-4 py-2 text-[0.8rem] font-medium">
                <ProjectDot color={p.color} /> Project completed: {p.name}
              </div>
            ))}
            {r.now.completed.length === 0 && <p className="px-4 py-6 text-center text-xs text-muted-foreground">Nothing completed in this period.</p>}
            {[...r.now.completed]
              .sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''))
              .map((t) => (
                <button key={t.id} onClick={() => openTask(t.id)} className="flex w-full items-center gap-2 px-4 py-2 text-left text-[0.8rem] hover:bg-accent/40 cursor-pointer">
                  <ProjectDot color={homeOf(t)?.color} />
                  <span className="flex-1 truncate">{t.title}</span>
                  <span className="text-xs text-muted-foreground">{formatDate(t.completedAt, 'EEE d MMM')}</span>
                </button>
              ))}
          </div>
        </Card>
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Delayed items</CardTitle>
              <CardDescription data-guide>Finished late, or overdue and still open</CardDescription>
            </div>
          </CardHeader>
          <div className="max-h-80 divide-y overflow-y-auto border-t">
            {delayed.length === 0 && <p className="px-4 py-6 text-center text-xs text-muted-foreground">Nothing finished late or overdue.</p>}
            {delayed.map((t) => {
              const lateBy = t.status === 'done' ? differenceInCalendarDays(parseDate(t.completedAt)!, parseDate(t.dueDate)!) : null;
              return (
                <button key={t.id} onClick={() => openTask(t.id)} className="flex w-full items-center gap-2 px-4 py-2 text-left text-[0.8rem] hover:bg-accent/40 cursor-pointer">
                  <ProjectDot color={homeOf(t)?.color} />
                  <span className="flex-1 truncate">{t.title}</span>
                  {lateBy !== null ? <span className="text-xs text-amber-600 dark:text-amber-400">{lateBy}d late</span> : <DueLabel task={t} className="text-xs" />}
                </button>
              );
            })}
          </div>
        </Card>
      </div>

      {portfolioHealth.length > 0 && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Portfolio health (RAG)</CardTitle>
              <CardDescription data-guide>Active projects scored by overdue tasks, slipped dates and schedule variance</CardDescription>
            </div>
          </CardHeader>
          <div className="overflow-x-auto border-t">
            <table className="w-full min-w-[600px] text-[0.8rem]">
              <thead className="bg-muted/40 text-left text-[0.7rem] text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 font-medium">Project</th>
                  <th className="px-3 py-2 font-medium">Health</th>
                  <th className="px-3 py-2 text-right font-medium">Progress</th>
                  <th className="px-3 py-2 text-right font-medium">Overdue</th>
                  <th className="px-4 py-2 font-medium">Signal</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {portfolioHealth.map((h) => (
                  <tr key={h.project.id} className="hover:bg-accent/40 cursor-pointer" onClick={() => navigate('projects', h.project.id)}>
                    <td className="px-4 py-2">
                      <span className="flex items-center gap-2 font-medium">
                        <ProjectDot color={h.project.color} /> {h.project.name}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      <span className={cn('inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[0.7rem] font-medium', RAG_META[h.rag].badge)}>
                        <span className={cn('size-1.5 rounded-full', RAG_META[h.rag].dot)} />
                        {RAG_META[h.rag].label}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{h.progress}%</td>
                    <td className={cn('px-3 py-2 text-right tabular-nums', h.overdueTasks > 0 && 'font-semibold text-red-600 dark:text-red-400')}>{h.overdueTasks}</td>
                    <td className="px-4 py-2 text-[0.74rem] text-muted-foreground">{h.reasons.join(' · ') || 'On schedule'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Planned vs actual hours</CardTitle>
            <CardDescription data-guide>Variance by project (all time)</CardDescription>
          </div>
        </CardHeader>
        <div className="overflow-x-auto border-t">
          <table className="w-full min-w-[560px] text-[0.8rem]">
            <thead className="bg-muted/40 text-left text-[0.7rem] text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Project</th>
                <th className="px-3 py-2 text-right font-medium">Planned</th>
                <th className="px-3 py-2 text-right font-medium">Actual</th>
                <th className="px-3 py-2 text-right font-medium">Variance</th>
                <th className="w-48 px-4 py-2 font-medium">Burn</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {variance.map((v) => (
                <tr key={v.project.id}>
                  <td className="px-4 py-2">
                    <span className="flex items-center gap-2">
                      <ProjectDot color={v.project.color} /> {v.project.name}
                    </span>
                  </td>
                  <td className="px-3 text-right tabular-nums">{formatHours(v.planned)}</td>
                  <td className="px-3 text-right tabular-nums">{formatHours(v.actual)}</td>
                  <td className={cn('px-3 text-right font-medium tabular-nums', v.variance > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400')}>
                    {v.variance > 0 ? '+' : v.variance < 0 ? '−' : ''}
                    {formatHours(Math.abs(v.variance))}
                  </td>
                  <td className="px-4">
                    <div className="h-1.5 rounded-full bg-muted">
                      <div className={cn('h-full rounded-full', v.actual > v.planned ? 'bg-red-500' : 'bg-primary')} style={{ width: `${Math.min(100, (v.actual / Math.max(0.01, v.planned)) * 100)}%` }} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <TimeReports />
    </div>
  );
}

/** Daily / weekly / monthly time report. */
function TimeReports() {
  const { timeEntries, projects, goals, tasks } = useWorkspace();
  const weekStartsOn = useSettings((s) => s.weekStartsOn);
  const theme = useChartTheme();
  const [mode, setMode] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const today = new Date();
  const buckets =
    mode === 'daily'
      ? dailyHours([], { start: addWeeks(startOfDay(today), -2), end: today }).map((d) => ({ label: d.label, start: startOfDay(d.date), end: new Date(startOfDay(d.date).getTime() + 86_399_999) }))
      : mode === 'weekly'
        ? Array.from({ length: 12 }, (_, i) => periodInterval('week', addWeeks(today, i - 11), weekStartsOn)).map((w) => ({ ...w, label: format(w.start, 'd MMM') }))
        : Array.from({ length: 12 }, (_, i) => periodInterval('month', addMonths(today, i - 11))).map((m) => ({ ...m, label: format(m.start, 'MMM yy') }));
  const entryHome = useMemo(() => entryHomes(projects, goals, tasks), [projects, goals, tasks]);
  const top = timeByProject(timeEntries, projects, undefined, entryHome).slice(0, 6);
  const datasets = top.map((p) => ({
    label: p.label,
    data: buckets.map((b) => round(sum(timeEntries.filter((e) => inInterval(e.start, b) && homeKey(entryHome(e)) === p.id).map((e) => e.minutes)) / 60, 2)),
    backgroundColor: p.color,
    borderRadius: 3,
    maxBarThickness: 28,
    stack: 'h',
  }));
  const totals = buckets.map((b) => hoursIn(timeEntries, b));
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Time tracking report</CardTitle>
          <CardDescription>
            {format(buckets[0].start, 'd MMM yyyy')} – {format(buckets[buckets.length - 1].end, 'd MMM yyyy')} ({mode === 'daily' ? 'last 15 days' : mode === 'weekly' ? 'last 12 weeks' : 'last 12 months'}) · Total {formatHours(sum(totals))} · average {formatHours(sum(totals) / buckets.length)} per {mode === 'daily' ? 'day' : mode === 'weekly' ? 'week' : 'month'}
          </CardDescription>
        </div>
        <Segmented
          size="sm"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'daily', label: 'Daily' },
            { value: 'weekly', label: 'Weekly' },
            { value: 'monthly', label: 'Monthly' },
          ]}
        />
      </CardHeader>
      <CardContent>
        <div className="h-64">
          <Bar data={{ labels: buckets.map((b) => b.label), datasets }} options={baseOptions<'bar'>(theme, { scales: { x: { stacked: true }, y: { stacked: true } } })} />
        </div>
        <div className="mt-3">
          <ChartLegend items={top.map((p) => ({ label: p.label, color: p.color }))} />
        </div>
      </CardContent>
    </Card>
  );
}
