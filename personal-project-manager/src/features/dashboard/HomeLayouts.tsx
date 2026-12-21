/**
 * Home for the Bento, Orbits and Dock layouts. Same content as the classic Home (what to do next,
 * goals, what is due), arranged differently. Colours come from the design theme's tokens, so every
 * layout works with every theme, light or dark.
 */
import { useMemo, type ReactNode } from 'react';
import { addDays, format, isSameDay, startOfWeek } from 'date-fns';
import { Crosshair, Newspaper, Sun } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Segmented } from '@/components/ui/tabs';
import { FullscreenWrap } from '@/components/common/FullscreenWrap';
import { QuickCaptureBar } from '@/components/common/QuickCaptureBar';
import { useWorkspace } from '@/hooks/useData';
import { usePersistentState } from '@/hooks/usePersistentState';
import { navigate } from '@/hooks/useRoute';
import { useSettings } from '@/store/settings';
import { openTask } from '@/store/ui';
import { startPomodoro } from '@/store/timer';
import { PRIORITY_META, resolveTaskColor } from '@/lib/constants';
import { dashboardStats, goalProgress, isActiveProject, isOverdue } from '@/lib/metrics';
import { sortTasks } from '@/lib/filters';
import { cn, daysUntil, parseDate } from '@/lib/utils';
import type { Goal, Task } from '@/types/models';
import { UpNextRow, greeting } from './homeData';

const DATE_FMT = 'EEEE, d MMMM yyyy';

function useHome() {
  const ws = useWorkspace();
  const { projects, tasks, timeEntries, goals, progress } = ws;
  const owner = useSettings((s) => s.ownerName);
  const weekStartsOn = useSettings((s) => s.weekStartsOn);
  const focusTarget = useSettings((s) => s.weeklyFocusTargetHours);
  const stats = useMemo(() => dashboardStats(projects, tasks, timeEntries, weekStartsOn, focusTarget), [projects, tasks, timeEntries, weekStartsOn, focusTarget]);
  const open = useMemo(() => tasks.filter((t) => t.status !== 'done'), [tasks]);
  const upNext = useMemo(() => {
    const sorted = sortTasks(open, { key: 'priority', direction: 'desc' }, projects);
    return [...sorted].sort((a, b) => Number(isOverdue(b)) - Number(isOverdue(a))).slice(0, 6);
  }, [open, projects]);
  const goalList = useMemo(
    () => goals.map((g) => ({ goal: g, value: goalProgress(g, projects, progress, tasks) })),
    [goals, projects, progress, tasks],
  );
  return { ...ws, owner, weekStartsOn, stats, open, upNext, goalList };
}

function focusOn(t: Task | undefined) {
  if (!t) return;
  startPomodoro(t.id);
  navigate('focus');
}

function UpNextList({ tasks, rowClass }: { tasks: Task[]; rowClass?: string }) {
  const { projectById } = useWorkspace();
  if (!tasks.length) return <p className="px-5 pb-5 text-sm text-muted-foreground">Nothing open. Add a task to get started.</p>;
  return (
    <div className={cn('divide-y', rowClass)}>
      {tasks.map((t) => (
        <UpNextRow key={t.id} task={t} projectName={t.projectId ? projectById.get(t.projectId)?.name : undefined} projectColor={t.projectId ? projectById.get(t.projectId)?.color : undefined} />
      ))}
    </div>
  );
}

function GoalRing({ goal, value, size = 76 }: { goal: Goal; value: number; size?: number }) {
  const r = 15.9;
  const c = 2 * Math.PI * r;
  return (
    <button onClick={() => navigate('goals', goal.id)} className="group flex min-w-0 flex-col items-center gap-2 text-center cursor-pointer" aria-label={`${goal.title}, ${value}% of the way`}>
      <svg width={size} height={size} viewBox="0 0 36 36" aria-hidden>
        <circle cx="18" cy="18" r={r} fill="none" stroke="var(--muted)" strokeWidth="3.2" />
        <circle cx="18" cy="18" r={r} fill="none" stroke={goal.color || 'var(--primary)'} strokeWidth="3.2" strokeLinecap="round" strokeDasharray={`${(value / 100) * c} ${c}`} transform="rotate(-90 18 18)" />
        <text x="18" y="20.6" textAnchor="middle" fontSize="7.5" fontWeight="600" fill="currentColor">
          {value}%
        </text>
      </svg>
      <span className="line-clamp-2 max-w-[9rem] text-[0.72rem] leading-snug text-muted-foreground group-hover:text-foreground">{goal.title}</span>
    </button>
  );
}

