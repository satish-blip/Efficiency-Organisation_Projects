import { useMemo, useState } from 'react';
import { addDays, endOfMonth, endOfQuarter, endOfYear, startOfDay, startOfMonth, startOfQuarter, startOfYear } from 'date-fns';
import { CalendarRange, CircleDot, Folder, GanttChartSquare, Search, Target, X } from 'lucide-react';
import { Segmented } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect } from '@/components/ui/input';
import { PageHeader } from '@/components/common/PageHeader';
import { MultiSelect } from '@/components/common/MultiSelect';
import { ProjectDot } from '@/components/common/badges';
import { GanttChart } from './GanttChart';
import { useWorkspace } from '@/hooks/useData';
import { usePersistentState } from '@/hooks/usePersistentState';
import { TASK_STATUS_META } from '@/lib/constants';
import { toISODate } from '@/lib/utils';
import { TASK_STATUSES, type TaskStatus } from '@/types/models';

type TimeWindow = 'all' | 'month' | 'quarter' | 'year' | 'next90' | 'custom';

function windowBounds(win: TimeWindow, customFrom: string, customTo: string): [string | null, string | null] {
  const today = startOfDay(new Date());
  if (win === 'month') return [toISODate(startOfMonth(today)), toISODate(endOfMonth(today))];
  if (win === 'quarter') return [toISODate(startOfQuarter(today)), toISODate(endOfQuarter(today))];
  if (win === 'year') return [toISODate(startOfYear(today)), toISODate(endOfYear(today))];
  if (win === 'next90') return [toISODate(today), toISODate(addDays(today, 90))];
  if (win === 'custom') return [customFrom || null, customTo || null];
  return [null, null];
}

