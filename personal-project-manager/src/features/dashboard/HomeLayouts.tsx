/**
 * Home for the Bento, Orbits and Dock layouts. Same content as the classic Home (what to do next,
 * goals, what is due), arranged differently. Colours come from the design theme's tokens, so every
 * layout works with every theme, light or dark.
 */
import { useMemo, useState, type ReactNode } from 'react';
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
import { updateSettings, useSettings } from '@/store/settings';
import { openTask } from '@/store/ui';
import { startPomodoro } from '@/store/timer';
import { PRIORITY_META, resolveTaskColor } from '@/lib/constants';
import { dashboardStats, goalProgress, isActiveProject, isOverdue } from '@/lib/metrics';
import { sortTasks, projectsInGoals } from '@/lib/filters';
import {
  ORBIT_RING_MAX_ITEMS,
  ORBIT_RING_RADII,
  computeRingAngles,
  orbitUrgencyColor,
  orbitUrgencyLegend,
  placeOrbitLabels,
  placeSectorNames,
} from '@/lib/orbitLayout';
import { cn, daysUntil, parseDate, shortDate } from '@/lib/utils';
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
  const { homeOf } = useWorkspace();
  if (!tasks.length) return <p className="px-4 pb-4 text-sm text-muted-foreground">Nothing open. Add a task to get started.</p>;
  return (
    <div className={cn('divide-y', rowClass)}>
      {tasks.map((t) => (
        <UpNextRow key={t.id} task={t} projectName={homeOf(t)?.label} projectColor={homeOf(t)?.color} />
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
    <section aria-label={label} className={cn('flex min-w-0 flex-col gap-3 rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)] ring-1 ring-border/60', className)}>
      {children}
    </section>
  );
}

function CountTile({ title, value, note, guide, danger, onClick }: { title: string; value: number; note?: string; guide?: string; danger?: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex min-w-0 flex-col items-start gap-2 rounded-3xl bg-card p-4 text-left shadow-[var(--shadow-soft)] ring-1 ring-border/60 transition-colors hover:ring-primary/40 cursor-pointer">
      <span className="text-sm font-semibold">{title}</span>
      <span className={cn('text-4xl sm:text-5xl font-bold leading-none tracking-tight tabular-nums', danger && value > 0 && 'text-destructive')}>{value}</span>
      {note && <span className="text-[0.78rem] text-muted-foreground">{note}</span>}
      {guide && <span data-guide className="text-[0.78rem] text-muted-foreground">{guide}</span>}
    </button>
  );
}

export function BentoHome() {
  const { owner, stats, upNext, goalList, open, homeOf, weekStartsOn } = useHome();
  const next = upNext[0];
  const weekStart = startOfWeek(new Date(), { weekStartsOn });
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const today = new Date();
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <section aria-label="Today" className="col-span-2 flex min-h-[150px] flex-col gap-2 rounded-3xl bg-foreground p-4 text-background">
          <p className="text-xs opacity-70">{format(today, DATE_FMT)}</p>
          <h1 className="text-2xl font-semibold leading-tight tracking-tight">
            {greeting()}, {owner}.{next ? <> Start with {next.title.replace(/\.$/, '')}.</> : ' Nothing is waiting on you.'}
          </h1>
          <div className="mt-auto flex flex-wrap gap-2">
            {next && (
              <button onClick={() => focusOn(next)} className="inline-flex h-9 items-center gap-2 rounded-full bg-background px-4 text-sm font-semibold text-foreground cursor-pointer">
                <Crosshair className="size-4" /> Start focus
              </button>
            )}
            <button data-keys="G Y" onClick={() => navigate('today')} className="inline-flex h-9 items-center gap-2 rounded-full border border-background/30 px-4 text-sm cursor-pointer">
              <Sun className="size-4" /> Plan today
            </button>
            <button data-keys="G I" onClick={() => navigate('briefing')} className="inline-flex h-9 items-center gap-2 rounded-full border border-background/30 px-4 text-sm cursor-pointer">
              <Newspaper className="size-4" /> Briefing
            </button>
          </div>
        </section>
        <CountTile title="Overdue" value={stats.overdue} danger guide={stats.overdue ? 'Plan today moves them into your day.' : undefined} note={stats.overdue ? undefined : 'Nothing overdue.'} onClick={() => navigate('tasks', null, { view: 'smart:overdue' })} />
        <CountTile title="Due this week" value={stats.tasksThisWeek} note={`${stats.completedThisWeek} done so far`} onClick={() => navigate('tasks', null, { view: 'smart:week' })} />

        <Tile label="Up next" className="col-span-2 px-0 pb-2 xl:row-span-2">
          <div className="flex items-center justify-between px-4">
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
              const colors = [...new Set(due.map((t) => t.color || homeOf(t)?.color || 'var(--muted-foreground)'))].slice(0, 4);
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
  { r: ORBIT_RING_RADII[0], label: 'Overdue & today', max: ORBIT_RING_MAX_ITEMS[0] },
  { r: ORBIT_RING_RADII[1], label: 'This week', max: ORBIT_RING_MAX_ITEMS[1] },
  { r: ORBIT_RING_RADII[2], label: 'Later this month', max: ORBIT_RING_MAX_ITEMS[2] },
];

function ringOf(t: Task): number | null {
  const n = daysUntil(t.dueDate);
  if (n === null) return null;
  if (n <= 0) return 0;
  if (n <= 7) return 1;
  if (n <= 31) return 2;
  return null;
}

/** The part of the drawing that labels may use. */
const DIAL_BOUNDS = { minX: -122, minY: 14, maxX: 722, maxY: 586 };

type OrbitColorMode = 'project' | 'goal' | 'urgency';

/** Distinct SVG shapes per priority so urgency/importance is readable alongside color and size. */
function OrbitShape({
  priority,
  x,
  y,
  r,
  fill,
  overdue,
  stroke = '#ffffff',
  strokeWidth = 2.2,
  shadow,
}: {
  priority: Task['priority'];
  x: number;
  y: number;
  r: number;
  fill: string;
  overdue: boolean;
  stroke?: string;
  strokeWidth?: number;
  shadow?: boolean;
}) {
  const halo = overdue ? (
    <circle cx={x} cy={y} r={r + 6.5} fill="none" stroke="#e11d48" strokeWidth="2" strokeDasharray="4 3" />
  ) : null;

  if (priority === 'critical') {
    const d = r * 1.24;
    return (
      <>
        {halo}
        {shadow && (
          <polygon
            points={`${x + 2},${y - d + 2} ${x + d + 2},${y + 2} ${x + 2},${y + d + 2} ${x - d + 2},${y + 2}`}
            fill="rgba(15,23,42,0.22)"
          />
        )}
        <polygon
          className="dot"
          points={`${x},${y - d} ${x + d},${y} ${x},${y + d} ${x - d},${y}`}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
        />
      </>
    );
  }
  if (priority === 'high') {
    const top = r * 1.22;
    const hw = r * 1.12;
    const bot = r * 0.84;
    return (
      <>
        {halo}
        {shadow && (
          <polygon
            points={`${x + 2},${y - top + 2} ${x + hw + 2},${y + bot + 2} ${x - hw + 2},${y + bot + 2}`}
            fill="rgba(15,23,42,0.22)"
          />
        )}
        <polygon
          className="dot"
          points={`${x},${y - top} ${x + hw},${y + bot} ${x - hw},${y + bot}`}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
        />
      </>
    );
  }
  if (priority === 'low') {
    const half = r * 0.88;
    const rx = Math.max(2.5, r * 0.25);
    return (
      <>
        {halo}
        {shadow && <rect x={x - half + 2} y={y - half + 2} width={half * 2} height={half * 2} rx={rx} fill="rgba(15,23,42,0.22)" />}
        <rect
          className="dot"
          x={x - half}
          y={y - half}
          width={half * 2}
          height={half * 2}
          rx={rx}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
      </>
    );
  }
  return (
    <>
      {halo}
      {shadow && <circle cx={x + 2} cy={y + 2} r={r} fill="rgba(15,23,42,0.22)" />}
      <circle className="dot" cx={x} cy={y} r={r} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
    </>
  );
}

function fmtHours(h: number): string {
  return h % 1 === 0 ? `${h}h` : `${h.toFixed(1)}h`;
}

function wedgePath(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const s = (startDeg * Math.PI) / 180;
  const e = (endDeg * Math.PI) / 180;
  const x1 = cx + r * Math.cos(s);
  const y1 = cy + r * Math.sin(s);
  const x2 = cx + r * Math.cos(e);
  const y2 = cy + r * Math.sin(e);
  const large = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`;
}

function OrbitMap({ tasks, colorBy, fullscreen }: { tasks: Task[]; colorBy: OrbitColorMode; fullscreen?: boolean }) {
  const { projects, projectById, goalById, goals } = useWorkspace();
  const timeWeight = useSettings((s) => s.orbitTimeWeight);
  const critWeight = useSettings((s) => s.orbitCriticalityWeight);
  const dialStyle = useSettings((s) => s.orbitDialStyle);
  const labelMode = useSettings((s) => s.orbitLabelMode);

  const [spotlightRing, setSpotlightRing] = useState<number | null>(null);
  const [hoveredTaskId, setHoveredTaskId] = useState<string | null>(null);

  const darkDial = dialStyle === 'cockpit';
  const goalByProject = useMemo(() => {
    const m = new Map<string, Goal>();
    for (const g of goals) {
      // Sub-projects serve the goal their parent serves.
      for (const pid of projectsInGoals(new Set([g.id]), goals, projects)) if (!m.has(pid)) m.set(pid, g);
    }
    return m;
  }, [goals, projects]);

  const cx = 300;
  const cy = 300;

  const groups = useMemo(
    () =>
      RINGS.map((_, i) =>
        sortTasks(
          tasks.filter((t) => ringOf(t) === i),
          { key: 'priority', direction: 'desc' },
          [],
        ).sort((a, b) => Number(isOverdue(b)) - Number(isOverdue(a))),
      ),
    [tasks],
  );

  const visibleByRing = useMemo(() => groups.map((list, ri) => list.slice(0, RINGS[ri].max)), [groups]);
  const visibleItems = useMemo(() => visibleByRing.flat(), [visibleByRing]);
  const totalShown = visibleItems.length;
  const totalHours = useMemo(() => visibleItems.reduce((sum, t) => sum + (t.estimatedHours || 1), 0), [visibleItems]);
  const sunR = totalShown <= 5 ? 48 : totalShown <= 10 ? 45 : 42;

  const PRIORITY_WEIGHT: Record<Task['priority'], number> = {
    critical: 1,
    high: 0.72,
    medium: 0.42,
    low: 0.15,
  };
  const PRIORITY_RANK: Record<Task['priority'], number> = {
    critical: 4,
    high: 3,
    medium: 2,
    low: 1,
  };

  const dotRadius = (t: Task): number => {
    const hrs = Math.max(0.25, t.estimatedHours || 0.5);
    const timeScore = Math.min(1, Math.log1p(hrs) / Math.log1p(16));
    const prioBase = PRIORITY_WEIGHT[t.priority] ?? 0.42;
    const critScore = Math.min(1, prioBase + (isOverdue(t) ? 0.22 : 0));
    const denom = timeWeight + critWeight;
    const score = denom > 0 ? (timeWeight * timeScore + critWeight * critScore) / denom : 0.5;
    if (totalShown <= 5) return 9.5 + score * 10;
    if (totalShown <= 10) return 8 + score * 8.5;
    return 6.5 + score * 7;
  };

  const colorInfo = (t: Task): { color: string; label: string } => {
    if (colorBy === 'urgency') {
      return {
        color: orbitUrgencyColor(t.priority, darkDial),
        label: isOverdue(t) ? `Overdue · ${PRIORITY_META[t.priority].label}` : PRIORITY_META[t.priority].label,
      };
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

  // Place markers around each ring with dynamic non-bunching angles
  const placedTasks = useMemo(() => {
    const out: {
      task: Task;
      ring: number;
      x: number;
      y: number;
      r: number;
      color: string;
      groupLabel: string;
      overdue: boolean;
      meta: string;
    }[] = [];
    visibleByRing.forEach((list, ri) => {
      const angles = computeRingAngles(list.length, ri);
      list.forEach((t, idx) => {
        const a = (angles[idx] * Math.PI) / 180;
        const x = cx + RINGS[ri].r * Math.cos(a);
        const y = cy + RINGS[ri].r * Math.sin(a);
        const r = dotRadius(t);
        const od = isOverdue(t);
        const { color, label } = colorInfo(t);
        const dueStr = od ? 'Overdue' : t.dueDate ? shortDate(t.dueDate) : 'Scheduled';
        const hrsStr = fmtHours(t.estimatedHours || 1);
        out.push({
          task: t,
          ring: ri,
          x,
          y,
          r,
          color,
          groupLabel: label,
          overdue: od,
          meta: `${dueStr} · ${hrsStr}`,
        });
      });
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleByRing, colorBy, darkDial, timeWeight, critWeight, totalShown, projectById, goalById, goalByProject]);

  // Self-locating collision-free label placement
  const labelLayout = useMemo(() => {
    const ringBadgeTexts = [
      groups[0].length ? `NOW · ${groups[0].length}` : 'NOW · CLEAR',
      `THIS WEEK · ${groups[1].length}`,
      `THIS MONTH · ${groups[2].length}`,
    ];
    return placeOrbitLabels({
      items: placedTasks.map((p) => ({
        id: p.task.id,
        ring: p.ring,
        x: p.x,
        y: p.y,
        r: p.r,
        title: p.task.title,
        meta: p.meta,
        priorityRank: PRIORITY_RANK[p.task.priority] + (p.overdue ? 2 : 0),
      })),
      cx,
      cy,
      sunR,
      ringRadii: ORBIT_RING_RADII,
      ringBadgeWidths: ringBadgeTexts.map((txt) => txt.length * 7 + 20),
      bounds: DIAL_BOUNDS,
      labelMode,
    });
  }, [placedTasks, groups, sunR, labelMode]);

  const hoveredItem = hoveredTaskId ? placedTasks.find((p) => p.task.id === hoveredTaskId) ?? null : null;
  const nextUpItem = placedTasks[0] ?? null;
  const activeBarItem = hoveredItem ?? nextUpItem;

  const legend = useMemo(() => {
    if (colorBy === 'urgency') return [];
    const seen = new Map<string, string>();
    for (const p of placedTasks) {
      if (!seen.has(p.groupLabel)) seen.set(p.groupLabel, p.color);
    }
    return Array.from(seen.entries()).map(([label, color]) => ({ label, color }));
  }, [colorBy, placedTasks]);

  const ringKpis = [
    { ring: 0, label: 'Now & Overdue', count: groups[0].length, hrs: fmtHours(groups[0].reduce((s, t) => s + (t.estimatedHours || 1), 0)), color: '#e11d48', bg: 'rgba(225,29,72,0.1)' },
    { ring: 1, label: 'This Week', count: groups[1].length, hrs: fmtHours(groups[1].reduce((s, t) => s + (t.estimatedHours || 1), 0)), color: '#2563eb', bg: 'rgba(37,99,235,0.1)' },
    { ring: 2, label: 'Later This Month', count: groups[2].length, hrs: fmtHours(groups[2].reduce((s, t) => s + (t.estimatedHours || 1), 0)), color: '#0d9488', bg: 'rgba(13,148,136,0.1)' },
  ];

  // Goal wedges for Option B (Quadrant)
  const quadrantSectors = useMemo(() => {
    if (dialStyle !== 'quadrant') return [];
    const topGoals = goals.slice(0, 4);
    if (topGoals.length === 0) return [];
    const step = 360 / topGoals.length;
    const sectors = topGoals.map((g, i) => ({
      id: g.id,
      start: -60 + i * step,
      end: -60 + (i + 1) * step,
      label: (g.title.length > 16 ? `${g.title.slice(0, 15).trimEnd()}…` : g.title).toUpperCase(),
      color: g.color,
    }));
    const taken = [
      ...[...labelLayout.labels.values()].filter((l) => !l.hiddenLabel).map((l) => ({ x: l.lx, y: l.ly, w: l.lw, h: l.lh })),
      ...placedTasks.map((p) => ({ x: p.x - p.r - 7, y: p.y - p.r - 7, w: p.r * 2 + 14, h: p.r * 2 + 14 })),
      ...RINGS.map((ring) => ({ x: cx - 60, y: cy - ring.r - 18, w: 120, h: 18 })),
    ];
    const spots = placeSectorNames(sectors, taken, { cx, cy, bounds: DIAL_BOUNDS });
    return sectors.map((s, i) => ({ ...s, at: spots[i] }));
  }, [dialStyle, goals, labelLayout, placedTasks]);

  const svgContent = (
    <svg
      viewBox="-130 0 860 600"
      className={cn('block h-auto w-full', fullscreen ? 'max-w-[960px]' : 'max-w-[800px]')}
      role="group"
      aria-label="Your work as orbits: overdue and today on the inner ring, this week in the middle, later this month on the outside"
    >
      {/* STYLE A: Thermal Radar Bands */}
      {dialStyle === 'thermal' &&
        [
          { ri: 2, fill: 'rgba(14, 165, 233, 0.08)', stroke: '#0284c7', badgeBg: '#e0f2fe', badgeInk: '#0369a1', label: `LATER THIS MONTH · ${groups[2].length}` },
          { ri: 1, fill: 'rgba(245, 158, 11, 0.11)', stroke: '#d97706', badgeBg: '#fef3c7', badgeInk: '#b45309', label: `THIS WEEK · ${groups[1].length}` },
          { ri: 0, fill: 'rgba(225, 29, 72, 0.10)', stroke: '#e11d48', badgeBg: '#ffe4e6', badgeInk: '#be123c', label: groups[0].length ? `NOW & OVERDUE · ${groups[0].length}` : 'NOW · CLEAR' },
        ].map((m) => {
          const R = RINGS[m.ri].r;
          const more = groups[m.ri].length - RINGS[m.ri].max;
          const txt = more > 0 ? `${m.label} (+${more})` : m.label;
          const bw = txt.length * 6.9 + 18;
          const by = cy - R - 11;
          const dim = spotlightRing !== null && spotlightRing !== m.ri;
          return (
            <g key={m.ri} opacity={dim ? 0.22 : 1} aria-hidden>
              <circle cx={cx} cy={cy} r={R} fill={m.fill} stroke={m.stroke} strokeWidth="1.8" strokeOpacity="0.72" />
              <rect x={cx - bw / 2} y={by} width={bw} height="22" rx="11" fill={m.badgeBg} stroke={m.stroke} strokeWidth="1" />
              <text x={cx} y={by + 15} textAnchor="middle" fontSize="11.5" fontWeight="700" fill={m.badgeInk}>
                {txt}
              </text>
            </g>
          );
        })}

      {/* STYLE B: Sundial Quadrant */}
      {dialStyle === 'quadrant' && (
        <g aria-hidden>
          {quadrantSectors.map((s) => {
            return (
              <g key={s.id}>
                <path d={wedgePath(cx, cy, 250, s.start, s.end)} fill={s.color} fillOpacity="0.06" />
                {s.at && (
                  <text x={s.at.x} y={s.at.y} textAnchor="middle" fontSize="11" fontWeight="700" letterSpacing="0.05em" fill={s.color}>
                    {s.label}
                  </text>
                )}
              </g>
            );
          })}
          {Array.from({ length: 24 }, (_, i) => i * 15).map((d) => {
            const a = (d * Math.PI) / 180;
            const r1 = d % 45 === 0 ? 240 : 245;
            return (
              <line
                key={d}
                x1={cx + r1 * Math.cos(a)}
                y1={cy + r1 * Math.sin(a)}
                x2={cx + 250 * Math.cos(a)}
                y2={cy + 250 * Math.sin(a)}
                stroke="var(--border)"
                strokeWidth={d % 45 === 0 ? 1.8 : 1}
              />
            );
          })}
          {[
            { ri: 0, color: '#e11d48', label: `Now (${groups[0].length})` },
            { ri: 1, color: '#d97706', label: `This week (${groups[1].length})` },
            { ri: 2, color: '#2563eb', label: `This month (${groups[2].length})` },
          ].map((tr) => {
            const R = RINGS[tr.ri].r;
            const dim = spotlightRing !== null && spotlightRing !== tr.ri;
            return (
              <g key={tr.ri} opacity={dim ? 0.22 : 1}>
                <circle cx={cx} cy={cy} r={R} fill="none" stroke={tr.color} strokeWidth={tr.ri === 0 ? 2.4 : 1.8} strokeOpacity="0.78" />
                <text x={cx} y={cy - R - 6} textAnchor="middle" fontSize="11.5" fontWeight="700" fill={tr.color}>
                  {tr.label}
                </text>
              </g>
            );
          })}
          {nextUpItem && (() => {
            const angle = Math.atan2(nextUpItem.y - cy, nextUpItem.x - cx);
            const tipR = Math.max(sunR + 8, Math.hypot(nextUpItem.x - cx, nextUpItem.y - cy) - nextUpItem.r - 8);
            const tx = cx + tipR * Math.cos(angle);
            const ty = cy + tipR * Math.sin(angle);
            return (
              <g>
                <line x1={cx} y1={cy} x2={tx} y2={ty} stroke="#f59e0b" strokeWidth="3" strokeLinecap="round" strokeOpacity="0.88" />
                <circle cx={tx} cy={ty} r="4" fill="#f59e0b" />
              </g>
            );
          })()}
        </g>
      )}

      {/* STYLE C: Studio Risograph */}
      {dialStyle === 'risograph' &&
        [
          { ri: 0, color: '#e11d48', dash: undefined, sw: 2.6, tag: groups[0].length ? `URGENT · ${groups[0].length}` : 'NOW · CLEAR' },
          { ri: 1, color: '#2563eb', dash: '8 5', sw: 2.1, tag: `THIS WEEK · ${groups[1].length}` },
          { ri: 2, color: '#0d9488', dash: '3 5', sw: 1.9, tag: `THIS MONTH · ${groups[2].length}` },
        ].map((st) => {
          const R = RINGS[st.ri].r;
          const bw = st.tag.length * 7 + 16;
          const dim = spotlightRing !== null && spotlightRing !== st.ri;
          return (
            <g key={st.ri} opacity={dim ? 0.18 : 1} aria-hidden>
              <circle cx={cx} cy={cy} r={R} fill="none" stroke={st.color} strokeWidth={st.sw} strokeDasharray={st.dash} />
              <rect x={cx - bw / 2} y={cy - R - 11} width={bw} height="20" rx="5" fill={st.color} />
              <text x={cx} y={cy - R + 3} textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#ffffff">
                {st.tag}
              </text>
            </g>
          );
        })}

      {/* STYLE D: Mission Control Cockpit */}
      {dialStyle === 'cockpit' &&
        [
          { ri: 2, color: '#38bdf8', label: `LATER THIS MONTH · ${groups[2].length}` },
          { ri: 1, color: '#fbbf24', label: `THIS WEEK · ${groups[1].length}` },
          { ri: 0, color: '#fb7185', label: groups[0].length ? `OVERDUE & TODAY · ${groups[0].length}` : 'TODAY · ALL CLEAR' },
        ].map((tr) => {
          const R = RINGS[tr.ri].r;
          const dim = spotlightRing !== null && spotlightRing !== tr.ri;
          return (
            <g key={tr.ri} opacity={dim ? 0.18 : 1} aria-hidden>
              <circle cx={cx} cy={cy} r={R} fill={tr.color} fillOpacity="0.06" stroke={tr.color} strokeWidth={tr.ri === 0 ? 2.4 : 1.8} strokeOpacity="0.88" />
              <text x={cx} y={cy - R - 7} textAnchor="middle" fontSize="11.5" fontWeight="700" fill={tr.color}>
                {tr.label}
              </text>
            </g>
          );
        })}

      {/* Center Sun */}
      <g aria-hidden>
        {dialStyle === 'risograph' && <circle cx={cx + 3} cy={cy + 3} r={sunR} fill="rgba(15,23,42,0.22)" />}
        <circle
          cx={cx}
          cy={cy}
          r={sunR}
          fill={dialStyle === 'cockpit' ? '#020617' : dialStyle === 'thermal' ? '#1e1b4b' : '#0f172a'}
          stroke={dialStyle === 'quadrant' ? '#f59e0b' : dialStyle === 'cockpit' ? '#38bdf8' : dialStyle === 'risograph' ? '#ffffff' : 'none'}
          strokeWidth={dialStyle === 'thermal' ? 0 : 2.2}
        />
        {dialStyle === 'thermal' && (
          <>
            <circle cx={cx} cy={cy} r={sunR - 5} fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="3.5" />
            <circle
              cx={cx}
              cy={cy}
              r={sunR - 5}
              fill="none"
              stroke="#38bdf8"
              strokeWidth="3.5"
              strokeDasharray={`${Math.round(2 * Math.PI * (sunR - 5) * 0.65)} ${Math.round(2 * Math.PI * (sunR - 5))}`}
              strokeLinecap="round"
              transform={`rotate(-90 ${cx} ${cy})`}
            />
          </>
        )}
        <text x={cx} y={cy - 8} textAnchor="middle" fontSize="14" fontWeight="700" fill="#ffffff">
          Today
        </text>
        <text x={cx} y={cy + 8} textAnchor="middle" fontSize="11.5" fill={darkDial ? '#94a3b8' : '#c7d2fe'}>
          {format(new Date(), 'd MMM')}
        </text>
        <text x={cx} y={cy + 23} textAnchor="middle" fontSize="11" fontWeight="600" fill={dialStyle === 'quadrant' ? '#fcd34d' : '#7dd3fc'}>
          {dialStyle === 'quadrant' ? 'DO NEXT →' : `${totalShown} · ${fmtHours(totalHours)}`}
        </text>
      </g>

      {/* Self-Located Tasks & Non-Overlapping Callout Pills */}
      {placedTasks.map((p, idx) => {
        const lbl = labelLayout.labels.get(p.task.id);
        const dim =
          (spotlightRing !== null && spotlightRing !== p.ring) ||
          (hoveredTaskId !== null && hoveredTaskId !== p.task.id);
        const isFirstQuadrant = dialStyle === 'quadrant' && idx === 0;
        const shapeStroke = isFirstQuadrant ? '#f59e0b' : dialStyle === 'risograph' ? '#0f172a' : '#ffffff';
        const pillBg = darkDial ? 'rgba(15, 23, 42, 0.92)' : 'var(--card)';
        const titleFill = darkDial ? '#f8fafc' : 'var(--foreground)';
        const metaFill = darkDial ? '#94a3b8' : 'var(--muted-foreground)';

        return (
          <g
            key={p.task.id}
            role="button"
            tabIndex={0}
            opacity={dim ? 0.24 : 1}
            aria-label={`${p.task.title} (${p.groupLabel}, ${p.meta}, ${PRIORITY_META[p.task.priority].label}). Open`}
            className="cursor-pointer outline-none transition-opacity [&:focus-visible_.dot]:stroke-[var(--ring)] [&:focus-visible_.dot]:[stroke-width:3]"
            onMouseEnter={() => setHoveredTaskId(p.task.id)}
            onMouseLeave={() => setHoveredTaskId(null)}
            onClick={() => openTask(p.task.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                openTask(p.task.id);
              }
            }}
          >
            <title>{`${p.task.title} · ${p.groupLabel} · ${p.meta} · ${PRIORITY_META[p.task.priority].label}`}</title>
            {lbl && !lbl.hiddenLabel && (
              <>
                <line
                  x1={p.x}
                  y1={p.y}
                  x2={lbl.anchorX}
                  y2={lbl.anchorY}
                  stroke={p.color}
                  strokeWidth={lbl.needsLeader ? 1.5 : 1.2}
                  strokeOpacity={darkDial ? 0.75 : 0.55}
                />
                <rect
                  x={lbl.lx}
                  y={lbl.ly}
                  width={lbl.lw}
                  height={lbl.lh}
                  rx={lbl.showMeta ? 8 : 6}
                  fill={pillBg}
                  stroke={p.color}
                  strokeWidth={hoveredTaskId === p.task.id ? 1.8 : 1.15}
                  strokeOpacity={darkDial ? 0.75 : 0.55}
                />
                <text
                  x={lbl.lx + 8}
                  y={lbl.showMeta ? lbl.ly + 14 : lbl.ly + 15}
                  fontSize="11.5"
                  fontWeight={isFirstQuadrant || hoveredTaskId === p.task.id ? '700' : '600'}
                  fill={titleFill}
                >
                  {lbl.shortTitle}
                </text>
                {lbl.showMeta && (
                  <text x={lbl.lx + 8} y={lbl.ly + 28} fontSize="10.5" fill={metaFill}>
                    {p.meta}
                  </text>
                )}
              </>
            )}
            <OrbitShape
              priority={p.task.priority}
              x={p.x}
              y={p.y}
              r={p.r}
              fill={p.color}
              overdue={p.overdue}
              stroke={shapeStroke}
              strokeWidth={isFirstQuadrant ? 3 : 2.2}
              shadow={dialStyle === 'risograph'}
            />
          </g>
        );
      })}
    </svg>
  );

  return (
    <div className="flex w-full flex-col items-center gap-2.5">
      {/* Option C: Interactive Ring KPI Bar */}
      {dialStyle === 'risograph' && (
        <div className="grid w-full max-w-[760px] grid-cols-3 gap-2">
          {ringKpis.map((k) => {
            const active = spotlightRing === k.ring;
            return (
              <button
                key={k.ring}
                type="button"
                onMouseEnter={() => setSpotlightRing(k.ring)}
                onMouseLeave={() => setSpotlightRing(null)}
                onClick={() => setSpotlightRing((prev) => (prev === k.ring ? null : k.ring))}
                className="rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer"
                style={{ borderColor: k.color, background: active ? k.bg : undefined }}
              >
                <div className="font-bold" style={{ color: k.color }}>{k.label}</div>
                <div className="font-semibold text-foreground">{k.count} · {k.hrs}</div>
              </button>
            );
          })}
        </div>
      )}

      {/* Dial Canvas (Option D wraps in luminous deep-navy cockpit surface) */}
      {dialStyle === 'cockpit' ? (
        <div
          className="w-full max-w-[820px] overflow-hidden rounded-2xl border border-slate-700"
          style={{ background: 'radial-gradient(circle at 50% 48%, #1e293b 0%, #0f172a 72%, #020617 100%)' }}
        >
          {svgContent}
          {activeBarItem && (
            <button
              type="button"
              onClick={() => openTask(activeBarItem.task.id)}
              className="flex w-full flex-wrap items-center justify-between gap-2 border-t border-slate-700/80 bg-slate-950/60 px-4 py-2.5 text-left text-xs text-slate-200 hover:bg-slate-900/80 cursor-pointer"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="shrink-0 rounded-full bg-amber-400 px-2 py-0.5 text-[0.66rem] font-bold text-slate-950">
                  {hoveredItem ? 'INSPECT' : 'NEXT UP'}
                </span>
                <span className="truncate font-semibold text-white">{activeBarItem.task.title}</span>
                <span className="hidden truncate text-slate-400 sm:inline">· {activeBarItem.groupLabel}</span>
              </div>
              <span className="shrink-0 font-mono text-sky-300">{activeBarItem.meta}</span>
            </button>
          )}
        </div>
      ) : (
        <>
          {svgContent}
          {activeBarItem && (
            <button
              type="button"
              onClick={() => openTask(activeBarItem.task.id)}
              className="flex w-full max-w-[760px] flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/30 px-3.5 py-2 text-left text-xs hover:bg-accent/50 cursor-pointer"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: activeBarItem.color }} />
                <span className="shrink-0 font-semibold uppercase tracking-wide text-[0.65rem] text-muted-foreground">
                  {hoveredItem ? 'Selected' : 'Next up'}
                </span>
                <span className="truncate font-medium text-foreground">{activeBarItem.task.title}</span>
                <span className="hidden truncate text-muted-foreground sm:inline">· {activeBarItem.groupLabel}</span>
              </div>
              <span className="shrink-0 font-mono text-[0.7rem] text-muted-foreground">{activeBarItem.meta}</span>
            </button>
          )}
        </>
      )}

      {/* Self-Explanatory Legend */}
      <div className="flex flex-col items-center gap-1.5 px-2 text-[0.72rem] text-muted-foreground">
        {colorBy === 'urgency' ? (
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
            {orbitUrgencyLegend(darkDial).map((item) => (
              <span key={item.priority} className="inline-flex items-center gap-1.5 font-medium text-foreground/90">
                <svg width="11" height="11" viewBox="0 0 10 10" aria-hidden>
                  {item.priority === 'critical' && <polygon points="5,0.5 9.5,5 5,9.5 0.5,5" fill={item.color} />}
                  {item.priority === 'high' && <polygon points="5,1 9.5,8.5 0.5,8.5" fill={item.color} />}
                  {item.priority === 'medium' && <circle cx="5" cy="5" r="3.8" fill={item.color} />}
                  {item.priority === 'low' && <rect x="1.5" y="1.5" width="7" height="7" rx="1.5" fill={item.color} />}
                </svg>
                {item.label}
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 shrink-0 rounded-full border-2 border-dashed border-[#e11d48]" />
              Overdue
            </span>
          </div>
        ) : (
          <>
            {legend.length > 0 && (
              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
                {legend.map((item) => (
                  <span key={item.label} className="inline-flex items-center gap-1.5">
                    <span className="size-2.5 shrink-0 rounded-full" style={{ background: item.color }} />
                    <span className="max-w-[150px] truncate">{item.label}</span>
                  </span>
                ))}
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 shrink-0 rounded-full border-2 border-dashed border-[#e11d48]" />
                  Overdue
                </span>
              </div>
            )}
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
          </>
        )}
        {labelLayout.hiddenLabelCount > 0 && (
          <p className="text-[0.68rem] text-muted-foreground">
            +{labelLayout.hiddenLabelCount} compact markers — hover any shape for full details.
          </p>
        )}
      </div>
    </div>
  );
}

export function OrbitsHome() {
  const { owner, open, upNext, goalList, stats } = useHome();
  const [colorBy, setColorBy] = usePersistentState<OrbitColorMode>('orbits-color-by', 'project');
  const labelMode = useSettings((s) => s.orbitLabelMode);
  const close = open.filter((t) => ringOf(t) === 0).length;
  const headline = close ? `${close} ${close === 1 ? 'thing is' : 'things are'} close to the sun, ${owner}.` : `Clear skies today, ${owner}.`;
  const goalRingSize = goalList.length <= 2 ? 48 : 38;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight">{headline}</h1>
          <p className="text-[0.8rem] text-muted-foreground">
            {format(new Date(), DATE_FMT)} · {stats.overdue} overdue, {stats.tasksThisWeek} due this week, {stats.completedThisWeek} done so far
          </p>
        </div>
        <div className="flex flex-wrap gap-2 no-print">
          <Button variant="outline" className="rounded-full" data-keys="G I" onClick={() => navigate('briefing')}>
            <Newspaper /> Briefing
          </Button>
          <Button className="rounded-full" data-keys="G Y" onClick={() => navigate('today')}>
            <Sun /> Plan today
          </Button>
        </div>
      </div>
      <div className="grid gap-3 xl:grid-cols-[1.45fr_1fr] xl:items-start">
        <FullscreenWrap title="Your month in orbit" className="order-2 xl:order-none">
          {({ fullscreen, toggleButton }) => (
            <section aria-label="Your month in orbit" className={cn('relative flex flex-col items-center gap-2 rounded-[1.75rem] bg-card p-4 shadow-[var(--shadow-soft)] ring-1 ring-border/60', fullscreen && 'flex-1 justify-center')}>
              <div className="flex w-full flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 pr-2">
                  <h2 className="text-sm font-semibold">Your month in orbit</h2>
                  <p data-guide className="text-[0.78rem] text-muted-foreground">Closer = due sooner · Bigger = time + criticality · Shape = priority.</p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-1.5 no-print">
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
                  <Button
                    variant={labelMode === 'sparse' ? 'secondary' : 'outline'}
                    size="sm"
                    className="h-7 px-2 text-xs"
                    title="Switch between Auto/Full labels and compact Sparse labels"
                    onClick={() => updateSettings({ orbitLabelMode: labelMode === 'sparse' ? 'auto' : 'sparse' })}
                  >
                    {labelMode === 'sparse' ? 'Sparse' : 'Auto'}
                  </Button>
                  {!fullscreen && toggleButton}
                </div>
              </div>
              <OrbitMap tasks={open} colorBy={colorBy} fullscreen={fullscreen} />
            </section>
          )}
        </FullscreenWrap>
        <div className="order-1 min-w-0 space-y-3 xl:order-none">
          <QuickCaptureBar className="no-print rounded-full px-4 py-3" />
          <Card className="rounded-[1.25rem]">
            <CardHeader>
              <div>
                <CardTitle>Up next</CardTitle>
                <CardDescription data-guide>Overdue first, then by priority</CardDescription>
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
    <div className="w-full space-y-3">
      <div className="text-center">
        <h1 className="text-2xl font-semibold tracking-tight">
          {greeting()}, {owner}
        </h1>
        <p className="text-[0.8rem] text-muted-foreground">
          {format(new Date(), DATE_FMT)} · {stats.overdue} overdue, {stats.tasksThisWeek} due this week
        </p>
        <div className="mt-2 inline-flex flex-wrap justify-center gap-2 no-print">
          <Button variant="outline" className="rounded-full" data-keys="G I" onClick={() => navigate('briefing')}>
            <Newspaper /> Briefing
          </Button>
          <Button className="rounded-full" data-keys="G Y" onClick={() => navigate('today')}>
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
      <div className="grid gap-3 lg:grid-cols-2 lg:items-start">
        <Card className="rounded-[1.25rem]">
          <CardHeader>
            <div>
              <CardTitle>Up next</CardTitle>
              <CardDescription data-guide>Overdue first, then by priority</CardDescription>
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
              <CardDescription data-guide>Long-term progress</CardDescription>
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