function GoalBars({ list }: { list: { goal: Goal; value: number }[] }) {
  if (!list.length) return <p className="text-xs text-muted-foreground">No goals yet.</p>;
  return (
    <>
      {list.map(({ goal: g, value: v }) => (
        <button key={g.id} onClick={() => navigate('goals', g.id)} className="group block w-full text-left cursor-pointer">
          <div className="mb-1.5 flex items-center justify-between gap-2 text-[0.8rem]">
            <span className="truncate font-medium group-hover:text-primary">{g.title}</span>
            <span className="tabular-nums text-muted-foreground">{v}%</span>
          </div>
          <Progress value={v} color={g.color} label={`${g.title} progress`} />
        </button>
      ))}
    </>
  );
}

/* ------------------------------------------------------------------ Bento */

function Tile({ children, className, label }: { children: ReactNode; className?: string; label?: string }) {
  return (
    <section aria-label={label} className={cn('flex min-w-0 flex-col gap-3 rounded-3xl bg-card p-5 shadow-[var(--shadow-soft)] ring-1 ring-border/60', className)}>
      {children}
    </section>
  );
}

function CountTile({ title, value, note, danger, onClick }: { title: string; value: number; note: string; danger?: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex min-w-0 flex-col items-start gap-2 rounded-3xl bg-card p-5 text-left shadow-[var(--shadow-soft)] ring-1 ring-border/60 transition-colors hover:ring-primary/40 cursor-pointer">
      <span className="text-sm font-semibold">{title}</span>
      <span className={cn('text-4xl sm:text-5xl font-bold leading-none tracking-tight tabular-nums', danger && value > 0 && 'text-destructive')}>{value}</span>
      <span className="text-[0.78rem] text-muted-foreground">{note}</span>
    </button>
  );
}