export function TimelinePage() {
  const { tasks, projects, goals } = useWorkspace();
  const [search, setSearch] = useState('');
  const [goalIds, setGoalIds] = usePersistentState<string[]>('timeline-goals', []);
  const [projectIds, setProjectIds] = usePersistentState<string[]>('timeline-projects', []);
  const [statuses, setStatuses] = usePersistentState<TaskStatus[]>('timeline-statuses', []);
  const [timeWindow, setTimeWindow] = usePersistentState<TimeWindow>('timeline-window', 'all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [show, setShow] = usePersistentState<'both' | 'projects'>('timeline-show', 'both');

  const goalProjectIds = useMemo(() => {
    if (!goalIds.length) return null;
    const set = new Set<string>();
    for (const g of goals) {
      if (goalIds.includes(g.id)) g.projectIds.forEach((pid) => set.add(pid));
    }
    return set;
  }, [goals, goalIds]);

  const [winFrom, winTo] = useMemo(() => windowBounds(timeWindow, customFrom, customTo), [timeWindow, customFrom, customTo]);
  const overlapsWindow = (start: string | null | undefined, end: string | null | undefined) => {
    if (!winFrom && !winTo) return true;
    const s = start ?? end;
    const e = end ?? start;
    if (!s && !e) return false;
    if (winFrom && e && e < winFrom) return false;
    if (winTo && s && s > winTo) return false;
    return true;
  };

  const q = search.trim().toLowerCase();

  const visibleProjects = useMemo(
    () =>
      projects.filter((p) => {
        if (projectIds.length && !projectIds.includes(p.id)) return false;
        if (goalProjectIds && !goalProjectIds.has(p.id)) return false;
        if (q && !p.name.toLowerCase().includes(q) && !tasks.some((t) => t.projectId === p.id && t.title.toLowerCase().includes(q))) return false;
        if ((winFrom || winTo) && !overlapsWindow(p.startDate, p.endDate) && !tasks.some((t) => t.projectId === p.id && overlapsWindow(t.startDate, t.dueDate))) return false;
        return true;
      }),
    [projects, projectIds, goalProjectIds, q, tasks, winFrom, winTo],
  );

  const visibleGoals = useMemo(
    () =>
      goals.filter((g) => {
        if (goalIds.length && !goalIds.includes(g.id)) return false;
        if (!goalIds.length && projectIds.length && !g.projectIds.some((pid) => projectIds.includes(pid))) return false;
        if (q && !`${g.title} ${g.description}`.toLowerCase().includes(q) && !tasks.some((t) => t.goalId === g.id && t.title.toLowerCase().includes(q))) return false;
        if (winFrom || winTo) {
          if (g.ongoing) {
            const start = g.startDate ?? g.createdAt?.slice(0, 10) ?? toISODate(new Date());
            if (winTo && start > winTo) return false;
          } else if (!overlapsWindow(g.startDate ?? g.createdAt?.slice(0, 10), g.targetDate) && !tasks.some((t) => t.goalId === g.id && overlapsWindow(t.startDate, t.dueDate))) {
            return false;
          }
        }
        return true;
      }),
    [goals, goalIds, projectIds, q, tasks, winFrom, winTo],
  );

  const visible = useMemo(
    () =>
      tasks.filter((t) => {
        if (projectIds.length && !projectIds.includes(t.projectId ?? 'none')) return false;
        if (goalIds.length) {
          const inGoal = (t.goalId && goalIds.includes(t.goalId)) || (t.projectId && goalProjectIds?.has(t.projectId));
          if (!inGoal) return false;
        }
        if (statuses.length && !statuses.includes(t.status)) return false;
        if (q && !`${t.title} ${t.description} ${t.tags.join(' ')}`.toLowerCase().includes(q)) return false;
        if (!overlapsWindow(t.startDate, t.dueDate)) return false;
        return true;
      }),
    [tasks, projectIds, goalIds, goalProjectIds, statuses, q, winFrom, winTo],
  );

  const activeFilters = (search.trim() ? 1 : 0) + (goalIds.length ? 1 : 0) + (projectIds.length ? 1 : 0) + (statuses.length ? 1 : 0) + (timeWindow !== 'all' ? 1 : 0);

  return (
    <div>
      <PageHeader icon={<GanttChartSquare />} title="Timeline" description="Gantt view of your goals, projects, tasks, milestones and dependencies" />
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        <Segmented
          value={show}
          onChange={setShow}
          options={[
            { value: 'both', label: 'Projects and tasks' },
            { value: 'projects', label: 'Projects only' },
          ]}
        />
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter tasks or projects…" className="h-7 w-44 pl-7 text-xs" aria-label="Filter timeline" />
        </div>
        {goals.length > 0 && (
          <MultiSelect
            label="Goals"
            icon={<Target />}
            options={goals.map((g) => ({ value: g.id, label: <span className="inline-flex items-center gap-2"><ProjectDot color={g.color} />{g.title}</span> }))}
            selected={goalIds}
            onChange={setGoalIds}
          />
        )}
        <MultiSelect
          label="Projects"
          icon={<Folder />}
          options={projects.map((p) => ({ value: p.id, label: <span className="inline-flex items-center gap-2"><ProjectDot color={p.color} />{p.name}</span> }))}
          selected={projectIds}
          onChange={setProjectIds}
        />
        <MultiSelect label="Status" icon={<CircleDot />} options={TASK_STATUSES.map((s) => ({ value: s, label: TASK_STATUS_META[s].label }))} selected={statuses} onChange={setStatuses} />
        <div className="inline-flex items-center gap-1">
          <CalendarRange className="size-3.5 text-muted-foreground" />
          <NativeSelect
            aria-label="Time period"
            className="h-7 w-32 text-xs"
            value={timeWindow}
            onChange={setTimeWindow}
            options={[
              { value: 'all', label: 'All dates' },
              { value: 'month', label: 'This month' },
              { value: 'quarter', label: 'This quarter' },
              { value: 'year', label: 'This year' },
              { value: 'next90', label: 'Next 90 days' },
              { value: 'custom', label: 'Custom range' },
            ]}
          />
        </div>
        {timeWindow === 'custom' && (
          <div className="flex items-center gap-1 text-xs">
            <Input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} className="h-7 w-32 text-xs" aria-label="From date" />
            <span className="text-muted-foreground">–</span>
            <Input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} className="h-7 w-32 text-xs" aria-label="To date" />
          </div>
        )}
        {activeFilters > 0 && (
          <Button
            variant="ghost"
            size="sm"
            className="h-7"
            onClick={() => {
              setSearch('');
              setGoalIds([]);
              setProjectIds([]);
              setStatuses([]);
              setTimeWindow('all');
              setCustomFrom('');
              setCustomTo('');
            }}
          >
            <X /> Clear {activeFilters}
          </Button>
        )}
      </div>
      <GanttChart tasks={visible} groupByProject projects={visibleProjects} goals={visibleGoals} projectsOnly={show === 'projects'} />
    </div>
  );
}
