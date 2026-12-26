import { useEffect, useMemo, useRef, useState } from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import listPlugin from '@fullcalendar/list';
import interactionPlugin, { Draggable, type DropArg } from '@fullcalendar/interaction';
import type { EventClickArg, EventDropArg, EventInput } from '@fullcalendar/core';
import { addDays, format } from 'date-fns';
import type { EventResizeDoneArg } from '@fullcalendar/interaction';
import { TASK_STATUSES, type Task, type TaskStatus } from '@/types/models';
import { Calendar as CalendarIcon, CalendarPlus, CircleDot, Folder, GripVertical, PanelRight, Search, Target, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Segmented } from '@/components/ui/tabs';
import { FullscreenWrap } from '@/components/common/FullscreenWrap';
import { isOverdue } from '@/lib/metrics';
import { setTaskDueOn } from '@/lib/dropActions';
import { PageHeader } from '@/components/common/PageHeader';
import { MultiSelect } from '@/components/common/MultiSelect';
import { ProjectDot } from '@/components/common/badges';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/checkbox';
import { useWorkspace } from '@/hooks/useData';
import { usePersistentState } from '@/hooks/usePersistentState';
import { navigate } from '@/hooks/useRoute';
import { announceMove, moveProject, updateProject, updateTask } from '@/db/repository';
import { openCalendars, openQuickAdd, openTask } from '@/store/ui';
import { toast } from '@/store/toast';
import { importCalendars } from '@/components/common/CalendarsDialog';
import { useExternalCalendars } from '@/hooks/useExternalCalendars';
import { useDropTarget } from '@/lib/drag';
import { occurrencesBetween } from '@/lib/externalCalendars';
import { activeRoutineOf, updateSettings, useSettings } from '@/store/settings';
import { getRoutineById, resolveRoutineDay, ROUTINE_CATEGORIES } from '@/lib/routines';
import { PRIORITY_META, resolveTaskColor, TASK_STATUS_META } from '@/lib/constants';
import { fillHeight, useFillHeight } from '@/lib/fillHeight';
import { cn, parseDate, slotMinutes, toISODate } from '@/lib/utils';
import { groupHistory } from '@/store/history';
import { workScope } from '@/lib/filters';