export function BentoHome() {
  const { owner, stats, upNext, goalList, open, projectById, weekStartsOn } = useHome();
  const next = upNext[0];
  const weekStart = startOfWeek(new Date(), { weekStartsOn });
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const today = new Date();
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <section aria-label="Today" className="col-span-2 flex min-h-[220px] flex-col gap-3 rounded-3xl bg-foreground p-6 text-background">
          <p className="text-xs opacity-70">{format(today, DATE_FMT)}</p>
          <h1 className="text-3xl font-semibold leading-tight tracking-tight">
            {greeting()}, {owner}.{next ? <> Start with {next.title.replace(/\.$/, '')}.</> : ' Nothing is waiting on you.'}
          </h1>
          <div className="mt-auto flex flex-wrap gap-2">
            {next && (
              <button onClick={() => focusOn(next)} className="inline-flex h-10 items-center gap-2 rounded-full bg-background px-4 text-sm font-semibold text-foreground cursor-pointer">
                <Crosshair className="size-4" /> Start focus
              </button>
            )}
            <button onClick={() => navigate('today')} className="inline-flex h-10 items-center gap-2 rounded-full border border-background/30 px-4 text-sm cursor-pointer">
              <Sun className="size-4" /> Plan today
            </button>
            <button onClick={() => navigate('briefing')} className="inline-flex h-10 items-center gap-2 rounded-full border border-background/30 px-4 text-sm cursor-pointer">
              <Newspaper className="size-4" /> Briefing
            </button>
          </div>
        </section>
        <CountTile title="Overdue" value={stats.overdue} danger note={stats.overdue ? 'Plan today moves them into your day.' : 'Nothing overdue.'} onClick={() => navigate('tasks', null, { view: 'smart:overdue' })} />
        <CountTile title="Due this week" value={stats.tasksThisWeek} note={`${stats.completedThisWeek} done so far`} onClick={() => navigate('tasks', null, { view: 'smart:week' })} />

        <Tile label="Up next" className="col-span-2 px-0 pb-2 xl:row-span-2">
          <div className="flex items-center justify-between px-5">
            <h2 className="text-sm font-semibold">Up next</h2>
            <Button variant="ghost" size="sm" onClick={() => navigate('tasks')}>
              All tasks
            </Button>
          </div>
          <UpNextList tasks={upNext} />
        </Tile>
        <Tile label="Goals" className="col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Goals</h2>
            <Button variant="ghost" size="sm" onClick={() => navigate('goals')}>
              View
            </Button>
          </div>
          {goalList.length ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {goalList.slice(0, 4).map(({ goal, value }) => (
                <GoalRing key={goal.id} goal={goal} value={value} />
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">No goals yet.</p>
          )}
        </Tile>
        <Tile label="Your week" className="col-span-2">
          <h2 className="text-sm font-semibold">Your week</h2>
          <div className="grid grid-cols-7 gap-1">
            {days.map((d) => {
              const due = open.filter((t) => t.dueDate && isSameDay(parseDate(t.dueDate)!, d));
              const colors = [...new Set(due.map((t) => (t.projectId ? projectById.get(t.projectId)?.color : undefined) ?? 'var(--muted-foreground)'))].slice(0, 4);
              const on = isSameDay(d, today);
              return (
                <button
                  key={d.toISOString()}
                  onClick={() => navigate('calendar')}
                  aria-label={`${format(d, 'EEEE d MMMM')}: ${due.length} due`}
                  className={cn('flex flex-col items-center gap-1 rounded-2xl py-2.5 cursor-pointer hover:bg-accent', on && 'bg-foreground text-background hover:bg-foreground')}
                >
                  <span className={cn('text-[0.7rem]', !on && 'text-muted-foreground')}>{format(d, 'EEE')}</span>
                  <span className="text-lg font-semibold tabular-nums">{format(d, 'd')}</span>
                  <span className="flex h-1.5 gap-0.5">
                    {colors.map((c) => (
                      <i key={c} className="size-1.5 rounded-full" style={{ background: c }} />
                    ))}
                  </span>
                </button>
              );
            })}
          </div>
        </Tile>
      </div>
      <QuickCaptureBar className="no-print rounded-full px-4 py-3" />
    </div>
  );
}

/* ----------------------------------------------------------------- Orbits */

/**
 * Three rings, each with fixed slots chosen so labels on one ring never run into dots or labels on
 * another: inner labels sit on the diagonals, the middle ring on the sides, the outer ring between.
 */
const RINGS = [
  { r: 100, label: 'Overdue and today', slots: [-45, 135, 45, -135] },
  { r: 185, label: 'This week', slots: [0, 180, -60, 120, 60, -120] },
  { r: 265, label: 'Later this month', slots: [-30, 150, 30, -150, 90, -60] },
];

function ringOf(t: Task): number | null {
  const n = daysUntil(t.dueDate);
  if (n === null) return null;
  if (n <= 0) return 0;
  if (n <= 7) return 1;
  if (n <= 31) return 2;
  return null;
}

type OrbitColorMode = 'project' | 'goal' | 'urgency';

/** Distinct SVG shapes per priority so urgency/importance is readable alongside color and size. */
function OrbitShape({ priority, x, y, r, fill, overdue }: { priority: Task['priority']; x: number; y: number; r: number; fill: string; overdue: boolean }) {
  if (priority === 'critical') {
    const d = r * 1.25;
    const od = d + 5;
    return (
      <>
        {overdue && <polygon points={`${x},${y - od} ${x + od},${y} ${x},${y + od} ${x - od},${y}`} fill="none" stroke="var(--destructive)" strokeWidth="2" />}
        <polygon className="dot" points={`${x},${y - d} ${x + d},${y} ${x},${y + d} ${x - d},${y}`} fill={fill} />
      </>
    );
  }
  if (priority === 'high') {
    const top = r * 1.22;
    const hw = r * 1.12;
    const bot = r * 0.82;
    return (
      <>
        {overdue && (
          <polygon
            points={`${x},${y - top - 5} ${x + hw + 5},${y + bot + 4} ${x - hw - 5},${y + bot + 4}`}
            fill="none"
            stroke="var(--destructive)"
            strokeWidth="2"
          />
        )}
        <polygon className="dot" points={`${x},${y - top} ${x + hw},${y + bot} ${x - hw},${y + bot}`} fill={fill} />
      </>
    );
  }
  if (priority === 'low') {
    const half = r * 0.88;
    const rx = Math.max(2.5, r * 0.25);
    return (
      <>
        {overdue && (
          <rect
            x={x - half - 4}
            y={y - half - 4}
            width={(half + 4) * 2}
            height={(half + 4) * 2}
            rx={rx + 2}
            fill="none"
            stroke="var(--destructive)"
            strokeWidth="2"
          />
        )}
        <rect className="dot" x={x - half} y={y - half} width={half * 2} height={half * 2} rx={rx} fill={fill} />
      </>
    );
  }
  return (
    <>
      {overdue && <circle cx={x} cy={y} r={r + 5} fill="none" stroke="var(--destructive)" strokeWidth="2" />}
      <circle className="dot" cx={x} cy={y} r={r} fill={fill} />
    </>
  );
}

function OrbitMap({ tasks, colorBy, fullscreen }: { tasks: Task[]; colorBy: OrbitColorMode; fullscreen?: boolean }) {
  const { projectById, goals } = useWorkspace();
  const timeWeight = useSettings((s) => s.orbitTimeWeight);
  const critWeight = useSettings((s) => s.orbitCriticalityWeight);
  const goalById = useMemo(() => new Map(goals.map((g) => [g.id, g])), [goals]);
  const goalByProject = useMemo(() => {
    const m = new Map<string, Goal>();
    for (const g of goals) {
      for (const pid of g.projectIds) if (!m.has(pid)) m.set(pid, g);
    }
    return m;
  }, [goals]);

  const c = 300;
  const groups = RINGS.map((_, i) =>
    sortTasks(
      tasks.filter((t) => ringOf(t) === i),
      { key: 'priority', direction: 'desc' },
      [],
    ).sort((a, b) => Number(isOverdue(b)) - Number(isOverdue(a))),
  );

  const visibleItems = groups.flatMap((list, ri) => list.slice(0, RINGS[ri].slots.length));
  const totalShown = visibleItems.length;
  // Scale dots, labels, and sun dynamically: larger when there are fewer tasks, compact when busy.
  const density = totalShown <= 4 ? 'sparse' : totalShown <= 10 ? 'medium' : 'dense';
  const sunR = density === 'sparse' ? 54 : density === 'medium' ? 50 : 46;
  const fontSize = density === 'sparse' ? 16 : density === 'medium' ? 14.5 : 13;
  const maxLabel = density === 'sparse' ? 22 : density === 'medium' ? 18 : 15;
  const short = (s: string) => (s.length > maxLabel ? `${s.slice(0, maxLabel - 1).trimEnd()}…` : s);

  const PRIORITY_WEIGHT: Record<Task['priority'], number> = {
    critical: 1,
    high: 0.72,
    medium: 0.42,
    low: 0.15,
  };
  const dotRadius = (t: Task): number => {
    const hrs = Math.max(0.25, t.estimatedHours || 1);
    const timeScore = Math.min(1, Math.log1p(hrs) / Math.log1p(16));
    const prioBase = PRIORITY_WEIGHT[t.priority] ?? 0.42;
    const impUrg = ((t.importance ?? 3) + (t.urgency ?? 2)) / 10;
    const critScore = Math.min(1, prioBase * 0.8 + impUrg * 0.2 + (isOverdue(t) ? 0.22 : 0));
    const denom = timeWeight + critWeight;
    const score = denom > 0 ? (timeWeight * timeScore + critWeight * critScore) / denom : 0.5;
    if (density === 'sparse') return 9 + score * 14;
    if (density === 'medium') return 7.5 + score * 11.5;
    return 6 + score * 9;
  };

  const colorInfo = (t: Task): { color: string; label: string } => {
    if (colorBy === 'urgency') {
      if (isOverdue(t)) return { color: '#e5484d', label: 'Overdue' };
      const meta = PRIORITY_META[t.priority];
      return { color: meta.color, label: meta.label };
    }
    if (colorBy === 'goal') {
      const g = (t.goalId && goalById.get(t.goalId)) || (t.projectId && goalByProject.get(t.projectId)) || undefined;
      return g ? { color: g.color, label: g.title } : { color: '#8b8d98', label: 'No goal' };
    }
    const p = t.projectId ? projectById.get(t.projectId) : undefined;
    const g = !p && t.goalId ? goalById.get(t.goalId) : undefined;
    return {
      color: resolveTaskColor(t, projectById, goalById),
      label: p?.name ?? (g ? `Goal · ${g.title}` : 'Unassigned'),
    };
  };

  const legend = useMemo(() => {
    if (colorBy === 'urgency') {
      return [
        { label: 'Overdue / Critical', color: '#e5484d' },
        { label: 'High', color: PRIORITY_META.high.color },
        { label: 'Medium', color: PRIORITY_META.medium.color },
        { label: 'Low', color: PRIORITY_META.low.color },
      ];
    }
    const seen = new Map<string, string>();
    for (const t of visibleItems) {
      const info = colorInfo(t);
      if (!seen.has(info.label)) seen.set(info.label, info.color);
    }
    return Array.from(seen.entries()).map(([label, color]) => ({ label, color }));
  }, [colorBy, visibleItems, projectById, goalById, goalByProject]);

  return (
    <div className="flex w-full flex-col items-center gap-3">
      <svg
        viewBox="-130 0 860 600"
        className={cn('block h-auto w-full', fullscreen ? 'max-w-[960px]' : 'max-w-[780px]')}
        role="group"
        aria-label="Your work as orbits: overdue and today on the inner ring, this week in the middle, later this month on the outside"
      >
        {RINGS.map((ring, ri) => {
          const more = groups[ri].length - ring.slots.length;
          return (
            <g key={ring.r} aria-hidden>
              <circle cx={c} cy={c} r={ring.r} fill="none" stroke="var(--border)" strokeWidth="1.5" />
              <text x={c} y={c - ring.r - 8} textAnchor="middle" fontSize="13" fill="var(--muted-foreground)">
                {ring.label}
                {more > 0 ? ` (+${more} more)` : ''}
              </text>
            </g>
          );
        })}
        <g aria-hidden>
          <circle cx={c} cy={c} r={sunR} fill="var(--primary)" />
          <text x={c} y={c - 3} textAnchor="middle" fontSize="15" fontWeight="600" fill="var(--primary-foreground)">
            Today
          </text>
          <text x={c} y={c + 16} textAnchor="middle" fontSize="13" fill="var(--primary-foreground)">
            {format(new Date(), 'd MMM')}
          </text>
        </g>
        {groups.map((list, ri) =>
          list.slice(0, RINGS[ri].slots.length).map((t, i) => {
            const a = (RINGS[ri].slots[i] * Math.PI) / 180;
            const x = c + RINGS[ri].r * Math.cos(a);
            const y = c + RINGS[ri].r * Math.sin(a);
            const rad = dotRadius(t);
            const right = Math.cos(a) >= -0.01;
            const od = isOverdue(t);
            const { color, label } = colorInfo(t);
            return (
              <g
                key={t.id}
                role="button"
                tabIndex={0}
                aria-label={`${t.title} (${label}, ${t.estimatedHours || 1}h, ${PRIORITY_META[t.priority].label})${od ? ', overdue' : ''}. Open`}
                className="cursor-pointer outline-none [&:focus-visible_.dot]:stroke-[var(--ring)] [&:focus-visible_.dot]:[stroke-width:3] [&:hover_text]:underline"
                onClick={() => openTask(t.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openTask(t.id);
                  }
                }}
              >
                <title>{`${t.title} · ${label} · ${t.estimatedHours || 1}h · ${PRIORITY_META[t.priority].label}`}</title>
                <OrbitShape priority={t.priority} x={x} y={y} r={rad} fill={color} overdue={od} />
                <text x={right ? x + rad + 10 : x - rad - 10} y={y + 5} textAnchor={right ? 'start' : 'end'} fontSize={fontSize} fill="currentColor">
                  {short(t.title)}
                </text>
              </g>
            );
          }),
        )}
      </svg>
      {legend.length > 0 && (
        <div className="flex flex-col items-center gap-1.5 px-2 text-[0.72rem] text-muted-foreground">
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
            {legend.map((item) => (
              <span key={item.label} className="inline-flex items-center gap-1.5">
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: item.color }} />
                <span className="max-w-[150px] truncate">{item.label}</span>
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 shrink-0 rounded-full border-2 border-destructive" />
              Overdue
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1 text-[0.68rem]">
            <span className="font-medium text-foreground/80">Priority shapes:</span>
            <span className="inline-flex items-center gap-1">
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden><polygon points="5,0.5 9.5,5 5,9.5 0.5,5" fill="currentColor" /></svg>
              Critical
            </span>
            <span className="inline-flex items-center gap-1">
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden><polygon points="5,1 9.5,8.5 0.5,8.5" fill="currentColor" /></svg>
              High
            </span>
            <span className="inline-flex items-center gap-1">
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden><circle cx="5" cy="5" r="3.8" fill="currentColor" /></svg>
              Medium
            </span>
            <span className="inline-flex items-center gap-1">
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden><rect x="1.5" y="1.5" width="7" height="7" rx="1.5" fill="currentColor" /></svg>
              Low
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

export function OrbitsHome() {
  const { owner, open, upNext, goalList, stats } = useHome();
  const [colorBy, setColorBy] = usePersistentState<OrbitColorMode>('orbits-color-by', 'project');
  const close = open.filter((t) => ringOf(t) === 0).length;
  const headline = close ? `${close} ${close === 1 ? 'thing is' : 'things are'} close to the sun, ${owner}.` : `Clear skies today, ${owner}.`;
  const goalRingSize = goalList.length <= 2 ? 48 : 38;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">{format(new Date(), DATE_FMT)}</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">{headline}</h1>
          <p className="mt-1 text-[0.82rem] text-muted-foreground">
            {stats.overdue} overdue, {stats.tasksThisWeek} due this week, {stats.completedThisWeek} done so far
          </p>
        </div>
        <div className="flex flex-wrap gap-2 no-print">
          <Button variant="outline" className="rounded-full" onClick={() => navigate('briefing')}>
            <Newspaper /> Briefing
          </Button>
          <Button className="rounded-full" onClick={() => navigate('today')}>
            <Sun /> Plan today
          </Button>
        </div>
      </div>
      <div className="grid gap-5 xl:grid-cols-[1.45fr_1fr] xl:items-start">
        <FullscreenWrap title="Your month in orbit" className="order-2 xl:order-none">
          {({ fullscreen, toggleButton }) => (
            <section aria-label="Your month in orbit" className={cn('relative flex flex-col items-center gap-2 rounded-[1.75rem] bg-card p-5 shadow-[var(--shadow-soft)] ring-1 ring-border/60', fullscreen && 'flex-1 justify-center')}>
              <div className="flex w-full items-start justify-between gap-2">
                <div className="min-w-0 pr-2">
                  <h2 className="text-sm font-semibold">Your month in orbit</h2>
                  <p className="text-[0.78rem] text-muted-foreground">Closer = due sooner · Bigger = time + criticality · Shape = priority.</p>
                </div>
                <div className="flex shrink-0 items-center gap-2 no-print">
                  <Segmented
                    size="sm"
                    value={colorBy}
                    onChange={setColorBy}
                    options={[
                      { value: 'project', label: 'Project' },
                      { value: 'goal', label: 'Goal' },
                      { value: 'urgency', label: 'Urgency' },
                    ]}
                  />
                  {!fullscreen && toggleButton}
                </div>
              </div>
              <OrbitMap tasks={open} colorBy={colorBy} fullscreen={fullscreen} />
            </section>
          )}
        </FullscreenWrap>
        <div className="order-1 min-w-0 space-y-4 xl:order-none">
          <QuickCaptureBar className="no-print rounded-full px-4 py-3" />
          <Card className="rounded-[1.25rem]">
            <CardHeader>
              <div>
                <CardTitle>Up next</CardTitle>
                <CardDescription>Overdue first, then by priority</CardDescription>
              </div>
              <Button variant="ghost" size="sm" onClick={() => navigate('tasks')}>
                All tasks
              </Button>
            </CardHeader>
            <UpNextList tasks={upNext.slice(0, 5)} />
          </Card>
          <Card className="rounded-[1.25rem]">
            <CardHeader>
              <CardTitle>Goals</CardTitle>
              <Button variant="ghost" size="sm" onClick={() => navigate('goals')}>
                View
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {goalList.length === 0 && <p className="text-xs text-muted-foreground">No goals yet.</p>}
              {goalList.map(({ goal: g, value: v }) => (
                <button key={g.id} onClick={() => navigate('goals', g.id)} className="group flex w-full items-center gap-3 text-left cursor-pointer">
                  <svg width={goalRingSize} height={goalRingSize} viewBox="0 0 36 36" aria-hidden className="shrink-0">
                    <circle cx="18" cy="18" r="14" fill="none" stroke="var(--muted)" strokeWidth="4" />
                    <circle cx="18" cy="18" r="14" fill="none" stroke={g.color || 'var(--primary)'} strokeWidth="4" strokeLinecap="round" strokeDasharray={`${(v / 100) * 88} 88`} transform="rotate(-90 18 18)" />
                  </svg>
                  <span className="min-w-0">
                    <span className="block truncate text-[0.84rem] font-medium group-hover:text-primary">{g.title}</span>
                    <span className="text-[0.72rem] text-muted-foreground">{v}% of the way</span>
                  </span>
                </button>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- Dock */

export function DockHome() {
  const { owner, upNext, goalList, stats, projects, progress } = useHome();
  const active = projects.filter(isActiveProject).slice(0, 8);
  return (
    <div className="mx-auto max-w-[1080px] space-y-5">
      <div className="text-center">
        <p className="text-xs font-medium text-muted-foreground">{format(new Date(), DATE_FMT)}</p>
        <h1 className="mt-1 text-4xl font-semibold tracking-tight">
          {greeting()}, {owner}
        </h1>
        <p className="mt-1.5 text-[0.82rem] text-muted-foreground">
          {stats.overdue} overdue, {stats.tasksThisWeek} due this week
        </p>
        <div className="mt-3 inline-flex flex-wrap justify-center gap-2 no-print">
          <Button variant="outline" className="rounded-full" onClick={() => navigate('briefing')}>
            <Newspaper /> Briefing
          </Button>
          <Button className="rounded-full" onClick={() => navigate('today')}>
            <Sun /> Plan today
          </Button>
        </div>
      </div>
      {active.length > 0 && (
        <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:flex-wrap sm:justify-center sm:px-0" aria-label="Active projects" role="group">
          {active.map((p) => (
            <button key={p.id} onClick={() => navigate('projects', p.id)} className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border bg-card px-3 py-1.5 text-[0.78rem] hover:border-primary/40 cursor-pointer">
              <i className="size-2 rounded-full" style={{ background: p.color }} />
              {p.name}
              <span className="tabular-nums text-muted-foreground">{progress.get(p.id) ?? 0}%</span>
            </button>
          ))}
        </div>
      )}
      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        <Card className="rounded-[1.25rem]">
          <CardHeader>
            <div>
              <CardTitle>Up next</CardTitle>
              <CardDescription>Overdue first, then by priority</CardDescription>
            </div>
            <Button variant="ghost" size="sm" onClick={() => navigate('tasks')}>
              All tasks
            </Button>
          </CardHeader>
          <UpNextList tasks={upNext.slice(0, 5)} />
        </Card>
        <Card className="rounded-[1.25rem]">
          <CardHeader>
            <div>
              <CardTitle>Goals</CardTitle>
              <CardDescription>Long-term progress</CardDescription>
            </div>
            <Button variant="ghost" size="sm" onClick={() => navigate('goals')}>
              View
            </Button>
          </CardHeader>
          <CardContent className="space-y-3.5">
            <GoalBars list={goalList} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
