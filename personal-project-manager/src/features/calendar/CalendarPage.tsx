import { useMemo, useRef } from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import listPlugin from '@fullcalendar/list';
import interactionPlugin from '@fullcalendar/interaction';
import type { EventClickArg, EventDropArg, EventInput } from '@fullcalendar/core';
import { addDays } from 'date-fns';
import { Calendar as CalendarIcon, Folder } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { MultiSelect } from '@/components/common/MultiSelect';
import { ProjectDot } from '@/components/common/badges';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/checkbox';
import { useWorkspace } from '@/hooks/useData';
import { usePersistentState } from '@/hooks/usePersistentState';
import { navigate } from '@/hooks/useRoute';
import { updateProject, updateTask } from '@/db/repository';
import { openQuickAdd, openTask } from '@/store/ui';
import { useSettings } from '@/store/settings';
import { PRIORITY_META } from '@/lib/constants';
import { parseDate, toISODate } from '@/lib/utils';

/** Calendar with month, week, day and agenda views of tasks, deadlines and milestones. */
export default function CalendarPage() {
  const { tasks, projects, projectById } = useWorkspace();
  const weekStartsOn = useSettings((s) => s.weekStartsOn);
  const [projectIds, setProjectIds] = usePersistentState<string[]>('calendar-projects', []);
  const [showSpans, setShowSpans] = usePersistentState('calendar-spans', false);
  const [showDone, setShowDone] = usePersistentState('calendar-done', true);
  const ref = useRef<FullCalendar>(null);

  const events = useMemo<EventInput[]>(() => {
    const inScope = (pid: string | null) => !projectIds.length || projectIds.includes(pid ?? 'none');
    const out: EventInput[] = [];
    tasks.forEach((t) => {
      if (!t.dueDate || !inScope(t.projectId) || (!showDone && t.status === 'done')) return;
      const color = t.milestone ? '#d4a017' : (t.projectId && projectById.get(t.projectId)?.color) || '#8b8d98';
      const spanStart = showSpans && t.startDate && t.startDate < t.dueDate ? t.startDate : t.dueDate;
      out.push({
        id: `task:${t.id}`,
        title: `${t.milestone ? '◆ ' : ''}${t.status === 'done' ? '✓ ' : ''}${t.title}`,
        start: spanStart,
        end: toISODate(addDays(parseDate(t.dueDate)!, 1)),
        allDay: true,
        backgroundColor: t.status === 'done' ? `${color}55` : color,
        borderColor: t.priority === 'critical' && t.status !== 'done' ? PRIORITY_META.critical.color : 'transparent',
        textColor: '#fff',
        extendedProps: { kind: 'task', id: t.id },
        classNames: t.status === 'done' ? ['opacity-70'] : [],
      });
    });
    projects.forEach((p) => {
      if (!p.endDate || !inScope(p.id) || p.status === 'cancelled') return;
      out.push({
        id: `project:${p.id}`,
        title: `⚑ ${p.name} deadline`,
        start: p.endDate,
        allDay: true,
        backgroundColor: 'transparent',
        borderColor: p.color,
        textColor: p.color,
        extendedProps: { kind: 'project', id: p.id },
        classNames: ['!border', '!font-semibold'],
      });
    });
    return out;
  }, [tasks, projects, projectById, projectIds, showSpans, showDone]);

  const onClick = (arg: EventClickArg) => {
    const { kind, id } = arg.event.extendedProps as { kind: string; id: string };
    if (kind === 'task') openTask(id);
    else navigate('projects', id);
  };

  const onDrop = async (arg: EventDropArg) => {
    const { kind, id } = arg.event.extendedProps as { kind: string; id: string };
    const days = arg.delta.days + arg.delta.months * 30 + arg.delta.years * 365;
    if (kind === 'task') {
      const t = tasks.find((x) => x.id === id);
      if (!t?.dueDate) return;
      await updateTask(id, {
        dueDate: toISODate(addDays(parseDate(t.dueDate)!, days)),
        startDate: t.startDate ? toISODate(addDays(parseDate(t.startDate)!, days)) : null,
      });
    } else {
      const p = projectById.get(id);
      if (p?.endDate) await updateProject(id, { endDate: toISODate(addDays(parseDate(p.endDate)!, days)) });
    }
  };

  return (
    <div>
      <PageHeader icon={<CalendarIcon />} title="Calendar" description="Tasks, deadlines and milestones · drag to reschedule, click a day to add a task" />
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <MultiSelect
          label="Projects"
          icon={<Folder />}
          options={projects.map((p) => ({ value: p.id, label: <span className="inline-flex items-center gap-2"><ProjectDot color={p.color} />{p.name}</span> }))}
          selected={projectIds}
          onChange={setProjectIds}
        />
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <Switch checked={showSpans} onCheckedChange={setShowSpans} /> Show start → due spans
        </label>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <Switch checked={showDone} onCheckedChange={setShowDone} /> Show completed
        </label>
        <span className="ml-auto flex items-center gap-3 text-[0.7rem] text-muted-foreground">
          <span>◆ Milestone</span>
          <span>⚑ Project deadline</span>
          <span>✓ Done</span>
        </span>
      </div>
      <Card className="p-3 sm:p-4">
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
          editable
          eventDurationEditable={false}
          eventClick={onClick}
          eventDrop={(a) => void onDrop(a)}
          dateClick={(a) => openQuickAdd({ dueDate: a.dateStr.slice(0, 10) })}
          nowIndicator
          weekNumbers={false}
          eventDisplay="block"
        />
      </Card>
    </div>
  );
}
