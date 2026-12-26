import { useEffect, useMemo, useRef, useState } from 'react';
import { addDays, format, isToday } from 'date-fns';
import {
  Award,
  Brain,
  Briefcase,
  CalendarClock,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleDot,
  Clock,
  Code2,
  Coffee,
  Crosshair,
  Newspaper,
  FlaskConical,
  GripVertical,
  Heart,
  Moon,
  MoonStar,
  Play,
  Plus,
  Rocket,
  Search,
  Sun,
  Sunrise,
  Undo2,
  X,
  type LucideIcon,
} from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { QuickCaptureBar } from '@/components/common/QuickCaptureBar';
import { PRIORITY_META } from '@/lib/constants';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Segmented } from '@/components/ui/tabs';
import { useWorkspace } from '@/hooks/useData';
import { navigate } from '@/hooks/useRoute';
import { usePersistentState } from '@/hooks/usePersistentState';
import { bulkUpdateTasks, undoChange, updateTask } from '@/db/repository';
import { isOverdue } from '@/lib/metrics';
import { PRIORITY_RANK } from '@/lib/priority';
import { fillHeight, useFillHeight } from '@/lib/fillHeight';
import { cn, formatHours, parseDate, pluralize, toISODate } from '@/lib/utils';
import { importCalendars } from '@/components/common/CalendarsDialog';
import { PinnedWisdom } from '@/components/common/PinnedWisdom';
import { useExternalDay } from '@/hooks/useExternalCalendars';
import { busyRanges, type ExternalDayEvent } from '@/lib/externalCalendars';
import { draggableProps, droppedItem, endDrag, getDragging, TASK_MIME, useDropTarget } from '@/lib/drag';
import { atOf, clampStart, clock, END_HOUR, findFreeSlot, lengthOf, MIN_MINUTES, slotOf, snap, SNAP, START_HOUR } from '@/lib/dayPlan';
import { openQuickAdd, openTask } from '@/store/ui';
import { pomodoroStore, startPomodoro } from '@/store/timer';
import { toast } from '@/store/toast';
import { useMinimalisticMode } from '@/lib/minimalMode';
import { MyTeamStrip } from '@/features/team/MyTeamStrip';
import { WellnessStrip } from '@/features/wellness/WellnessStrip';
import { activeRoutineOf, toggleRoutineCheckin, updateSettings, useSettings } from '@/store/settings';
import { useTeam } from '@/hooks/useTeam';
import { responsibleId } from '@/lib/team';
import { BASIS_META, fmtMin, getRoutineById, hasRoutineBlock, resolveRoutineDay, ROUTINE_CATEGORIES } from '@/lib/routines';
import { RoutineCategoryPill } from '@/features/routines/RoutinesPage';
import type { ProjectCategory, Task } from '@/types/models';

const HOUR_PX = 64;
const PX_PER_MIN = HOUR_PX / 60;

const CATEGORY_ICON: Record<ProjectCategory, LucideIcon> = {
  Work: Briefcase,
  'AI/ML Learning': Brain,
  Certification: Award,
  'Professional Development': Rocket,
  Software: Code2,
  Research: FlaskConical,
  Career: Rocket,
  Personal: Heart,
};

interface Slot {
  start: number;
  length: number;
}
type Placed<T extends Slot> = T & { lane: number; lanes: number };

/** Put overlapping items side by side. */
function layout<T extends Slot>(items: T[]): Placed<T>[] {
  const sorted = [...items].sort((a, b) => a.start - b.start || b.length - a.length);
  const out: Placed<T>[] = [];
  let group: Placed<T>[] = [];
  let groupEnd = -1;
  const flush = () => {
    const lanes = Math.max(1, ...group.map((g) => g.lane + 1));
    group.forEach((g) => out.push({ ...g, lanes }));
    group = [];
  };
  for (const it of sorted) {
    if (it.start >= groupEnd) {
      flush();
      groupEnd = -1;
    }
    const used = new Set(group.filter((g) => g.start + g.length > it.start).map((g) => g.lane));
    let lane = 0;
    while (used.has(lane)) lane++;
    group.push({ ...it, lane, lanes: 1 });
    groupEnd = Math.max(groupEnd, it.start + it.length);
  }
  flush();
  return out;
}

/**
 * Today: the day laid out by time, with Focus mode one click away (and the morning briefing). Tasks are floating cards: drag one to another time, drag its
 * bottom edge to change how long it takes, drag it back to the tray to unschedule. Tray tasks are
 * dragged onto the day, or placed in the next free slot with one click.
 */
