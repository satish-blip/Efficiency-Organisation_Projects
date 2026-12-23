import { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { AlarmClock, Bell, CalendarCheck2, CalendarClock, Check, ChevronDown, ChevronUp, GripVertical, Hourglass, MoonStar, Newspaper, PauseCircle, Play, TrendingDown } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { PriorityBadge, ProjectDot, ProjectStatusBadge } from '@/components/common/badges';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { useWorkspace } from '@/hooks/useData';
import { navigate } from '@/hooks/useRoute';
import { updateTask } from '@/db/repository';
import { buildBriefing, type PlanItem } from '@/lib/briefing';
import { draggableProps, droppedItem, endDrag, getDragging } from '@/lib/drag';
import { usePersistentState } from '@/hooks/usePersistentState';
import { planManyToday } from '@/lib/dropActions';
import { cn, formatHours, pluralize } from '@/lib/utils';
import { useSettings } from '@/store/settings';
import { startPomodoro } from '@/store/timer';
import { toast } from '@/store/toast';
import { openTask } from '@/store/ui';

function greeting(d: Date): string {
  const h = d.getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

function PlanRow({
  item,
  index,
  total,
  over,
  onDragOverRow,
  onDragLeaveRow,
  onDropRow,
  onMove,
}: {
  item: PlanItem;
  index: number;
  total?: number;
  over?: boolean;
  onDragOverRow?: () => void;
  onDragLeaveRow?: () => void;
  onDropRow?: (fromId: string) => void;
  onMove?: (delta: -1 | 1) => void;
}) {
  const { projectById } = useWorkspace();
  const t = item.task;
  const p = t.projectId ? projectById.get(t.projectId) : undefined;
  return (
    <li
      {...draggableProps({ kind: 'task', id: t.id, label: t.title })}
      onDragOver={(e) => {
        if (!onDropRow) return;
        const active = getDragging();
        if (active?.kind !== 'task' || active.id === t.id) return;
        e.preventDefault();
        onDragOverRow?.();
      }}
      onDragLeave={() => onDragLeaveRow?.()}
      onDrop={(e) => {
        if (!onDropRow) return;
        const d = droppedItem(e);
        if (d?.kind === 'task' && d.id !== t.id) {
          e.preventDefault();
          onDropRow(d.id);
          endDrag();
        }
      }}
      className={cn(
        'group flex cursor-grab items-center gap-2.5 px-4 py-2.5 hover:bg-accent/40 active:cursor-grabbing',
        over && 'bg-primary/5 ring-2 ring-inset ring-primary/40',
      )}
    >
      <GripVertical className="size-3.5 shrink-0 text-muted-foreground/40" />
      <span className="w-5 shrink-0 text-center text-xs font-semibold tabular-nums text-muted-foreground">{index + 1}</span>
      <button
        onClick={async () => {
          await updateTask(t.id, { status: 'done' });
          toast('Done', { description: t.title, tone: 'success', action: { label: 'Undo', onClick: () => void updateTask(t.id, { status: t.status, progress: t.progress }) } });
        }}
        className="flex size-4 shrink-0 items-center justify-center rounded-full border-2 border-muted-foreground/40 text-transparent hover:border-emerald-600 hover:text-emerald-600 cursor-pointer"
        aria-label={`Mark ${t.title} done`}
      >
        <Check className="size-2.5" strokeWidth={4} />
      </button>
      <button onClick={() => openTask(t.id)} className="min-w-0 flex-1 text-left cursor-pointer">
        <span className="block truncate text-[0.85rem] font-medium">{t.title}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[0.68rem] text-muted-foreground">
          {p && (
            <span className="inline-flex items-center gap-1">
              <ProjectDot color={p.color} /> {p.name}
            </span>
          )}
          {item.reasons.map((r) => (
            <span key={r} className={cn('rounded px-1.5 py-px', r.startsWith('Overdue') ? 'bg-red-500/10 text-red-600 dark:text-red-400' : r === 'Due today' ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300' : 'bg-muted')}>
              {r}
            </span>
          ))}
        </span>
      </button>
      {onMove && (
        <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
          <button
            type="button"
            disabled={index === 0}
            onClick={() => onMove(-1)}
            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-30 cursor-pointer"
            aria-label={`Move ${t.title} up`}
            title="Move up"
          >
            <ChevronUp className="size-3.5" />
          </button>
          <button
            type="button"
            disabled={total !== undefined && index >= total - 1}
            onClick={() => onMove(1)}
            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-30 cursor-pointer"
            aria-label={`Move ${t.title} down`}
            title="Move down"
          >
            <ChevronDown className="size-3.5" />
          </button>
        </div>
      )}
      <PriorityBadge priority={t.priority} task={t} compact />
      <span className="w-10 text-right text-[0.7rem] tabular-nums text-muted-foreground">{formatHours(item.hours)}</span>
      <button onClick={() => { startPomodoro(t.id); navigate('focus'); }} className="rounded p-1 text-muted-foreground opacity-0 hover:bg-accent hover:text-foreground group-hover:opacity-100 focus:opacity-100 cursor-pointer" aria-label={`Focus on ${t.title}`} title="Start a focus session">
        <Play className="size-3.5" />
      </button>
    </li>
  );
}

/**
 * The daily briefing: a short read of where things stand and a ranked plan for today that fits
 * the hours you set. Opened from the sidebar, with G then I, or from the morning notification.
 */
export function BriefingPage() {
  const { tasks, projects, progress, projectById } = useWorkspace();
  const s = useSettings((x) => x);
  const [now] = useState(() => new Date());
  const b = useMemo(() => buildBriefing(tasks, projects, progress, s.dailyHours, now), [tasks, projects, progress, s.dailyHours, now]);
  const [showLater, setShowLater] = useState(false);
  const [planOrder, setPlanOrder] = usePersistentState<string[]>('briefing-plan-order', []);
  const [overId, setOverId] = useState<string | null>(null);

  const orderedPlan = useMemo(() => {
    if (!planOrder.length) return b.plan;
    const idx = new Map(planOrder.map((id, i) => [id, i]));
    return [...b.plan].sort((a, c) => (idx.get(a.task.id) ?? 9999) - (idx.get(c.task.id) ?? 9999));
  }, [b.plan, planOrder]);

  const reorderPlan = (fromId: string, toId: string) => {
    const ids = orderedPlan.map((i) => i.task.id);
    const fi = ids.indexOf(fromId);
    const ti = ids.indexOf(toId);
    if (fi === -1 || ti === -1 || fi === ti) return;
    const next = [...ids];
    const [m] = next.splice(fi, 1);
    next.splice(ti, 0, m);
    setPlanOrder(next);
  };

  const movePlanBy = (id: string, delta: -1 | 1) => {
    const ids = orderedPlan.map((i) => i.task.id);
    const i = ids.indexOf(id);
    const t = i + delta;
    if (i === -1 || t < 0 || t >= ids.length) return;
    const next = [...ids];
    const [m] = next.splice(i, 1);
    next.splice(t, 0, m);
    setPlanOrder(next);
  };

  const headline = [
    b.dueToday ? `${pluralize(b.dueToday, 'task')} due today` : 'nothing due today',
    b.overdue ? `${b.overdue} overdue` : '',
    b.atRisk.length ? `${pluralize(b.atRisk.length, 'project')} slipping` : '',
  ].filter(Boolean);

  return (
    <div className="space-y-4">
      <PageHeader icon={<Newspaper />} title="Briefing" description={`${format(now, 'EEEE d MMMM')} · what is going on, what is waiting, and what to do first`}
        actions={
          <Button variant="outline" size="sm" onClick={() => navigate('shutdown')} title="Evening shutdown (G E)">
            <MoonStar /> Evening shutdown
          </Button>
        }
      />

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-4 p-5" style={{ background: 'linear-gradient(135deg, color-mix(in oklab, var(--primary) 9%, transparent), transparent 65%)' }}>
          <div className="min-w-0 flex-1">
            <p className="text-lg font-semibold tracking-tight">
              {greeting(now)}, {s.ownerName}.
            </p>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Today: {headline.join(', ')}.{b.doneYesterday ? ` You finished ${pluralize(b.doneYesterday, 'task')} yesterday.` : ''}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-center">
            {[
              { label: 'Due today', value: b.dueToday, tone: b.dueToday ? 'text-amber-600 dark:text-amber-400' : '' },
              { label: 'Overdue', value: b.overdue, tone: b.overdue ? 'text-red-600 dark:text-red-400' : '' },
              { label: 'Planned', value: formatHours(b.scheduledHours), tone: '' },
              { label: 'Suggested', value: formatHours(b.planHours), tone: 'text-muted-foreground' },
              { label: 'Waiting', value: b.waiting.length, tone: '' },
            ].map((m) => (
              <div key={m.label} className="min-w-[78px] rounded-lg border bg-card px-3 py-2">
                <p className={cn('text-lg font-semibold tabular-nums', m.tone)}>{m.value}</p>
                <p className="text-[0.65rem] text-muted-foreground">{m.label}</p>
              </div>
            ))}
          </div>
        </div>
      </Card>

      {/* minmax(0,1fr) + min-w-0: long titles wrap or truncate instead of widening the page on phones. */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] xl:items-start [&>*]:min-w-0">
        <Card>
          <CardHeader className="flex-wrap">
            <div>
              <CardTitle>Suggested plan for today</CardTitle>
              <CardDescription>
                Not on Today until you press Plan on Today. Ranked by what is overdue, due soon, already started, important, or holding up other work. Fits {formatHours(s.dailyHours)} (change it in Settings).
              </CardDescription>
            </div>
            {orderedPlan.length > 0 && (
              <Button size="sm" onClick={() => void planManyToday(orderedPlan.map((i) => i.task.id))}>
                <CalendarCheck2 /> Plan on Today
              </Button>
            )}
          </CardHeader>
          {orderedPlan.length === 0 ? (
            <CardContent>
              <p className="text-sm text-muted-foreground">Nothing pressing today. Pick something from your projects, or enjoy the space.</p>
            </CardContent>
          ) : (
            <ol className="divide-y border-t" aria-label="Plan for today">
              {orderedPlan.map((item, i) => (
                <PlanRow
                  key={item.task.id}
                  item={item}
                  index={i}
                  total={orderedPlan.length}
                  over={overId === item.task.id}
                  onDragOverRow={() => setOverId(item.task.id)}
                  onDragLeaveRow={() => setOverId((cur) => (cur === item.task.id ? null : cur))}
                  onDropRow={(fromId) => {
                    setOverId(null);
                    reorderPlan(fromId, item.task.id);
                  }}
                  onMove={(delta) => movePlanBy(item.task.id, delta)}
                />
              ))}
            </ol>
          )}
          {b.later.length > 0 && (
            <div className="border-t px-4 py-2">
              <button onClick={() => setShowLater((v) => !v)} className="text-xs text-muted-foreground hover:text-foreground cursor-pointer">
                {showLater ? 'Hide' : 'Show'} {pluralize(b.later.length, 'more task')} that did not fit today
              </button>
            </div>
          )}
          {showLater && (
            <ol className="divide-y border-t opacity-80" aria-label="Did not fit today">
              {b.later.map((item, i) => (
                <PlanRow key={item.task.id} item={item} index={b.plan.length + i} />
              ))}
            </ol>
          )}
        </Card>

        <div className="space-y-4">
          {b.reminders.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Bell className="size-4 text-primary" /> Reminders today
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1">
                {b.reminders.map((r) => (
                  <button key={`${r.kind}-${r.id}`} onClick={() => (r.kind === 'task' ? openTask(r.id) : navigate('projects', r.id))} className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[0.8rem] hover:bg-accent/60 cursor-pointer">
                    <span className="w-11 shrink-0 tabular-nums text-muted-foreground">{r.at.slice(11, 16)}</span>
                    <span className="truncate">{r.title}</span>
                  </button>
                ))}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Hourglass className="size-4 text-muted-foreground" /> Waiting on something
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1">
              {b.waiting.length === 0 && b.pausedProjects.length === 0 && <p className="text-xs text-muted-foreground">Nothing is stuck.</p>}
              {b.waiting.map(({ task, why }) => (
                <button key={task.id} onClick={() => openTask(task.id)} className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[0.8rem] hover:bg-accent/60 cursor-pointer">
                  <span className="min-w-0 flex-1 truncate">{task.title}</span>
                  <span className="shrink-0 truncate text-[0.68rem] text-muted-foreground" style={{ maxWidth: '45%' }}>{why}</span>
                </button>
              ))}
              {b.pausedProjects.map((p) => (
                <button key={p.id} onClick={() => navigate('projects', p.id)} className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[0.8rem] hover:bg-accent/60 cursor-pointer">
                  <PauseCircle className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                  <ProjectStatusBadge status={p.status} />
                </button>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CalendarClock className="size-4 text-muted-foreground" /> Coming up this week
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1">
              {b.upcoming.length === 0 && <p className="text-xs text-muted-foreground">No deadlines in the next seven days.</p>}
              {b.upcoming.map((u) => (
                <button key={`${u.kind}-${u.id}`} onClick={() => (u.kind === 'task' ? openTask(u.id) : navigate('projects', u.id))} className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[0.8rem] hover:bg-accent/60 cursor-pointer">
                  <ProjectDot color={u.color} />
                  <span className={cn('min-w-0 flex-1 truncate', u.kind === 'project' && 'font-medium')}>{u.title}</span>
                  <span className="shrink-0 text-[0.7rem] text-muted-foreground">{format(u.date, 'EEE d MMM')}</span>
                </button>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
              <CardTitle className="flex items-center gap-2">
                <TrendingDown className="size-4 text-muted-foreground" /> Projects at risk
              </CardTitle>
              <CardDescription>Overdue Critical or High tasks, or behind where their dates say they should be</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {b.atRisk.length === 0 && <p className="text-xs text-muted-foreground">Every active project is on track.</p>}
              {b.atRisk.map((r) => (
                <button key={r.project.id} onClick={() => navigate('projects', r.project.id)} className="block w-full text-left cursor-pointer">
                  <div className="mb-1 flex items-center justify-between gap-2 text-[0.8rem]">
                    <span className="flex min-w-0 items-center gap-1.5 font-medium">
                      <ProjectDot color={projectById.get(r.project.id)?.color} />
                      <span className="truncate">{r.project.name}</span>
                    </span>
                    <span className="shrink-0 text-[0.68rem] text-muted-foreground">
                      {r.reason}
                    </span>
                  </div>
                  <Progress value={r.progress} color={r.project.color} size="sm" label={`${r.project.name} progress`} />
                </button>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>

      <p className="flex flex-wrap items-center gap-1.5 text-[0.72rem] text-muted-foreground">
        <AlarmClock className="size-3.5" />
        {s.briefingNotify && s.notifications ? `This briefing arrives as a notification at ${s.briefingTime} each day while Sundial is open.` : 'Turn on the morning notification in Settings to get this briefing on your computer each day.'}
        <button onClick={() => navigate('settings')} className="text-primary hover:underline cursor-pointer">
          Settings
        </button>
      </p>
    </div>
  );
}
