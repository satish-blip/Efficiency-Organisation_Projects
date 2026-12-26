import { useEffect, useMemo, useRef, useState } from 'react';
import { addDays, addYears, differenceInCalendarDays, eachDayOfInterval, eachMonthOfInterval, eachQuarterOfInterval, eachWeekOfInterval, eachYearOfInterval, endOfMonth, endOfQuarter, endOfYear, format, max as maxDate, min as minDate, startOfDay, startOfMonth } from 'date-fns';
import { ChevronDown, ChevronRight, Crosshair, GitBranch, Route, ZoomIn, ZoomOut } from 'lucide-react';
import { Segmented } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/checkbox';
import { Tooltip } from '@/components/ui/tooltip';
import { EmptyState } from '@/components/ui/empty';
import { FullscreenWrap } from '@/components/common/FullscreenWrap';
import { useWorkspace } from '@/hooks/useData';
import { usePersistentState } from '@/hooks/usePersistentState';
import { announceMove, moveProject, saveGoal, updateProject, updateTask } from '@/db/repository';
import { openTask } from '@/store/ui';
import { navigate } from '@/hooks/useRoute';
import { criticalPath } from '@/lib/criticalPath';
import { goalProgressMap } from '@/lib/metrics';
import { groupHistory } from '@/store/history';
import { useSettings } from '@/store/settings';
import { resolveTaskColor, TASK_STATUS_META } from '@/lib/constants';
import { useFillHeight } from '@/lib/fillHeight';
import { cn, parseDate, pluralize, toISODate } from '@/lib/utils';
import { addProjectDependency, addTaskDependency } from '@/lib/dropActions';
import { homeKey, taskHome } from '@/lib/taskHome';
import type { Goal, Project, Task } from '@/types/models';

export type Zoom = 'day' | 'week' | 'month' | 'quarter' | 'year';
const ZOOM_ORDER: Zoom[] = ['year', 'quarter', 'month', 'week', 'day'];
const PX_PER_DAY: Record<Zoom, number> = { day: 34, week: 13, month: 4.2, quarter: 1.6, year: 0.55 };
const ROW = 34;
const HEADER = 52;
const BOTTOM_PAD = 28;
const LEFT = 280;

interface Row {
  kind: 'project' | 'task';
  id: string;
  label: string;
  color: string;
  start: Date | null;
  end: Date | null;
  task?: Task;
  project?: Project;
  /** A goal's own tasks (no project) are grouped under the goal. */
  goal?: Goal;
  /** An ongoing goal: the bar fades out instead of ending. */
  ongoing?: boolean;
  depth: number;
}

/**
 * Microsoft Project style Gantt chart: tasks, milestones (diamonds), finish-to-start dependency
 * arrows, critical-path highlighting, a today marker and drag-to-reschedule (move or resize).
 */