/** Calendar with month, week, day and agenda views of tasks, deadlines and milestones. */
export default function CalendarPage() {
  const { tasks, projects, goals, projectById, goalById, homeOf } = useWorkspace();
  const weekStartsOn = useSettings((s) => s.weekStartsOn);
  const activeRoutine = useSettings(activeRoutineOf);
  const customRoutines = useSettings((s) => s.customRoutines);
  const routineTemplate = useMemo(() => getRoutineById(activeRoutine?.routineId, customRoutines), [activeRoutine?.routineId, customRoutines]);
  const external = useExternalCalendars();
  const fileDrop = useDropTarget({ accept: [], files: importCalendars });
  const [search, setSearch] = useState('');
  const [goalIds, setGoalIds] = usePersistentState<string[]>('calendar-goals', []);
  const [projectIds, setProjectIds] = usePersistentState<string[]>('calendar-projects', []);
  const [statuses, setStatuses] = usePersistentState<TaskStatus[]>('calendar-statuses', []);
  const [showSpans, setShowSpans] = usePersistentState('calendar-spans', false);
  const [showDone, setShowDone] = usePersistentState('calendar-done', true);
  const [visibleRange, setVisibleRange] = useState<{ start: string; end: string; viewStart: string; viewEnd: string } | null>(null);
  const ref = useRef<FullCalendar>(null);
  const calWrapRef = useRef<HTMLDivElement>(null);
  const fillCalendar = useFillHeight((el) => (calWrapRef.current = el));
  const trayRef = useRef<HTMLDivElement>(null);
  const [trayTab, setTrayTab] = usePersistentState<'none' | 'overdue'>('calendar-tray', 'none');

  // Keep FullCalendar sized cleanly across layout switches (Classic/Bento/Orbits/Dock) and fullscreen.
  useEffect(() => {
    const el = calWrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      ref.current?.getApi().updateSize();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Tasks waiting for a date, to drag onto a day (or a time in week and day views).
  const [trayPref, setTrayPref] = usePersistentState('calendar-tray-open', true);
  const counts = useMemo(() => {
    const open = tasks.filter((t) => t.status !== 'done');
    return { none: open.filter((t) => !t.dueDate).length, overdue: open.filter((t) => isOverdue(t)).length };
  }, [tasks]);
  const toSchedule = counts.none + counts.overdue;
  // The drawer only takes room when there is something to schedule (and the person wants it).
  const showTray = trayPref && toSchedule > 0;
  // An empty tab gives way to the other one.
  const tab: 'none' | 'overdue' = counts[trayTab] === 0 && toSchedule > 0 ? (trayTab === 'none' ? 'overdue' : 'none') : trayTab;
  const tray = useMemo(
    () =>
      tasks
        .filter((t) => t.status !== 'done' && (tab === 'none' ? !t.dueDate : isOverdue(t)))
        .sort((a, b) => a.title.localeCompare(b.title))
        .slice(0, 60),
    [tasks, tab],
  );
  useEffect(() => {
    if (!showTray || !trayRef.current) return;
    const d = new Draggable(trayRef.current, {
      itemSelector: '[data-fc-task]',
      eventData: (el) => ({ title: el.getAttribute('data-title') ?? '', duration: '00:30', create: false }),
    });
    return () => d.destroy();
  }, [showTray]);
  /** A tray task dropped on a day gets that due date; on a time, it is also planned on My day. */
  const onExternalDrop = async (arg: DropArg) => {
    const id = arg.draggedEl.getAttribute('data-fc-task');
    if (!id) return;
    const day = format(arg.date, 'yyyy-MM-dd');
    await setTaskDueOn(id, day);
    if (!arg.allDay) await updateTask(id, { scheduledAt: format(arg.date, "yyyy-MM-dd'T'HH:mm") });
  };

  const scope = useMemo(() => workScope(goalIds, projectIds, goals, projects), [goalIds, projectIds, goals, projects]);

  const events = useMemo<EventInput[]>(() => {
    const q = search.trim().toLowerCase();
    const inWindow = (start: string, end: string) => !visibleRange || (end >= visibleRange.start && start <= visibleRange.end);
    const out: EventInput[] = [];
    tasks.forEach((t) => {
      if (!t.dueDate || !scope.task(t) || (!showDone && t.status === 'done')) return;
      if (statuses.length && !statuses.includes(t.status)) return;
      if (q && !`${t.title} ${t.description} ${t.tags.join(' ')}`.toLowerCase().includes(q)) return;
      const spanStart = showSpans && t.startDate && t.startDate < t.dueDate ? t.startDate : t.dueDate;
      if (!inWindow(spanStart, t.dueDate)) return;
      const color = t.milestone ? '#d4a017' : resolveTaskColor(t, projectById, goalById);
      out.push({
        id: `task:${t.id}`,
        title: `${t.milestone ? '◆ ' : ''}${t.status === 'done' ? '✓ ' : ''}${t.title}`,
        start: spanStart,
        end: toISODate(addDays(parseDate(t.dueDate)!, 1)),
        allDay: true,
        // Done work is a pale tint with normal (dark or light) text, never white on pastel.
        backgroundColor: t.status === 'done' ? `${color}26` : color,
        borderColor: t.priority === 'critical' && t.status !== 'done' ? PRIORITY_META.critical.color : t.status === 'done' ? `${color}66` : 'transparent',
        textColor: t.status === 'done' ? 'var(--foreground)' : '#fff',
        extendedProps: { kind: 'task', id: t.id },
        classNames: t.status === 'done' ? ['orbit-done'] : [],
      });
    });
    // Time slots planned on Today show at their time in the week and day views.
    tasks.forEach((t) => {
      if (!t.scheduledAt || !scope.task(t) || (!showDone && t.status === 'done')) return;
      if (statuses.length && !statuses.includes(t.status)) return;
      if (q && !`${t.title} ${t.description} ${t.tags.join(' ')}`.toLowerCase().includes(q)) return;
      const day = t.scheduledAt.slice(0, 10);
      if (!inWindow(day, day)) return;
      const color = resolveTaskColor(t, projectById, goalById);
      const start = new Date(`${t.scheduledAt}:00`);
      out.push({
        id: `slot:${t.id}`,
        title: `${t.status === 'done' ? '✓ ' : ''}${t.title}`,
        start,
        end: new Date(start.getTime() + slotMinutes(t) * 60000),
        allDay: false,
        display: 'auto',
        backgroundColor: t.status === 'done' ? `${color}26` : color,
        borderColor: color,
        textColor: t.status === 'done' ? 'var(--foreground)' : '#fff',
        extendedProps: { kind: 'slot', id: t.id },
        classNames: t.status === 'done' ? ['orbit-done'] : [],
      });
    });
    projects.forEach((p) => {
      if (!p.endDate || !scope.project(p) || p.status === 'cancelled') return;
      if (q && !p.name.toLowerCase().includes(q)) return;
      if (!inWindow(p.endDate, p.endDate)) return;
      out.push({
        id: `project:${p.id}`,
        title: `⚑ ${p.name} deadline`,
        start: p.endDate,
        allDay: true,
        backgroundColor: 'transparent',
        borderColor: p.color,
        textColor: p.color,
        durationEditable: false,
        extendedProps: { kind: 'project', id: p.id },
        classNames: ['!border', '!font-semibold'],
      });
    });
    // Optional active routine overlay in Week / Day / short Agenda ranges (<= 14 days).
    if (routineTemplate && activeRoutine?.showOnCalendar && visibleRange) {
      // The days on screen, not the padded range tasks are loaded for (which is never this short).
      const startD = parseDate(visibleRange.viewStart);
      const endD = parseDate(visibleRange.viewEnd);
      if (startD && endD) {
        const spanDays = Math.round((endD.getTime() - startD.getTime()) / 86_400_000);
        if (spanDays > 0 && spanDays <= 14) {
          for (let i = 0; i < spanDays; i++) {
            const d = addDays(startD, i);
            const dayStr = toISODate(d);
            const res = resolveRoutineDay(routineTemplate, d, activeRoutine);
            for (const b of res.blocks) {
              if (!b.enabled || b.category === 'sleep') continue;
              const cat = ROUTINE_CATEGORIES[b.category];
              const sDate = new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(b.startMin / 60), b.startMin % 60);
              const eDate = new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(b.endMin / 60), b.endMin % 60);
              out.push({
                id: `routine:${dayStr}:${b.id}`,
                title: `${cat.label}: ${b.activity}`,
                start: sDate,
                end: eDate,
                allDay: false,
                editable: false,
                backgroundColor: `${cat.fill}2e`,
                // Drawn behind the day, so a task at the same hour keeps its full width and stays easy to drag.
                display: 'background',
                extendedProps: { kind: 'routine', id: b.id, line: cat.fill },
                classNames: ['orbit-routine'],
              });
            }
          }
        }
      }
    }
    // Imported calendars: read-only, in their own color.
    if (visibleRange) {
      for (const o of occurrencesBetween(external.calendars, external.events, parseDate(visibleRange.start)!, parseDate(visibleRange.end)!)) {
        if (q && !`${o.event.title} ${o.event.location}`.toLowerCase().includes(q)) continue;
        out.push({
          id: `external:${o.key}`,
          title: o.event.title,
          start: o.event.allDay ? toISODate(o.start) : o.start,
          end: o.event.allDay ? toISODate(o.end) : o.end,
          allDay: o.event.allDay,
          editable: false,
          backgroundColor: `${o.calendar.color}26`,
          borderColor: o.calendar.color,
          textColor: 'var(--foreground)',
          extendedProps: { kind: 'external', id: o.event.id, calendar: o.calendar.name, location: o.event.location },
          classNames: ['!border-dashed'],
        });
      }
    }
    return out;
  }, [tasks, projects, projectById, goalById, scope, statuses, search, showSpans, showDone, visibleRange, routineTemplate, activeRoutine, external]);

  const onClick = (arg: EventClickArg) => {
    const { kind, id } = arg.event.extendedProps as { kind: string; id: string };
    if (kind === 'external') {
      const { start, end, allDay, title } = arg.event;
      const { calendar, location } = arg.event.extendedProps as { calendar: string; location: string };
      const when = start && (allDay ? format(start, 'EEE d MMM') : `${format(start, 'EEE d MMM, HH:mm')}${end ? `–${format(end, 'HH:mm')}` : ''}`);
      toast(title, { description: [when, location, `${calendar} (read-only)`].filter(Boolean).join(' · ') });
    } else if (kind === 'routine') navigate('today');
    else if (kind === 'task' || kind === 'slot') openTask(id);
    else navigate('projects', id);
  };

  /** A time slot moved or resized: write its time and length back to the task. */
  const saveSlot = async (id: string, start: Date | null, end: Date | null) => {
    if (!start) return;
    const changes: Partial<Task> = { scheduledAt: format(start, "yyyy-MM-dd'T'HH:mm") };
    if (end) changes.scheduledMinutes = Math.max(15, Math.round((end.getTime() - start.getTime()) / 60000));
    await updateTask(id, changes);
  };

  /** Resizing an all-day task bar changes its start or due date. */
  const onResize = async (arg: EventResizeDoneArg) => {
    const { kind, id } = arg.event.extendedProps as { kind: string; id: string };
    // Dropped on the all-day row: it is due that day, with no time planned.
    if (kind === 'slot' && arg.event.allDay) {
      arg.revert();
      return void updateTask(id, { scheduledAt: null, dueDate: toISODate(arg.event.start ?? new Date()) });
    }
    if (kind === 'slot') return void saveSlot(id, arg.event.start, arg.event.end);
    if (kind !== 'task' || !arg.event.start) return;
    const start = toISODate(arg.event.start);
    const due = toISODate(addDays(arg.event.end ?? arg.event.start, arg.event.end ? -1 : 0));
    await updateTask(id, { startDate: start < due ? start : null, dueDate: due });
  };

  const onDrop = async (arg: EventDropArg) => {
    const { kind, id } = arg.event.extendedProps as { kind: string; id: string };
    const days = arg.delta.days + arg.delta.months * 30 + arg.delta.years * 365;
    // Dropped on the all-day row: it is due that day, with no time planned.
    if (kind === 'slot' && arg.event.allDay) {
      arg.revert();
      return void updateTask(id, { scheduledAt: null, dueDate: toISODate(arg.event.start ?? new Date()) });
    }
    if (kind === 'slot') return void saveSlot(id, arg.event.start, arg.event.end);
    // An all-day task dropped on a time in week or day view is planned for that time on My day.
    if (kind === 'task' && !arg.event.allDay) {
      arg.revert();
      return void saveSlot(id, arg.event.start, null);
    }
    if (kind === 'task') {
      const t = tasks.find((x) => x.id === id);
      if (!t?.dueDate) return;
      await updateTask(id, {
        dueDate: toISODate(addDays(parseDate(t.dueDate)!, days)),
        startDate: t.startDate ? toISODate(addDays(parseDate(t.startDate)!, days)) : null,
      });
    } else {
      const p = projectById.get(id);
      if (p?.endDate) {
        await groupHistory(`move the end of “${p.name}”`, async () => {
          await updateProject(id, { endDate: toISODate(addDays(parseDate(p.endDate)!, days)) });
          announceMove(await moveProject(id, { self: 0, ownTasks: 0, after: days }), p.name);
        });
      }
    }
  };

  const activeFilters = (search.trim() ? 1 : 0) + (scope.goalIds.length ? 1 : 0) + (scope.projectIds.length ? 1 : 0) + (statuses.length ? 1 : 0);

  return (
    <div {...fileDrop.props} className={cn('rounded-lg', fileDrop.over && 'ring-2 ring-primary/50 ring-offset-4 ring-offset-background')}>
      <PageHeader icon={<CalendarIcon />} title="Calendar" guide="Tasks, deadlines, milestones and Today's time slots · drag to move, drag an edge to change dates or length, click a day or time to add"
        actions={
          <Button variant="outline" size="sm" onClick={openCalendars} title="Import or export calendar files (.ics)">
            <CalendarPlus /> Import / export
          </Button>
        }
      />
      <FullscreenWrap title="Calendar" onToggle={() => setTimeout(() => ref.current?.getApi().updateSize(), 50)}>
        {({ fullscreen, toggleButton }) => (
          <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter tasks…" className="h-7 w-40 pl-7 text-xs" aria-label="Filter calendar" />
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
        {activeFilters > 0 && (
          <Button variant="ghost" size="sm" className="h-7" onClick={() => { setSearch(''); setGoalIds([]); setProjectIds([]); setStatuses([]); }}>
            <X /> Clear {activeFilters}
          </Button>
        )}
        <label htmlFor="cal-spans" className="flex items-center gap-2 text-xs text-muted-foreground">
          <Switch id="cal-spans" checked={showSpans} onCheckedChange={setShowSpans} /> Show start → due spans
        </label>
        <label htmlFor="cal-done" className="flex items-center gap-2 text-xs text-muted-foreground">
          <Switch id="cal-done" checked={showDone} onCheckedChange={setShowDone} /> Show completed
        </label>
        {routineTemplate && activeRoutine && (
          <label htmlFor="cal-routine" className="flex items-center gap-2 text-xs text-muted-foreground">
            <Switch
              id="cal-routine"
              checked={activeRoutine.showOnCalendar}
              onCheckedChange={(showOnCalendar) => updateSettings({ activeRoutine: { ...activeRoutine, showOnCalendar } })}
            />{' '}
            Routine ({routineTemplate.name})
          </label>
        )}
        {toSchedule > 0 && !fullscreen && (
          <Button variant={showTray ? 'secondary' : 'outline'} size="sm" onClick={() => setTrayPref(!trayPref)} aria-expanded={showTray}>
            <PanelRight /> To schedule <span className="tabular-nums text-muted-foreground">{toSchedule}</span>
          </Button>
        )}
        <span className="ml-auto flex items-center gap-3 text-[0.7rem] text-muted-foreground">
          <span>◆ Milestone</span>
          <span>⚑ Project deadline</span>
          <span>✓ Done</span>
          {!fullscreen && toggleButton}
        </span>
      </div>
      <div className={cn('grid gap-3', showTray && !fullscreen && 'xl:grid-cols-[1fr_250px]')}>
      <Card className="min-w-0 p-3 sm:p-4">
        <div ref={fillCalendar}>
        <FullCalendar
          ref={ref}
          plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]}
          initialView="dayGridMonth"
          headerToolbar={{ left: 'prev,next today', center: 'title', right: 'dayGridMonth,timeGridWeek,timeGridDay,listMonth' }}
          buttonText={{ today: 'Today', month: 'Month', week: 'Week', day: 'Day', list: 'Agenda' }}
          firstDay={weekStartsOn}
          height="auto"
          dayMaxEvents={4}
          events={events}
          datesSet={(arg) => setVisibleRange({ start: toISODate(addDays(arg.start, -7)), end: toISODate(addDays(arg.end, 7)), viewStart: toISODate(arg.start), viewEnd: toISODate(arg.end) })}
          editable
          eventResizableFromStart
          eventClick={onClick}
          eventDrop={(a) => void onDrop(a)}
          eventResize={(a) => void onResize(a)}
          dateClick={(a) => openQuickAdd(a.allDay ? { dueDate: a.dateStr.slice(0, 10) } : { dueDate: a.dateStr.slice(0, 10), scheduledAt: format(a.date, "yyyy-MM-dd'T'HH:mm") })}
          nowIndicator
          weekNumbers={false}
          eventDisplay="block"
          eventDidMount={(a) => {
            const line = a.event.extendedProps.line as string | undefined;
            if (line) {
              a.el.style.setProperty('--routine', line);
              a.el.title = a.event.title;
            }
          }}
          droppable
          drop={(a) => void onExternalDrop(a)}
        />
        </div>
      </Card>
      {showTray && !fullscreen && (
      <Card ref={fillHeight} className="flex flex-col p-3 xl:max-h-[max(420px,var(--fill))]" data-calendar-tray>
        <p className="mb-2 text-[0.8rem] font-semibold">To schedule</p>
        <Segmented size="sm" value={tab} onChange={setTrayTab} options={[{ value: 'none', label: `No date ${counts.none}` }, { value: 'overdue', label: `Overdue ${counts.overdue}` }]} />
        <p data-guide className="mt-2 text-[0.68rem] text-muted-foreground">Drag onto a day to set its due date, or onto a time (week and day views) to plan it then.</p>
        <div ref={trayRef} className="mt-2 flex-1 space-y-1.5 overflow-y-auto">
          {tray.length === 0 && <p className="py-6 text-center text-xs text-muted-foreground">{tab === 'none' ? 'Every open task has a date.' : 'Nothing overdue.'}</p>}
          {tray.map((t) => {
            const home = homeOf(t);
            return (
              <div
                key={t.id}
                data-fc-task={t.id}
                data-title={t.title}
                onDoubleClick={() => openTask(t.id)}
                className="flex cursor-grab items-center gap-1.5 rounded-lg border bg-card px-2 py-1.5 text-[0.78rem] shadow-[var(--shadow-soft)] hover:border-primary/40 active:cursor-grabbing"
                title="Drag onto the calendar · double-click to open"
              >
                <GripVertical className="size-3.5 shrink-0 text-muted-foreground/50" />
                {home && <ProjectDot color={home.color} />}
                <span className="min-w-0 flex-1 truncate">{t.title}</span>
              </div>
            );
          })}
        </div>
      </Card>
      )}
      </div>
          </>
        )}
      </FullscreenWrap>
    </div>
  );
}
