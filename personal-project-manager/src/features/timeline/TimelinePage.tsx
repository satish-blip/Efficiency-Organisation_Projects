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
import { workScope } from '@/lib/filters';
import { homeKey } from '@/lib/taskHome';
import { parseDate, toISODate } from '@/lib/utils';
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
  const { tasks, projects, goals, homeOf } = useWorkspace();
  const [search, setSearch] = useState('');
  const [goalIds, setGoalIds] = usePersistentState<string[]>('timeline-goals', []);
  const [projectIds, setProjectIds] = usePersistentState<string[]>('timeline-projects', []);
  const [statuses, setStatuses] = usePersistentState<TaskStatus[]>('timeline-statuses', []);
  const [timeWindow, setTimeWindow] = usePersistentState<TimeWindow>('timeline-window', 'all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [show, setShow] = usePersistentState<'both' | 'projects'>('timeline-show', 'both');

  const scope = useMemo(() => workScope(goalIds, projectIds, goals, projects), [goalIds, projectIds, goals, projects]);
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

  // One pass over the tasks. A name match on a project or goal keeps all of its tasks.
  const { visible, visibleProjects, visibleGoals } = useMemo(() => {
    const named = (text: string) => !q || text.toLowerCase().includes(q);
    const hits = new Set([
      ...projects.filter((p) => named(p.name)).map((p) => `project:${p.id}`),
      ...goals.filter((g) => named(`${g.title} ${g.description}`)).map((g) => `goal:${g.id}`),
    ]);
    // Projects and goals that have something to show, or whose own name and dates match.
    const homes = new Set<string>();
    const shown = tasks.filter((t) => {
      if (!scope.task(t)) return false;
      if (statuses.length && !statuses.includes(t.status)) return false;
      const home = homeKey(homeOf(t));
      if (!hits.has(home) && !named(`${t.title} ${t.description} ${t.tags.join(' ')}`)) return false;
      if (!overlapsWindow(t.startDate, t.dueDate)) return false;
      homes.add(home);
      return true;
    });
    return {
      visible: shown,
      visibleProjects: projects.filter((p) => {
        if (!scope.project(p)) return false;
        const key = `project:${p.id}`;
        return homes.has(key) || (hits.has(key) && overlapsWindow(p.startDate, p.endDate));
      }),
      visibleGoals: goals.filter((g) => {
        if (!scope.goal(g)) return false;
        const key = `goal:${g.id}`;
        if (homes.has(key)) return true;
        if (!hits.has(key)) return false;
        const start = g.startDate ?? toISODate(parseDate(g.createdAt) ?? new Date());
        // An ongoing goal has no end, so any window after its start shows it.
        return g.ongoing ? !winTo || start <= winTo : overlapsWindow(g.targetDate && start > g.targetDate ? g.targetDate : start, g.targetDate ?? start);
      }),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, projects, goals, homeOf, scope, statuses, q, winFrom, winTo]);

  const activeFilters = (search.trim() ? 1 : 0) + (scope.goalIds.length ? 1 : 0) + (scope.projectIds.length ? 1 : 0) + (statuses.length ? 1 : 0) + (timeWindow !== 'all' ? 1 : 0);

  return (
    <div>
      <PageHeader icon={<GanttChartSquare />} title="Timeline" description="Gantt view of your goals, projects, tasks, milestones and dependencies" />
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        <Segmented
          value={show}
          onChange={setShow}
          options={[
            { value: 'both', label: 'With tasks' },
            { value: 'projects', label: 'Goals and projects only' },
          ]}
        />
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter by any name…" className="h-7 w-44 pl-7 text-xs" aria-label="Filter timeline" />
        </div>
        {goals.length > 0 && (
          <MultiSelect
            label="Goals"
            icon={<Target />}
            options={goals.map((g) => ({ value: g.id, label: <span className="inline-flex items-center gap-2"><ProjectDot color={g.color} />{g.title}</span> }))}
            selected={scope.goalIds}
            onChange={setGoalIds}
          />
        )}
        <MultiSelect
          label="Projects"
          icon={<Folder />}
          options={[...projects.map((p) => ({ value: p.id, label: <span className="inline-flex items-center gap-2"><ProjectDot color={p.color} />{p.name}</span> })), { value: 'none', label: 'No project (goal tasks and loose tasks)' }]}
          selected={scope.projectIds}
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