export function GanttChart({
  tasks,
  groupByProject = false,
  projects: projectRows,
  goals: goalRows,
  projectsOnly = false,
}: {
  tasks: Task[];
  groupByProject?: boolean;
  /** Projects to show as summary rows even when none of their tasks has dates (grouped mode). */
  projects?: Project[];
  /** Goals to show as summary rows even when they have no tasks or no scheduled tasks. */
  goals?: Goal[];
  /** Show only the project summary bars, not their tasks. */
  projectsOnly?: boolean;
}) {
  const { projectById, goalById, progress, goals, projects: allProjects, tasks: allTasks } = useWorkspace();
  const goalPct = useMemo(() => goalProgressMap(goals, allProjects, progress, allTasks), [goals, allProjects, progress, allTasks]);
  const pctOf = (r: Row) => (r.goal ? goalPct.get(r.goal.id) : progress.get(r.id)) ?? 0;
  const weekStartsOn = useSettings((x) => x.weekStartsOn);
  const horizonYears = useSettings((x) => x.timelineHorizonYears) || 2;
  const [zoom, setZoom] = usePersistentState<Zoom>('gantt-zoom', 'week');
  const [showDeps, setShowDeps] = usePersistentState('gantt-deps', true);
  const advanced = useSettings((x) => x.advanced);
  const [criticalPref, setShowCritical] = usePersistentState('gantt-critical', true);
  // Critical path is an Advanced planning tool: off (and its switch hidden) unless that is on.
  const showCritical = advanced && criticalPref;
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [drag, setDrag] = useState<{ id: string; mode: 'move' | 'resize' | 'start'; originX: number; delta: number; project?: boolean; goal?: boolean } | null>(null);
  /** Dragging from a bar's link dot to another bar makes the second come after the first. */
  const [link, setLink] = useState<{ id: string; project: boolean; x0: number; y0: number; x1: number; y1: number } | null>(null);
  const startLink = (e: React.PointerEvent, id: string, project: boolean) => {
    e.stopPropagation();
    e.preventDefault(); // no text selection while drawing the link
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setLink({ id, project, x0: r.left + r.width / 2, y0: r.top + r.height / 2, x1: e.clientX, y1: e.clientY });
  };
  const moveLink = (e: React.PointerEvent) => link && setLink({ ...link, x1: e.clientX, y1: e.clientY });
  const endLink = async (e: React.PointerEvent) => {
    if (!link) return;
    const l = link;
    setLink(null);
    const el = document.elementsFromPoint(e.clientX, e.clientY).find((n) => (n as HTMLElement).dataset?.ganttId) as HTMLElement | undefined;
    if (!el) return;
    const target = el.dataset.ganttId!;
    const targetIsProject = el.dataset.ganttKind === 'project';
    if (targetIsProject !== l.project || target === l.id) return;
    if (l.project) await addProjectDependency(target, l.id);
    else await addTaskDependency(target, l.id);
  };
  const scrollRef = useRef<HTMLDivElement>(null);
  const fillChart = useFillHeight((el) => (scrollRef.current = el));
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportH, setViewportH] = useState(600);
  const [viewportW, setViewportW] = useState(0);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => {
      setViewportH(el.clientHeight || 600);
      setViewportW(el.clientWidth);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const scheduled = useMemo(() => tasks.filter((t) => t.dueDate || t.startDate), [tasks]);
  // Open work without a date still gets a row under its goal or project, so nothing seems to be lost.
  const undated = useMemo(() => tasks.filter((t) => !t.dueDate && !t.startDate && t.status !== 'done').sort((a, b) => a.title.localeCompare(b.title)), [tasks]);
  const hidden = tasks.length - scheduled.length - undated.length;
  // Critical path per project, over remaining (open) work.
  const critical = useMemo(() => {
    const out = new Set<string>();
    if (!showCritical) return out;
    const byProject = new Map<string, Task[]>();
    for (const t of scheduled) {
      if (t.status === 'done') continue;
      const key = homeKey(taskHome(t, projectById, goalById));
      const list = byProject.get(key);
      if (list) list.push(t);
      else byProject.set(key, [t]);
    }
    byProject.forEach((list) => criticalPath(list).forEach((id) => out.add(id)));
    return out;
  }, [scheduled, showCritical, projectById, goalById]);

  const span = (t: Task): [Date, Date] => {
    const due = parseDate(t.dueDate) ?? parseDate(t.startDate)!;
    const start = parseDate(t.startDate) ?? due;
    return [start <= due ? start : due, due];
  };

  const rows: Row[] = useMemo(() => {
    const sorted = [...scheduled].sort((a, b) => span(a)[0].getTime() - span(b)[0].getTime() || a.title.localeCompare(b.title));
    const taskRow = (t: Task, depth: number): Row => {
      const [s, e] = t.dueDate || t.startDate ? span(t) : [null, null];
      return { kind: 'task', id: t.id, label: t.title, color: resolveTaskColor(t, projectById, goalById), start: s, end: e, task: t, depth };
    };
    if (!groupByProject) return [...sorted, ...undated].map((t) => taskRow(t, 0));
    const out: Row[] = [];
    const groups = new Map<string, Task[]>();
    // Every requested project and goal gets a row, even before any of its tasks has a date.
    (projectRows ?? []).forEach((p) => groups.set(p.id, []));
    (goalRows ?? []).forEach((g) => {
      const key = `goal:${g.id}`;
      if (!groups.has(key)) groups.set(key, []);
    });
    for (const t of [...sorted, ...undated]) {
      const home = taskHome(t, projectById, goalById);
      const key = !home ? 'none' : home.kind === 'goal' ? `goal:${home.id}` : home.id;
      const list = groups.get(key);
      if (list) list.push(t);
      else groups.set(key, [t]);
    }
    const todayDate = startOfDay(new Date());
    const summary = Array.from(groups.entries()).map(([pid, list]) => {
      const dated = list.filter((t) => t.dueDate || t.startDate);
      const goal = pid.startsWith('goal:') ? goalById.get(pid.slice(5)) : undefined;
      if (goal) {
        const starts = dated.map((t) => span(t)[0]);
        const ends = dated.map((t) => span(t)[1]);
        // No start date set: from its first task or the day it was made, whichever came first.
        const target = parseDate(goal.targetDate);
        const start = parseDate(goal.startDate) ?? minDate([...starts, startOfDay(parseDate(goal.createdAt) ?? todayDate), ...(target ? [target] : [])]);
        // An ongoing goal runs on past today and its last task; its bar fades out there.
        const end = goal.ongoing
          ? addDays(maxDate([...ends, todayDate, ...(start ? [start] : [])]), 90)
          : target ?? (ends.length ? maxDate(ends) : null);
        const row: Row = { kind: 'project', id: pid, label: goal.ongoing ? `${goal.title} · ongoing` : goal.title, color: goal.color, start: end ? start : null, end: end && end < start ? start : end, goal, ongoing: !!goal.ongoing, depth: 0 };
        return { row, list };
      }
      const p = projectById.get(pid);
      const starts = dated.map((t) => span(t)[0]);
      const ends = dated.map((t) => span(t)[1]);
      const ps = parseDate(p?.startDate);
      const pe = parseDate(p?.endDate);
      const start = ps ?? (starts.length ? minDate(starts) : pe);
      const end = pe ?? (ends.length ? maxDate(ends) : ps);
      const row: Row = { kind: 'project', id: pid, label: p?.name ?? 'Unattached', color: p?.color ?? '#8b8d98', start, end: start && end && end < start ? start : end, project: p, depth: 0 };
      return { row, list };
    });
    summary
      .sort((a, b) => Number(a.row.id === 'none') - Number(b.row.id === 'none') || (a.row.start?.getTime() ?? Infinity) - (b.row.start?.getTime() ?? Infinity) || a.row.label.localeCompare(b.row.label))
      .forEach(({ row, list }) => {
        out.push(row);
        if (!projectsOnly && !collapsed.has(row.id)) list.forEach((t) => out.push(taskRow(t, 1)));
      });
    return out;
  }, [scheduled, undated, groupByProject, projectById, goalById, collapsed, projectRows, goalRows, projectsOnly]);

  const today = startOfDay(new Date());
  const nonOngoingDates = rows.flatMap((r) => (r.ongoing ? [r.start] : [r.start, r.end])).filter((d): d is Date => !!d);
  const minHorizonEnd = endOfMonth(addYears(today, horizonYears));
  const rangeStart = startOfMonth(addDays(minDate([...nonOngoingDates, today]), -7));
  const rangeEnd = endOfMonth(maxDate([addDays(maxDate([...nonOngoingDates, today]), 14), minHorizonEnd]));
  const totalDays = differenceInCalendarDays(rangeEnd, rangeStart) + 1;
  // A wide zoom stretches to fill the chart instead of leaving the right side blank.
  const px = Math.max(PX_PER_DAY[zoom], (viewportW - LEFT) / totalDays);
  const width = totalDays * px;
  const x = (d: Date) => differenceInCalendarDays(d, rangeStart) * px;

  const scrollToToday = () => scrollRef.current?.scrollTo({ left: Math.max(0, x(today) - 200), behavior: 'smooth' });
  useEffect(() => {
    scrollToToday();
    // Filters and new dates change where the chart begins, which would leave today off screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom, rangeStart.getTime()]);

  // Header tick rows.
  const top =
    zoom === 'year'
      ? eachYearOfInterval({ start: rangeStart, end: rangeEnd }).map((d) => ({ d, end: endOfYear(d), label: format(d, 'yyyy') }))
      : zoom === 'quarter'
        ? eachQuarterOfInterval({ start: rangeStart, end: rangeEnd }).map((d) => ({ d, end: endOfQuarter(d), label: `Q${Math.floor(d.getMonth() / 3) + 1} ${format(d, 'yyyy')}` }))
        : eachMonthOfInterval({ start: rangeStart, end: rangeEnd }).map((d) => ({ d, end: endOfMonth(d), label: format(d, zoom === 'day' ? 'MMMM yyyy' : 'MMM yyyy') }));
  const bottom =
    zoom === 'day'
      ? eachDayOfInterval({ start: rangeStart, end: rangeEnd }).map((d) => ({ d, days: 1, label: format(d, 'd'), weekend: d.getDay() === 0 || d.getDay() === 6 }))
      : zoom === 'week'
        ? eachWeekOfInterval({ start: rangeStart, end: rangeEnd }, { weekStartsOn }).map((d) => ({ d, days: 7, label: format(d, 'd'), weekend: false }))
        : zoom === 'year'
          ? eachQuarterOfInterval({ start: rangeStart, end: rangeEnd }).map((d) => ({ d, days: differenceInCalendarDays(endOfQuarter(d), d) + 1, label: `Q${Math.floor(d.getMonth() / 3) + 1}`, weekend: false }))
          : eachMonthOfInterval({ start: rangeStart, end: rangeEnd }).map((d) => ({ d, days: differenceInCalendarDays(endOfMonth(d), d) + 1, label: format(d, zoom === 'quarter' ? 'MMM' : 'MMM'), weekend: false }));

  const rowIndex = new Map(rows.map((r, i) => [r.id, i]));
  const visibleStart = Math.max(0, Math.floor((scrollTop - HEADER) / ROW) - 8);
  const visibleEnd = Math.min(rows.length, Math.ceil((scrollTop + viewportH) / ROW) + 8);
  const visibleRows = rows.slice(visibleStart, visibleEnd);

  const onPointerDown = (e: React.PointerEvent, id: string, mode: 'move' | 'resize' | 'start', kind: 'task' | 'project' | 'goal' = 'task') => {
    if (e.button !== 0) return;
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({ id, mode, originX: e.clientX, delta: 0, project: kind === 'project', goal: kind === 'goal' });
  };
  /** A summary bar is a project's or a goal's. An ongoing goal has no end to drag, only its start. */
  const grabSummary = (e: React.PointerEvent, r: Row, mode: 'move' | 'resize' | 'start') => {
    if (r.project) onPointerDown(e, r.id, mode, 'project');
    else if (r.goal && !(r.ongoing && mode === 'resize')) onPointerDown(e, r.id, mode, 'goal');
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag) return;
    setDrag({ ...drag, delta: Math.round((e.clientX - drag.originX) / px) });
  };
  const onPointerUp = async () => {
    if (!drag) return;
    const d = drag;
    setDrag(null);
    if (d.goal) {
      const row = rows.find((r) => r.id === d.id);
      const goal = row?.goal;
      if (!goal || !row.start || !row.end) return;
      if (d.delta === 0) {
        if (d.mode === 'move') navigate('goals', goal.id);
        return;
      }
      const target = goal.targetDate;
      if (goal.ongoing) {
        if (d.mode !== 'resize') await saveGoal({ ...goal, startDate: toISODate(addDays(row.start, d.delta)) });
      } else if (d.mode === 'move')
        await saveGoal({ ...goal, startDate: goal.startDate ? toISODate(addDays(row.start, d.delta)) : goal.startDate, targetDate: toISODate(addDays(row.end, d.delta)) });
      else if (d.mode === 'start') await saveGoal({ ...goal, startDate: toISODate(minDate([addDays(row.start, d.delta), row.end])), targetDate: target ?? toISODate(row.end) });
      else await saveGoal({ ...goal, targetDate: toISODate(maxDate([addDays(row.end, d.delta), row.start])) });
      return;
    }
    if (d.project) {
      const row = rows.find((r) => r.kind === 'project' && r.id === d.id);
      const name = projectById.get(d.id)?.name ?? 'the project';
      if (d.delta === 0) {
        if (d.mode === 'move') navigate('projects', d.id);
        return;
      }
      if (d.mode === 'move') {
        // Moving a project bar moves the project, its open tasks and the projects that start after it.
        announceMove(await moveProject(d.id, { self: d.delta, ownTasks: d.delta, after: d.delta }), name);
      } else if (row?.start && row.end) {
        // Dragging an edge changes the project's start or end date; a later end pushes what follows.
        if (d.mode === 'start') {
          const start = minDate([addDays(row.start, d.delta), row.end]);
          await updateProject(d.id, { startDate: toISODate(start), endDate: toISODate(row.end) });
        } else {
          const end = maxDate([addDays(row.end, d.delta), row.start]);
          const from = toISODate(row.start);
          // The days the end really moved: it stops at the start, and what follows must not go further than that.
          const after = differenceInCalendarDays(end, row.end);
          await groupHistory(`change the end of “${name}”`, async () => {
            await updateProject(d.id, { startDate: from, endDate: toISODate(end) });
            if (after) announceMove(await moveProject(d.id, { self: 0, ownTasks: 0, after }), name);
          });
        }
      }
      return;
    }
    if (d.delta === 0) {
      openTask(d.id);
      return;
    }
    const t = tasks.find((x) => x.id === d.id);
    if (!t) return;
    const [s, e] = span(t);
    if (d.mode === 'move') await updateTask(t.id, { startDate: toISODate(addDays(s, d.delta)), dueDate: toISODate(addDays(e, d.delta)) });
    else if (d.mode === 'start') {
      const newStart = addDays(s, d.delta);
      await updateTask(t.id, { startDate: toISODate(newStart > e ? e : newStart), dueDate: toISODate(e) });
    } else {
      const newEnd = addDays(e, d.delta);
      await updateTask(t.id, { startDate: toISODate(s), dueDate: toISODate(newEnd < s ? s : newEnd) });
    }
  };

  const barGeom = (r: Row) => {
    let s = r.start!;
    let e = r.ongoing ? maxDate([r.end ?? rangeEnd, rangeEnd]) : r.end!;
    if (drag && (drag.id === r.id || (drag.project && drag.mode === 'move' && r.task?.projectId === drag.id && r.task.status !== 'done'))) {
      if (drag.mode === 'move') {
        s = addDays(s, drag.delta);
        e = addDays(e, drag.delta);
      } else if (drag.mode === 'start') s = minDate([e, addDays(s, drag.delta)]);
      else e = maxDate([s, addDays(e, drag.delta)]);
    }
    return { left: x(s), width: Math.max(4, (differenceInCalendarDays(e, s) + 1) * px), s, e };
  };

  if (rows.length === 0) {
    return (
      <div className="rounded-xl border bg-card">
        <EmptyState icon={<Route />} title="Nothing scheduled" description="Give projects or tasks a start or due date to see them on the timeline." />
      </div>
    );
  }

  const zoomIdx = ZOOM_ORDER.indexOf(zoom);
  const canZoomOut = zoomIdx > 0;
  const canZoomIn = zoomIdx < ZOOM_ORDER.length - 1;

  return (
    <FullscreenWrap title="Timeline">
      {({ fullscreen, toggleButton }) => (
    <div className={cn('space-y-3', fullscreen && 'flex min-h-0 flex-1 flex-col')}>
      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon-sm" disabled={!canZoomOut} onClick={() => canZoomOut && setZoom(ZOOM_ORDER[zoomIdx - 1])} aria-label="Zoom out" title="Zoom out (macro view)">
            <ZoomOut />
          </Button>
          <Segmented
            value={zoom}
            onChange={setZoom}
            options={[
              { value: 'day', label: 'Day' },
              { value: 'week', label: 'Week' },
              { value: 'month', label: 'Month' },
              { value: 'quarter', label: 'Quarter' },
              { value: 'year', label: 'Year' },
            ]}
          />
          <Button variant="outline" size="icon-sm" disabled={!canZoomIn} onClick={() => canZoomIn && setZoom(ZOOM_ORDER[zoomIdx + 1])} aria-label="Zoom in" title="Zoom in (detail view)">
            <ZoomIn />
          </Button>
        </div>
        <label htmlFor="gantt-deps" className="flex items-center gap-2 text-xs text-muted-foreground">
          <Switch id="gantt-deps" aria-label="Show dependencies" checked={showDeps} onCheckedChange={setShowDeps} /> <GitBranch className="size-3.5" /> Dependencies
        </label>
        {advanced && (
        <label htmlFor="gantt-critical" className="flex items-center gap-2 text-xs text-muted-foreground">
          <Switch id="gantt-critical" aria-label="Show critical path" checked={showCritical} onCheckedChange={setShowCritical} /> <Route className="size-3.5" /> Critical path
          {showCritical && critical.size > 0 && <span className="rounded bg-red-500/10 px-1.5 text-[0.68rem] font-medium text-red-600 dark:text-red-400">{pluralize(critical.size, 'task')}</span>}
        </label>
        )}
        <div className="ml-auto flex items-center gap-1.5">
          <Button variant="outline" size="sm" onClick={scrollToToday}>
            <Crosshair /> Today
          </Button>
          {!fullscreen && toggleButton}
        </div>
      </div>

      <div className={cn('overflow-hidden rounded-xl border bg-card shadow-[var(--shadow-soft)]', fullscreen && 'flex min-h-0 flex-1 flex-col')}>
        <div ref={fillChart} onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)} className={cn('relative overflow-auto', fullscreen ? 'min-h-0 flex-1' : 'max-h-[calc(var(--fill)-2px)] min-h-[300px]')} onPointerMove={onPointerMove} onPointerUp={() => void onPointerUp()} onPointerCancel={() => { setDrag(null); setLink(null); }}>
          <div className="relative" style={{ width: LEFT + width, height: HEADER + rows.length * ROW + BOTTOM_PAD }}>
            {/* Header */}
            <div className="sticky top-0 z-20 flex" style={{ height: HEADER }}>
              <div className="sticky left-0 z-40 flex items-end border-b border-r bg-muted px-3 pb-2 text-[0.7rem] font-medium text-muted-foreground" style={{ width: LEFT, minWidth: LEFT }}>
                {groupByProject ? 'Goal, project or task' : 'Task'}
              </div>
              <div className="relative border-b bg-muted/95 backdrop-blur" style={{ width }}>
                {top.map((m) => (
                  <div key={m.d.toISOString()} className="absolute top-0 flex h-6 items-center border-l px-2 text-[0.7rem] font-semibold" style={{ left: x(maxDate([m.d, rangeStart])), width: (differenceInCalendarDays(minDate([m.end, rangeEnd]), maxDate([m.d, rangeStart])) + 1) * px }}>
                    <span className="truncate">{m.label}</span>
                  </div>
                ))}
                {bottom.map((b) => (
                  <div key={b.d.toISOString()} className={cn('absolute bottom-0 flex h-6 items-center justify-center border-l border-t text-[0.65rem] text-muted-foreground', b.weekend && 'bg-foreground/[0.03]')} style={{ left: x(b.d), width: b.days * px }}>
                    {b.days * px >= 16 && b.label}
                  </div>
                ))}
              </div>
            </div>

            {/* Grid background */}
            <div className="pointer-events-none absolute" style={{ left: LEFT, top: HEADER, width, height: rows.length * ROW }}>
              {bottom.map((b) => (
                <div key={b.d.toISOString()} data-behind-text className={cn('absolute top-0 bottom-0 border-l border-border/50', b.weekend && 'bg-foreground/[0.025]')} style={{ left: x(b.d), width: b.days * px }} />
              ))}
              <div className="absolute top-0 bottom-0 z-10 w-px bg-red-500" style={{ left: x(today) + px / 2 }}>
                <span className="absolute -top-0 left-1 rounded bg-red-500 px-1 text-[0.6rem] font-semibold text-white">Today</span>
              </div>
            </div>

            {/* Dependency arrows */}
            {showDeps && (
              <svg className="pointer-events-none absolute z-[5]" style={{ left: LEFT, top: HEADER }} width={width} height={rows.length * ROW}>
                <defs>
                  <marker id="arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                    <path d="M0,0 L8,4 L0,8 z" fill="currentColor" className="text-muted-foreground" />
                  </marker>
                  <marker id="arrow-crit" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                    <path d="M0,0 L8,4 L0,8 z" fill="#e5484d" />
                  </marker>
                </defs>
                {rows.flatMap((r) =>
                  (r.task?.dependencies ?? (r.kind === 'project' ? r.project?.dependsOn ?? [] : [])).map((dep) => {
                    const fromIdx = rowIndex.get(dep);
                    const toIdx = rowIndex.get(r.id);
                    if (fromIdx === undefined || toIdx === undefined) return null;
                    // Nothing to draw to or from until both have dates.
                    if (!rows[fromIdx].start || !rows[fromIdx].end || !r.start || !r.end) return null;
                    if ((fromIdx < visibleStart && toIdx < visibleStart) || (fromIdx >= visibleEnd && toIdx >= visibleEnd)) return null;
                    const from = barGeom(rows[fromIdx]);
                    const to = barGeom(r);
                    const x1 = from.left + from.width;
                    const y1 = fromIdx * ROW + ROW / 2;
                    const x2 = to.left;
                    const y2 = toIdx * ROW + ROW / 2;
                    const mid = Math.max(x1 + 8, Math.min(x2 - 8, x1 + 12));
                    const crit = critical.has(dep) && critical.has(r.id);
                    const d = x2 >= x1 + 16 ? `M${x1},${y1} H${mid} V${y2} H${x2 - 1}` : `M${x1},${y1} h8 V${y1 + (y2 > y1 ? ROW / 2 : -ROW / 2)} H${x2 - 10} V${y2} H${x2 - 1}`;
                    return <path key={`${dep}-${r.id}`} d={d} fill="none" stroke={crit ? '#e5484d' : 'currentColor'} strokeWidth={crit ? 1.6 : 1.1} className="text-muted-foreground/60" markerEnd={`url(#${crit ? 'arrow-crit' : 'arrow'})`} />;
                  }),
                )}
              </svg>
            )}

            {/* Rows (vertically virtualized) */}
            {visibleRows.map((r, offset) => {
              const i = visibleStart + offset;
              const top = HEADER + i * ROW;
              const g = r.start && r.end ? barGeom(r) : null;
              const t = r.task;
              const isCrit = t && critical.has(t.id);
              return (
                <div key={`${r.kind}-${r.id}`} className="group absolute left-0 flex" style={{ top, height: ROW, width: LEFT + width }}>
                  <div
                    className={cn('sticky left-0 z-30 flex items-center gap-1.5 border-b border-r bg-card pr-2 text-[0.78rem] group-hover:bg-accent', r.kind === 'project' && 'bg-muted font-semibold')}
                    style={{ width: LEFT, minWidth: LEFT, paddingLeft: 10 + r.depth * 16 }}
                  >
                    {r.kind === 'project' && projectsOnly ? (
                      <span className="h-3.5 w-1 shrink-0 rounded-full" style={{ background: r.color }} />
                    ) : r.kind === 'project' ? (
                      <button onClick={() => setCollapsed((s) => { const n = new Set(s); if (n.has(r.id)) n.delete(r.id); else n.add(r.id); return n; })} className="rounded p-0.5 hover:bg-accent cursor-pointer" aria-label={`${collapsed.has(r.id) ? 'Show' : 'Hide'} the tasks in ${r.label}`}>
                        {collapsed.has(r.id) ? <ChevronRight className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                      </button>
                    ) : (
                      <span className="size-1.5 shrink-0 rounded-full" style={{ background: TASK_STATUS_META[t!.status].color }} />
                    )}
                    <button
                      onClick={() => (t ? openTask(t.id) : r.project ? navigate('projects', r.project.id) : r.goal && navigate('goals', r.goal.id))}
                      className={cn('flex-1 truncate text-left', (t || r.project || r.goal) && 'hover:text-primary cursor-pointer', t?.status === 'done' && 'text-muted-foreground line-through')}
                    >
                      {r.label}
                    </button>
                    {!g && <span className="shrink-0 text-[0.62rem] font-normal text-muted-foreground">no dates</span>}
                    {isCrit && <span className="shrink-0 rounded bg-red-500/10 px-1 text-[0.6rem] font-semibold text-red-600 dark:text-red-400">CP</span>}
                  </div>
                  <div className="relative border-b border-border/50" style={{ width }}>
                    {g && r.kind === 'project' && (
                      <Tooltip content={r.ongoing ? `${r.label} · since ${format(g.s, 'd MMM yyyy')}, no end date` : `${r.label} · ${format(g.s, 'd MMM yyyy')} → ${format(g.e, 'd MMM yyyy')} · ${pctOf(r)}%`}>
                        <div
                          role="button"
                          onPointerDown={(e) => grabSummary(e, r, 'move')}
                          className={cn('absolute top-1/2 z-10 -translate-y-1/2 cursor-grab overflow-hidden rounded-full active:cursor-grabbing', projectsOnly ? 'h-[18px]' : 'h-3', drag?.id === r.id && 'opacity-80 shadow-lg')}
                          style={{ left: g.left, width: g.width, background: r.ongoing ? `linear-gradient(to right, ${r.color}aa 0%, ${r.color}88 82%, ${r.color}33 94%, ${r.color}00 100%)` : `${r.color}40` }}
                          aria-label={`${r.goal ? 'Goal' : 'Project'} bar ${r.label}`}
                          data-gantt-id={r.project?.id}
                          data-gantt-kind="project"
                        >
                          <span className="absolute inset-y-0 left-0" style={{ width: `${pctOf(r)}%`, background: r.color }} />
                          <span onPointerDown={(e) => grabSummary(e, r, 'start')} className="absolute inset-y-0 left-0 z-20 w-2 cursor-ew-resize hover:bg-white/40" aria-label={`Change ${r.label} start`} />
                          {!r.ongoing && <span onPointerDown={(e) => grabSummary(e, r, 'resize')} className="absolute inset-y-0 right-0 z-20 w-2 cursor-ew-resize hover:bg-white/40" aria-label={`Change ${r.label} end`} />}
                        </div>
                      </Tooltip>
                    )}
                    {!g && t && (
                      <button
                        type="button"
                        onClick={() => openTask(t.id)}
                        className="absolute top-1/2 z-10 h-[20px] -translate-y-1/2 truncate rounded-md border border-dashed px-2 text-[0.68rem] text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
                        style={{ left: x(today) + px / 2 + 8, borderColor: r.color }}
                        aria-label={`Set dates for ${t.title}`}
                      >
                        No dates yet, click to set
                      </button>
                    )}
                    {g && t && t.milestone && (
                      <Tooltip content={`${t.title} · ${format(g.e, 'd MMM yyyy')}`}>
                        <div
                          onPointerDown={(e) => onPointerDown(e, t.id, 'move')}
                          className={cn('absolute top-1/2 z-10 size-3.5 -translate-y-1/2 rotate-45 cursor-grab rounded-[3px] border-2 shadow-sm active:cursor-grabbing', isCrit ? 'border-red-500 bg-red-500' : 'border-amber-500 bg-amber-400')}
                          style={{ left: g.left + g.width - px / 2 - 7 }}
                          role="button"
                          aria-label={`Milestone ${t.title}`}
                        />
                      </Tooltip>
                    )}
                    {g && t && !t.milestone && (
                      <Tooltip content={`${t.title} · ${format(g.s, 'd MMM')} → ${format(g.e, 'd MMM')} · ${t.progress}%`}>
                        <div
                          onPointerDown={(e) => onPointerDown(e, t.id, 'move')}
                          className={cn(
                            'absolute top-1/2 z-10 flex h-[20px] -translate-y-1/2 cursor-grab items-center overflow-hidden rounded-md shadow-sm active:cursor-grabbing',
                            isCrit && 'ring-2 ring-red-500 ring-offset-1 ring-offset-card',
                            drag?.id === t.id && 'opacity-80 shadow-lg',
                          )}
                          style={{ left: g.left, width: g.width, background: `${r.color}40` }}
                          role="button"
                          aria-label={`Task bar ${t.title}`}
                          data-gantt-id={t.id}
                          data-gantt-kind="task"
                        >
                          <div className="absolute inset-y-0 left-0" style={{ width: `${t.progress}%`, background: r.color }} />
                          {/* Text over the filled part is white; over the pale unfilled part it is the normal text colour, so it stays readable at 0%. */}
                          {g.width > 60 && (
                            <span className={cn('relative z-10 truncate px-1.5 text-[0.66rem] font-medium', t.progress >= 50 ? 'text-white [text-shadow:0_1px_1px_rgba(0,0,0,0.35)]' : 'text-foreground')}>{t.title}</span>
                          )}
                          <span onPointerDown={(e) => onPointerDown(e, t.id, 'start')} className="absolute inset-y-0 left-0 z-20 w-2 cursor-ew-resize hover:bg-white/30" aria-hidden />
                          <span onPointerDown={(e) => onPointerDown(e, t.id, 'resize')} className="absolute inset-y-0 right-0 z-20 w-2 cursor-ew-resize hover:bg-white/30" aria-hidden />
                        </div>
                      </Tooltip>
                    )}
                    {g && ((t && !t.milestone && t.status !== 'done') || (r.kind === 'project' && r.project)) && (
                      <span
                        onPointerDown={(e) => startLink(e, t ? t.id : r.project!.id, !t)}
                        onPointerMove={moveLink}
                        onPointerUp={(e) => void endLink(e)}
                        className={cn('absolute top-1/2 z-20 size-3 -translate-y-1/2 cursor-crosshair rounded-full border-2 bg-card opacity-0 transition-opacity group-hover:opacity-100 hover:scale-125', link?.id === (t ? t.id : r.id) && 'opacity-100')}
                        style={{ left: g.left + g.width + 3, borderColor: r.color }}
                        role="button"
                        aria-label={`Link from ${r.label}: drag onto what comes after it`}
                        title="Drag onto another bar to make it come after this one"
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      {link && (
        <svg className="pointer-events-none fixed inset-0 z-[80] h-screen w-screen" aria-hidden>
          <line x1={link.x0} y1={link.y0} x2={link.x1} y2={link.y1} stroke="var(--primary)" strokeWidth={2} strokeDasharray="5 4" />
          <circle cx={link.x1} cy={link.y1} r={4} fill="var(--primary)" />
        </svg>
      )}
      <div data-below-fill className="space-y-2">
        {/* Legend */}
        <div data-guide className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-lg border bg-card/70 px-3 py-2 text-[0.7rem] text-muted-foreground">
          <span className="font-semibold text-foreground">Legend:</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="relative inline-block h-2.5 w-6 overflow-hidden rounded-full bg-primary/30"><span className="absolute inset-y-0 left-0 w-3.5 bg-primary" /></span>
            Goal or project (progress)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-6 rounded-full" style={{ background: 'linear-gradient(to right, #5b5bd6aa 0%, #5b5bd688 78%, transparent 100%)' }} />
            Ongoing goal
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-5 rounded bg-primary/30 border border-primary/40" />
            Task
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block size-2.5 rotate-45 rounded-[2px] border border-amber-500 bg-amber-400" />
            Milestone
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3.5 w-0.5 bg-red-500" />
            Today
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="font-mono text-[0.72rem]">→</span>
            Dependency
          </span>
          {showCritical && (
            <span className="inline-flex items-center gap-1.5">
              <span className="rounded bg-red-500/10 px-1 text-[0.62rem] font-semibold text-red-600 dark:text-red-400">CP</span>
              Critical path
            </span>
          )}
          <span className="ml-auto hidden sm:inline-flex items-center gap-2.5">
            {(['todo', 'in_progress', 'review', 'done'] as const).map((s) => (
              <span key={s} className="inline-flex items-center gap-1">
                <span className="size-1.5 rounded-full" style={{ background: TASK_STATUS_META[s].color }} />
                {TASK_STATUS_META[s].label}
              </span>
            ))}
          </span>
        </div>
  
        <p data-guide={hidden > 0 ? undefined : true} className="text-[0.7rem] text-muted-foreground">
          <span data-guide>Drag a bar to move it (what comes after moves too), drag either edge to change its start or end, drag the dot after a bar onto another bar to make that one come after it, click to open. </span>
          {hidden > 0 && `${pluralize(hidden, 'finished task')} without dates ${hidden === 1 ? 'is' : 'are'} not shown.`}
        </p>
      </div>
    </div>
      )}
    </FullscreenWrap>
  );
}