export function MyDayPage() {
  const { tasks, projectById, homeOf } = useWorkspace();
  const teamMode = useSettings((s) => s.teamMode);
  const routinesOn = useSettings((s) => s.routines);
  const activeRoutine = useSettings(activeRoutineOf);
  const routineCheckins = useSettings((s) => s.routineCheckins);
  const team = useTeam();
  const [minimal] = useMinimalisticMode();
  const [day, setDay] = useState(() => toISODate(new Date()));
  const [trayTab, setTrayTab] = usePersistentState<'day' | 'all'>('myday-tray', 'day');
  const customRoutines = useSettings((s) => s.customRoutines);
  const [scope, setScope] = usePersistentState<'mine' | 'team'>('myday-scope', 'mine');
  const [trayOrder, setTrayOrder] = usePersistentState<string[]>('myday-tray-order', []);
  const [trayOverId, setTrayOverId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  /** Phones show one panel at a time: the schedule, or the tasks still to place. */
  const [phonePanel, setPhonePanel] = useState<'schedule' | 'tray'>('schedule');
  const [drag, setDrag] = useState<{ id: string; mode: 'move' | 'resize'; originY: number; delta: number; overTray: boolean } | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [now, setNow] = useState(() => new Date());
  const gridRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fillDay = useFillHeight((el) => (scrollRef.current = el));
  const date = parseDate(day)!;
  const today = isToday(date);

  const routineTemplate = useMemo(() => getRoutineById(activeRoutine?.routineId, customRoutines), [activeRoutine?.routineId, customRoutines]);
  const resolvedRoutine = useMemo(
    () => (routineTemplate && activeRoutine?.showOnToday ? resolveRoutineDay(routineTemplate, date, activeRoutine) : null),
    [routineTemplate, activeRoutine, date],
  );
  const wakingRoutineBlocks = useMemo(
    () => (resolvedRoutine ? resolvedRoutine.blocks.filter((b) => b.enabled && b.category !== 'sleep') : []),
    [resolvedRoutine],
  );
  const dayChecked = useMemo(() => new Set(routineCheckins[day] ?? []), [routineCheckins, day]);
  

  // Meetings from imported calendars: read-only, beside the tasks.
  const external = useExternalDay(day);
  const timedEvents = useMemo(() => external.filter((e) => !e.allDay), [external]);
  const allDayEvents = useMemo(() => external.filter((e) => e.allDay), [external]);

  const scheduled = useMemo(() => tasks.filter((t) => t.scheduledAt?.startsWith(day)), [tasks, day]);
  const gridStartHour = useMemo(() => {
    let minH = START_HOUR;
    for (const b of wakingRoutineBlocks) minH = Math.min(minH, Math.floor(b.startMin / 60));
    for (const t of scheduled) minH = Math.min(minH, Math.floor(slotOf(t).start / 60));
    for (const e of timedEvents) minH = Math.min(minH, Math.floor(e.from / 60));
    return minH;
  }, [wakingRoutineBlocks, timedEvents, scheduled]);
  const gridEndHour = useMemo(() => {
    let maxH = END_HOUR;
    for (const b of wakingRoutineBlocks) maxH = Math.max(maxH, Math.ceil(b.endMin / 60));
    for (const t of scheduled) maxH = Math.max(maxH, Math.ceil((slotOf(t).start + slotOf(t).length) / 60));
    for (const e of timedEvents) maxH = Math.max(maxH, Math.ceil(e.to / 60));
    return Math.min(24, maxH);
  }, [wakingRoutineBlocks, timedEvents, scheduled]);
  /** Keep a dragged block on the grid as it is now, which can be longer than the usual day. */
  const onGrid = (m: number, len: number) => clampStart(m, len, gridStartHour * 60, gridEndHour * 60);

  const dynamicBands = useMemo(
    () => [
      { from: gridStartHour, to: 12, label: 'Morning', icon: Sunrise, tint: 'bg-amber-500/[0.04]' },
      { from: 12, to: 17, label: 'Afternoon', icon: Sun, tint: 'bg-sky-500/[0.035]' },
      { from: 17, to: gridEndHour, label: 'Evening', icon: Moon, tint: 'bg-indigo-500/[0.05]' },
    ],
    [gridStartHour, gridEndHour],
  );

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    // Open at the current time (or 8:00) rather than at the top of the day.
    const minutes = today ? now.getHours() * 60 + now.getMinutes() - 60 : 8 * 60;
    scrollRef.current?.scrollTo({ top: Math.max(0, (minutes - gridStartHour * 60) * PX_PER_MIN) });
    // Only when the day changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day, gridStartHour]);

  const { placed, placedEvents } = useMemo(() => {
    const items: (Slot & ({ task: Task; event?: undefined } | { task?: undefined; event: ExternalDayEvent }))[] = [
      ...scheduled.map((t) => ({ task: t, ...slotOf(t) })),
      ...timedEvents.map((e) => ({ event: e, start: Math.min(e.from, 1440 - SNAP), length: Math.max(SNAP, e.to - e.from) })),
    ];
    const laid = layout(items);
    return { placed: laid.filter((x) => x.task !== undefined), placedEvents: laid.filter((x) => x.event !== undefined) };
  }, [scheduled, timedEvents]);
  const fileDrop = useDropTarget({ accept: [], files: importCalendars });

  const rolloverTasks = useMemo(
    () => (today ? tasks.filter((t) => t.status !== 'done' && t.scheduledAt && t.scheduledAt.slice(0, 10) < day) : []),
    [tasks, today, day],
  );
  const dayMeetings = useMemo(
    () => (teamMode ? team.meetings.filter((m) => m.date === day) : []),
    [teamMode, team.meetings, day],
  );
  const rollOverAll = async () => {
    const entry = await bulkUpdateTasks(rolloverTasks.map((t) => t.id), (t) => ({ scheduledAt: null, dueDate: t.dueDate && t.dueDate < day ? day : t.dueDate }), 'roll over unfinished tasks');
    toast(`Rolled over ${rolloverTasks.length} unfinished ${rolloverTasks.length === 1 ? 'task' : 'tasks'} to today`, { tone: 'success', action: undoChange(entry) });
  };

  const tray = useMemo(() => {
    const open = tasks.filter((t) => {
      if (t.status === 'done' || t.scheduledAt?.startsWith(day)) return false;
      if (teamMode && scope === 'mine') {
        const resp = responsibleId(t, projectById, team.meId);
        if (resp && team.meId && resp !== team.meId) return false;
      }
      return true;
    });
    const q = query.trim().toLowerCase();
    const list =
      trayTab === 'day'
        ? open.filter((t) => t.dueDate === day || (today && (isOverdue(t) || t.status === 'in_progress')))
        : open.filter((t) => !q || t.title.toLowerCase().includes(q));
    const orderIdx = new Map(trayOrder.map((id, i) => [id, i]));
    return list
      .sort((a, b) => {
        const ai = orderIdx.get(a.id);
        const bi = orderIdx.get(b.id);
        if (ai !== undefined && bi !== undefined) return ai - bi;
        if (ai !== undefined) return -1;
        if (bi !== undefined) return 1;
        return PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority] || (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9');
      })
      .slice(0, trayTab === 'all' ? 40 : 100);
  }, [tasks, day, today, trayTab, query, trayOrder, teamMode, scope, projectById, team.meId]);

  const reorderTray = (fromId: string, toId: string) => {
    if (fromId === toId) return;
    const ids = tray.map((t) => t.id);
    const fromIdx = ids.indexOf(fromId);
    const toIdx = ids.indexOf(toId);
    if (fromIdx === -1 || toIdx === -1) return;
    const next = [...ids];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setTrayOrder(next);
  };

  const moveTrayBy = (id: string, delta: -1 | 1) => {
    const ids = tray.map((t) => t.id);
    const idx = ids.indexOf(id);
    const target = idx + delta;
    if (idx === -1 || target < 0 || target >= ids.length) return;
    const next = [...ids];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    setTrayOrder(next);
  };

  const plannedMinutes = scheduled.filter((t) => t.status !== 'done').reduce((s, t) => s + lengthOf(t), 0);
  const doneCount = scheduled.filter((t) => t.status === 'done').length;

  const schedule = async (task: Task, minutes: number | null, announce = true, length?: number) => {
    const start = minutes === null ? 0 : onGrid(snap(minutes), length ?? lengthOf(task));
    const entry = await updateTask(task.id, {
      scheduledAt: minutes === null ? null : atOf(day, start),
      ...(length ? { scheduledMinutes: length } : {}),
    });
    if (announce)
      toast(minutes === null ? 'Taken off the day' : `Planned for ${clock(start)}`, {
        description: task.title,
        action: undoChange(entry),
      });
  };

  const nextFree = (task: Task) => findFreeSlot(tasks, day, task, today ? now : null, busyRanges(external));

  const placeNext = (task: Task) => {
    const slot = nextFree(task);
    if (!slot) return void toast('No free time left on this day', { description: 'Drag it onto a time, or plan it for another day.' });
    void schedule(task, slot.start, true, slot.length < lengthOf(task) ? slot.length : undefined);
  };

  const minutesAtY = (clientY: number) => {
    const rect = gridRef.current!.getBoundingClientRect();
    return gridStartHour * 60 + (clientY - rect.top) / PX_PER_MIN;
  };

  /* Pointer drag for cards already on the day. */
  const onPointerDown = (e: React.PointerEvent, id: string, mode: 'move' | 'resize') => {
    if (e.button !== 0) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({ id, mode, originY: e.clientY, delta: 0, overTray: false });
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const overTray = !!document.elementsFromPoint(e.clientX, e.clientY).some((el) => (el as HTMLElement).dataset?.tray === 'true');
    setDrag({ ...drag, delta: snap((e.clientY - drag.originY) / PX_PER_MIN), overTray });
  };
  const onPointerUp = async () => {
    if (!drag) return;
    const d = drag;
    setDrag(null);
    const p = placed.find((x) => x.task.id === d.id);
    if (!p) return;
    if (d.mode === 'move' && d.overTray) return void schedule(p.task, null);
    if (d.delta === 0) return openTask(d.id);
    if (d.mode === 'move') return void schedule(p.task, p.start + d.delta, false);
    // The end stops at midnight: a day's grid has nowhere to show the rest.
    const minutes = Math.min(24 * 60 - p.start, Math.max(SNAP, p.length + d.delta));
    await updateTask(d.id, { scheduledMinutes: minutes });
  };

  /* Native drag from the tray onto the day (with dragStore fallback for WKWebView / Safari). */
  const onDragOver = (e: React.DragEvent) => {
    const active = getDragging();
    const isTask = active?.kind === 'task' || Array.from(e.dataTransfer.types).includes(TASK_MIME);
    if (!isTask) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setHover(onGrid(snap(minutesAtY(e.clientY)), MIN_MINUTES));
  };
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const id = e.dataTransfer.getData(TASK_MIME) || droppedItem(e)?.id;
    setHover(null);
    setTrayOverId(null);
    endDrag();
    const task = id ? tasks.find((t) => t.id === id) : undefined;
    if (task) void schedule(task, minutesAtY(e.clientY));
  };

  const go = (n: number) => setDay(toISODate(addDays(date, n)));
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const height = (gridEndHour - gridStartHour) * HOUR_PX;

  return (
    <div onPointerMove={onPointerMove} onPointerUp={() => void onPointerUp()} onPointerCancel={() => setDrag(null)} {...fileDrop.props} className={cn('rounded-lg', fileDrop.over && 'ring-2 ring-primary/50 ring-offset-4 ring-offset-background')}>
      <PageHeader
        icon={<Sun />}
        title={today ? 'Today' : format(date, 'EEEE')}
        description={`${format(date, 'EEEE d MMMM')} · ${pluralize(scheduled.length - doneCount, 'thing')} planned · ${formatHours(plannedMinutes / 60)}${doneCount ? ` · ${doneCount} done` : ''}`}
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              onClick={() => {
                const first = placed.filter((x) => x.task.status !== 'done').sort((a, b) => a.start - b.start)[0]?.task;
                if (first && !pomodoroStore.get().taskId) pomodoroStore.set({ taskId: first.id });
                navigate('focus');
              }}
              title="Full-screen focus with a Pomodoro timer (F)"
            >
              <Crosshair /> Focus mode
            </Button>
            <Button variant="outline" size="sm" data-keys="G I" onClick={() => navigate('briefing')} title="Morning briefing (G I)">
              <Newspaper /> Briefing
            </Button>
            <Button variant="outline" size="sm" data-keys="G E" onClick={() => navigate('shutdown')} title="Evening shutdown (G E)">
              <MoonStar /> Shutdown
            </Button>
            {routineTemplate && activeRoutine ? (
              <Button
                variant={activeRoutine.showOnToday ? 'secondary' : 'outline'}
                size="sm"
                onClick={() => updateSettings({ activeRoutine: { ...activeRoutine, showOnToday: !activeRoutine.showOnToday } })}
                title={`Toggle ${routineTemplate.name} routine overlay on Today`}
              >
                <CalendarClock /> {routineTemplate.name}
              </Button>
            ) : routinesOn && (
              <Button variant="outline" size="sm" onClick={() => navigate('routines')} title="Browse daily routines, or build your own (G U)">
                <CalendarClock /> Routines
              </Button>
            )}
            <span className="mx-0.5 hidden h-5 w-px bg-border sm:block" />
            <Button variant="outline" size="icon-sm" onClick={() => go(-1)} aria-label="Previous day">
              <ChevronLeft />
            </Button>
            <Button variant={today ? 'secondary' : 'outline'} size="sm" onClick={() => setDay(toISODate(new Date()))} aria-pressed={today}>
              Today
            </Button>
            <Button variant="outline" size="icon-sm" onClick={() => go(1)} aria-label="Next day">
              <ChevronRight />
            </Button>
            <Input type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} className="hidden h-8 w-[9.5rem] items-center text-xs sm:inline-flex" aria-label="Pick a day" />
          </div>
        }
      />

      <PinnedWisdom place="today" className="-mt-2 mb-3" />
      <MyTeamStrip />
      <WellnessStrip />
      {routineTemplate && activeRoutine && resolvedRoutine && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card px-3 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <CalendarClock className="size-3.5 shrink-0 text-primary" />
            <span className="font-semibold text-foreground">{routineTemplate.name}</span>
            <span className="text-muted-foreground">· {resolvedRoutine.dayType}</span>
            {today && (() => {
              const cur = wakingRoutineBlocks.find((b) => nowMinutes >= b.startMin && nowMinutes < b.endMin);
              const next = !cur ? wakingRoutineBlocks.find((b) => b.startMin > nowMinutes) : null;
              if (cur) {
                return (
                  <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[0.68rem] font-medium text-primary">
                    Now: {cur.activity}
                  </span>
                );
              }
              if (next) {
                return (
                  <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[0.68rem] text-muted-foreground">
                    Next {fmtMin(next.startMin)}: {next.activity}
                  </span>
                );
              }
              return null;
            })()}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-[0.7rem]"
              onClick={() =>
                updateSettings({
                  activeRoutine: { ...activeRoutine, mode: activeRoutine.mode === 'anchors' ? 'full' : 'anchors' },
                })
              }
            >
              {activeRoutine.mode === 'anchors' ? `Anchors (Wk ${activeRoutine.weekNumber})` : 'Full day'}
            </Button>
            <Button variant="outline" size="sm" className="h-6 px-2 text-[0.7rem]" onClick={() => navigate('routines')}>
              Customize
            </Button>
          </div>
        </div>
      )}
      {rolloverTasks.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs">
          <span>
            <strong>{rolloverTasks.length}</strong> unfinished {rolloverTasks.length === 1 ? 'task' : 'tasks'} still scheduled on earlier days.
          </span>
          <Button size="sm" variant="outline" onClick={() => void rollOverAll()}>
            Roll over to today
          </Button>
        </div>
      )}
      {dayMeetings.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border bg-card px-3 py-2 text-xs">
          <span className="font-medium text-muted-foreground">Meetings on {today ? 'today' : format(date, 'd MMM')}:</span>
          {dayMeetings.map((m) => (
            <button
              key={m.id}
              onClick={() => navigate('team')}
              className="rounded-md bg-muted px-2 py-0.5 font-medium hover:bg-accent cursor-pointer"
            >
              {m.title}
            </button>
          ))}
        </div>
      )}
      {allDayEvents.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border bg-card px-3 py-2 text-xs">
          <span className="font-medium text-muted-foreground">All day:</span>
          {allDayEvents.map((e) => (
            <span key={e.key} className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-md bg-muted px-2 py-0.5 font-medium" title={`${e.title} (${e.calendar.name})`}>
              <span className="size-2 shrink-0 rounded-full" style={{ background: e.calendar.color }} />
              <span className="truncate">{e.title}</span>
            </span>
          ))}
        </div>
      )}
      <div className="mb-3 lg:hidden">
        <Segmented<'schedule' | 'tray'>
          value={phonePanel}
          onChange={setPhonePanel}
          options={[
            { value: 'schedule', label: 'Schedule' },
            { value: 'tray', label: `Not scheduled ${tray.length}` },
          ]}
        />
      </div>
      <div className="grid gap-3 lg:grid-cols-[320px_1fr]">
        {/* Tray: beside the day on wide screens; on phones it is the "To place" tab. */}
        <Card ref={fillHeight} data-tray="true" className={cn('flex max-h-[75vh] flex-col overflow-hidden lg:order-1 lg:flex lg:h-[var(--fill)] lg:min-h-[320px] lg:max-h-none', phonePanel !== 'tray' && 'hidden', drag?.overTray && 'ring-2 ring-primary/50')}>
          <div className="space-y-2 border-b p-3" data-tray="true">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold">Not scheduled yet</p>
              {teamMode && (
                <Segmented<'mine' | 'team'>
                  size="sm"
                  value={scope}
                  onChange={setScope}
                  options={[
                    { value: 'mine', label: 'My work' },
                    { value: 'team', label: 'My team' },
                  ]}
                />
              )}
            </div>
            <Segmented
              size="sm"
              value={trayTab}
              onChange={setTrayTab}
              options={[
                { value: 'day', label: today ? 'Today & overdue' : 'Due this day' },
                { value: 'all', label: 'All open' },
              ]}
            />
            {trayTab === 'all' && (
              <div className="relative">
                <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a task…" className="h-7 pl-7 text-xs" />
              </div>
            )}
            <p data-guide={drag?.overTray ? undefined : true} className="text-[0.68rem] text-muted-foreground">{drag?.overTray ? 'Let go to take it off the day' : 'Drag onto the day, or press + for the next free slot.'}</p>
          </div>
          <div className="flex-1 space-y-1.5 overflow-y-auto p-2" data-tray="true">
            {tray.length === 0 && <p className="p-4 text-center text-xs text-muted-foreground">{trayTab === 'day' ? 'Nothing waiting. Switch to All open to pull in more.' : 'No matching tasks.'}</p>}
            {tray.map((t, idx) => {
              const home = homeOf(t);
              const Icon = home ? CATEGORY_ICON[home.category] : CircleDot;
              return (
                <div
                  key={t.id}
                  {...draggableProps({ kind: 'task', id: t.id, label: t.title })}
                  onDragOver={(e) => {
                    const active = getDragging();
                    if (active?.kind !== 'task' || active.id === t.id) return;
                    e.preventDefault();
                    e.stopPropagation();
                    setTrayOverId(t.id);
                  }}
                  onDragLeave={() => setTrayOverId((cur) => (cur === t.id ? null : cur))}
                  onDrop={(e) => {
                    const item = droppedItem(e);
                    setTrayOverId(null);
                    if (item?.kind === 'task' && item.id !== t.id) {
                      e.preventDefault();
                      e.stopPropagation();
                      reorderTray(item.id, t.id);
                      endDrag();
                    }
                  }}
                  onDragEnd={() => {
                    setHover(null);
                    setTrayOverId(null);
                    endDrag();
                  }}
                  className={cn(
                    'group flex cursor-grab items-center gap-1.5 rounded-lg border bg-card p-2 shadow-[var(--shadow-soft)] transition-all hover:-translate-y-px hover:shadow-[var(--shadow-float)] active:cursor-grabbing',
                    trayOverId === t.id && 'ring-2 ring-inset ring-primary/50',
                  )}
                >
                  <GripVertical className="size-3.5 shrink-0 text-muted-foreground/50" />
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-md" style={{ background: `${t.color || home?.color || '#8b8d98'}1f`, color: t.color || home?.color || '#8b8d98' }}>
                    <Icon className="size-3.5" />
                  </span>
                  <button onClick={() => openTask(t.id)} className="min-w-0 flex-1 text-left cursor-pointer" title={t.title}>
                    <span className="line-clamp-2 text-[0.8rem] font-medium leading-snug">{t.title}</span>
                    <span className="flex items-center gap-1.5 text-[0.68rem] text-muted-foreground">
                      <Clock className="size-3" /> {formatHours(lengthOf(t) / 60)}
                      {isOverdue(t) && <span className="text-red-600 dark:text-red-400">overdue</span>}
                    </span>
                  </button>
                  <div className="flex shrink-0 flex-col opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={(e) => { e.stopPropagation(); moveTrayBy(t.id, -1); }}
                      className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-30 cursor-pointer"
                      aria-label={`Move ${t.title} up`}
                      title="Move up"
                    >
                      <ChevronUp className="size-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === tray.length - 1}
                      onClick={(e) => { e.stopPropagation(); moveTrayBy(t.id, 1); }}
                      className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-30 cursor-pointer"
                      aria-label={`Move ${t.title} down`}
                      title="Move down"
                    >
                      <ChevronDown className="size-3" />
                    </button>
                  </div>
                  <span className="size-2 shrink-0 rounded-full" style={{ background: PRIORITY_META[t.priority].color }} title={`${PRIORITY_META[t.priority].label} priority`} />
                  <button onClick={() => placeNext(t)} className="rounded-md p-1 text-primary hover:bg-primary/10 cursor-pointer" aria-label={`Place ${t.title} in the next free slot`} title="Next free slot">
                    <Plus className="size-4" />
                  </button>
                </div>
              );
            })}
          </div>
          <div className="border-t p-2" data-tray="true">
            <QuickCaptureBar defaults={{ dueDate: day }} placeholder={today ? 'Add something for today' : `Add something for ${format(date, 'EEE d MMM')}`} className="shadow-none" />
          </div>
        </Card>

        {/* The day */}
        <Card className={cn('overflow-hidden lg:order-2 lg:block', phonePanel !== 'schedule' && 'hidden')}>
          {scheduled.length === 0 && (
            <div data-guide className="flex items-center gap-3 border-b bg-muted/30 px-4 py-2.5">
              <Coffee className="size-4 shrink-0 text-muted-foreground" />
              <p className="text-xs text-muted-foreground">
                <span className="font-medium text-foreground">Nothing planned yet.</span> Drag tasks onto a time, press + on one, or double-click a time to add something new.
              </p>
            </div>
          )}
          <div ref={fillDay} tabIndex={0} role="region" aria-label="Day schedule" className="relative overflow-y-auto max-h-[65vh] lg:h-[calc(var(--fill)-2px)] lg:min-h-[320px] lg:max-h-none focus-visible:outline-2 focus-visible:outline-ring">
            <div className="relative flex" style={{ height }}>
              {/* Hour gutter with morning / afternoon / evening bands */}
              <div className="relative w-16 shrink-0 border-r">
                {Array.from({ length: gridEndHour - gridStartHour }, (_, i) => (
                  <div key={i} className="absolute right-2 -translate-y-1/2 text-[0.68rem] tabular-nums text-muted-foreground" style={{ top: i * HOUR_PX }}>
                    {i === 0 ? '' : clock((gridStartHour + i) * 60)}
                  </div>
                ))}
              </div>
              <div
                ref={gridRef}
                data-day-grid="true"
                className="relative flex-1"
                onDragOver={onDragOver}
                onDragLeave={() => setHover(null)}
                onDrop={onDrop}
                onDoubleClick={(e) => {
                  if (e.target !== e.currentTarget && !(e.target as HTMLElement).dataset.slot) return;
                  openQuickAdd({ dueDate: day, scheduledAt: atOf(day, onGrid(snap(minutesAtY(e.clientY)), MIN_MINUTES)) });
                }}
              >
                {dynamicBands.map((b) => (
                  <div key={b.label} data-slot="true" className={cn('absolute inset-x-0', !minimal && b.tint)} style={{ top: (b.from - gridStartHour) * HOUR_PX, height: (b.to - b.from) * HOUR_PX }}>
                    {/* With a routine on the grid its own blocks say what part of the day it is; both labels would sit on each other. */}
                    {!wakingRoutineBlocks.length && <span className="pointer-events-none sticky top-1 ml-2 inline-flex items-center gap-1 rounded-full bg-background/80 px-2 py-0.5 text-[0.65rem] font-medium text-muted-foreground backdrop-blur">
                      <b.icon className="size-3" /> {b.label}
                    </span>}
                  </div>
                ))}
                {Array.from({ length: (gridEndHour - gridStartHour) * 2 }, (_, i) => (
                  <div key={i} data-slot="true" className={cn('absolute inset-x-0 border-t', i % 2 ? 'border-dashed border-border/40' : 'border-border/70')} style={{ top: i * (HOUR_PX / 2) }} />
                ))}

                {/* Active Routine Anchor Bands (non-blocking background guide) */}
                {wakingRoutineBlocks.map((b) => {
                  const cat = ROUTINE_CATEGORIES[b.category];
                  const topPx = (b.startMin - gridStartHour * 60) * PX_PER_MIN;
                  const hPx = Math.max(22, (b.endMin - b.startMin) * PX_PER_MIN - 2);
                  const checked = hasRoutineBlock(dayChecked, b);
                  const canCheck = !(routineTemplate?.noReflectScoring && b.category === 'reflect');
                  const compactBand = b.endMin - b.startMin < 40;
                  return (
                    <div
                      key={b.id}
                      data-slot="true"
                      className={cn(
                        'pointer-events-none absolute inset-x-1.5 z-[5] overflow-hidden rounded-md border',
                        cat.paleOnLight ? 'border-black/25 dark:border-white/15' : 'border-border/60',
                        checked && 'opacity-50',
                      )}
                      style={{
                        top: topPx + 1,
                        height: hPx,
                        backgroundColor: `${cat.fill}14`,
                      }}
                    >
                      <span className="absolute inset-y-0 left-0 w-1" style={{ backgroundColor: cat.fill }} />
                      <div className={cn('flex items-center justify-between gap-1.5 pl-2.5 pr-1.5', compactBand ? 'h-full' : 'py-1')}>
                        <div className="flex min-w-0 items-center gap-1.5">
                          <RoutineCategoryPill category={b.category} compact />
                          <span className={cn('truncate text-[0.72rem] font-medium text-foreground/85', checked && 'line-through')}>
                            {b.activity}
                          </span>
                          <span
                            title={`${BASIS_META[b.basis].label}: ${BASIS_META[b.basis].help}`}
                            className="hidden shrink-0 rounded bg-background/80 px-1 text-[0.6rem] font-semibold text-muted-foreground sm:inline"
                          >
                            {BASIS_META[b.basis].short}
                          </span>
                        </div>
                        <div className="pointer-events-auto flex shrink-0 items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              openQuickAdd({
                                title: b.activity,
                                dueDate: day,
                                scheduledAt: atOf(day, b.startMin),
                                scheduledMinutes: Math.min(180, Math.max(30, b.endMin - b.startMin)),
                              })
                            }
                            className="rounded p-0.5 text-muted-foreground hover:bg-background/90 hover:text-foreground cursor-pointer"
                            title="Add a task in this routine block"
                            aria-label={`Add task in ${b.activity}`}
                          >
                            <Plus className="size-3" />
                          </button>
                          {canCheck && (
                            <button
                              type="button"
                              onClick={() => toggleRoutineCheckin(day, b)}
                              className={cn(
                                'rounded p-0.5 cursor-pointer',
                                checked ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground hover:bg-background/90 hover:text-foreground',
                              )}
                              title={checked ? 'Uncheck routine block' : 'Mark routine block done for today'}
                              aria-label={checked ? `Uncheck ${b.activity}` : `Check ${b.activity}`}
                            >
                              <Check className="size-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}

                {today && nowMinutes >= gridStartHour * 60 && nowMinutes <= gridEndHour * 60 && (
                  <div className="pointer-events-none absolute inset-x-0 z-20 flex items-center" style={{ top: (nowMinutes - gridStartHour * 60) * PX_PER_MIN }}>
                    <span className="-ml-1 size-2.5 rounded-full bg-red-500" />
                    <span className="h-px flex-1 bg-red-500" />
                    <span className="mr-2 rounded bg-red-500 px-1 text-[0.6rem] font-semibold text-white">{clock(nowMinutes)}</span>
                  </div>
                )}

                {hover !== null && (
                  <div className="pointer-events-none absolute inset-x-2 z-10 rounded-lg border-2 border-dashed border-primary/60 bg-primary/10" style={{ top: (hover - gridStartHour * 60) * PX_PER_MIN, height: MIN_MINUTES * PX_PER_MIN }}>
                    <span className="m-1 inline-block rounded bg-primary px-1 text-[0.65rem] font-semibold text-primary-foreground">{clock(hover)}</span>
                  </div>
                )}

                {placedEvents.map(({ event: e, start, length, lane, lanes }) => {
                  const compact = length < 45;
                  const time = `${clock(e.from)}–${e.to === 1440 ? '24:00' : clock(e.to)}`;
                  return (
                    <div
                      key={e.key}
                      className="absolute z-[9] overflow-hidden rounded-lg border border-dashed bg-muted"
                      style={{
                        top: (start - gridStartHour * 60) * PX_PER_MIN + 1,
                        height: length * PX_PER_MIN - 2,
                        left: `calc(${(lane / lanes) * 100}% + 6px)`,
                        width: `calc(${100 / lanes}% - 10px)`,
                        borderColor: e.calendar.color,
                      }}
                      title={`${e.title} · ${time}${e.location ? ` · ${e.location}` : ''} · ${e.calendar.name} (read-only)`}
                    >
                      <span className="absolute inset-y-0 left-0 w-1" style={{ background: e.calendar.color }} />
                      <div className={cn('flex h-full gap-1.5 pl-3 pr-2', compact ? 'items-center' : 'items-start py-1.5')}>
                        <CalendarDays className="size-3.5 shrink-0 text-muted-foreground" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[0.78rem] font-medium leading-tight">{e.title}</p>
                          {!compact && (
                            <p className="mt-0.5 truncate text-[0.68rem] tabular-nums text-muted-foreground">
                              {time}
                              {e.location && ` · ${e.location}`}
                            </p>
                          )}
                        </div>
                        {compact && <span className="shrink-0 text-[0.65rem] tabular-nums text-muted-foreground">{clock(e.from)}</span>}
                      </div>
                    </div>
                  );
                })}

                {placed.map(({ task: t, start, length, lane, lanes }) => {
                  const home = homeOf(t);
                  const color = t.color || home?.color || 'var(--primary)';
                  const Icon = home ? CATEGORY_ICON[home.category] : CircleDot;
                  const dragging = drag?.id === t.id;
                  const s = dragging && drag.mode === 'move' ? onGrid(start + drag.delta, length) : start;
                  const len = dragging && drag.mode === 'resize' ? Math.max(SNAP, length + drag.delta) : length;
                  const done = t.status === 'done';
                  const compact = len < 45;
                  return (
                    <div
                      key={t.id}
                      onPointerDown={(e) => onPointerDown(e, t.id, 'move')}
                      className={cn(
                        'group absolute z-10 cursor-grab touch-none select-none overflow-hidden rounded-lg border bg-card shadow-[var(--shadow-soft)] active:cursor-grabbing',
                        !minimal && 'transition-[top,height,box-shadow,transform] duration-150',
                        dragging && 'z-30 scale-[1.02] shadow-[var(--shadow-float)] ring-2 ring-primary/40',
                        dragging && drag.overTray && 'opacity-50',
                        done && 'opacity-60',
                      )}
                      style={{
                        top: (s - gridStartHour * 60) * PX_PER_MIN + 1,
                        height: len * PX_PER_MIN - 2,
                        left: `calc(${(lane / lanes) * 100}% + 6px)`,
                        width: `calc(${100 / lanes}% - 10px)`,
                      }}
                      role="button"
                      aria-label={`${t.title}, ${clock(s)} to ${clock(s + len)}`}
                    >
                      <span className="absolute inset-y-0 left-0 w-1" style={{ background: color }} />
                      <div className={cn('flex h-full gap-2 pl-3 pr-1.5', compact ? 'items-center py-0.5' : 'items-start py-1.5')}>
                        <span className={cn('flex shrink-0 items-center justify-center rounded-md', compact ? 'size-5' : 'size-7')} style={{ background: `${t.color || home?.color || '#6e56cf'}1f`, color }}>
                          <Icon className={compact ? 'size-3' : 'size-3.5'} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className={cn('truncate text-[0.8rem] font-medium leading-tight', done && 'line-through')}>{t.title}</p>
                          {!compact && (
                            <p className="mt-0.5 flex items-center gap-1.5 truncate text-[0.68rem] text-muted-foreground">
                              {clock(s)}–{clock(s + len)}
                              {home && <span className="truncate">· {home.label}</span>}
                            </p>
                          )}
                        </div>
                        {compact && <span className="shrink-0 text-[0.65rem] tabular-nums text-muted-foreground">{clock(s)}</span>}
                        <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100" onPointerDown={(e) => e.stopPropagation()}>
                          <button
                            onClick={() => void schedule(t, s - 30, false)}
                            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
                            aria-label={`Move ${t.title} 30 minutes earlier`}
                            title="Move 30m earlier"
                          >
                            <ChevronUp className="size-3.5" />
                          </button>
                          <button
                            onClick={() => void schedule(t, s + 30, false)}
                            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
                            aria-label={`Move ${t.title} 30 minutes later`}
                            title="Move 30m later"
                          >
                            <ChevronDown className="size-3.5" />
                          </button>
                          <button
                            onClick={async () => {
                              const entry = await updateTask(t.id, { status: done ? 'todo' : 'done' });
                              if (!done) toast('Done', { description: t.title, tone: 'success', action: undoChange(entry) });
                            }}
                            className="rounded p-1 text-muted-foreground hover:bg-emerald-500/15 hover:text-emerald-600 cursor-pointer"
                            aria-label={done ? `Reopen ${t.title}` : `Mark ${t.title} done`}
                            title={done ? 'Reopen' : 'Done'}
                          >
                            {done ? <Undo2 className="size-3.5" /> : <Check className="size-3.5" />}
                          </button>
                          {!done && (
                            <button
                              onClick={() => {
                                startPomodoro(t.id);
                                navigate('focus');
                              }}
                              className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
                              aria-label={`Focus on ${t.title}`}
                              title="Start a focus session"
                            >
                              <Play className="size-3.5" />
                            </button>
                          )}
                          <button onClick={() => void schedule(t, null)} className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer" aria-label={`Take ${t.title} off the day`} title="Take off the day">
                            <X className="size-3.5" />
                          </button>
                        </div>
                      </div>
                      <span onPointerDown={(e) => onPointerDown(e, t.id, 'resize')} className="absolute inset-x-0 bottom-0 h-1.5 cursor-ns-resize hover:bg-primary/20" aria-hidden />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </Card>
      </div>
      <p data-guide data-below-fill className="mt-2 text-[0.7rem] text-muted-foreground">
        Drag a card to another time, drag its bottom edge to change how long it takes, or drag it back to the list to take it off the day.
      </p>
    </div>
  );
}
