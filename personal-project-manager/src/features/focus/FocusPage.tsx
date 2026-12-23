import { draggableProps, useDropTarget, type DragItem } from '@/lib/drag';
import { planToday } from '@/lib/dropActions';
import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { format } from 'date-fns';
import { AlarmClock, ArrowUpRight, Check, Coffee, Flame, Pause, Play, RotateCcw, Shuffle, Timer, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PinnedWisdom } from '@/components/common/PinnedWisdom';
import { TaskPicker } from '@/components/common/TaskPicker';
import { Ring } from '@/components/ui/progress';
import { DueLabel, PriorityBadge, ProjectDot } from '@/components/common/badges';
import { useWorkspace } from '@/hooks/useData';
import { useNow } from '@/hooks/useNow';
import { navigate } from '@/hooks/useRoute';
import { updateTask } from '@/db/repository';
import { focusBuckets, sortTasks } from '@/lib/filters';
import { pausePomodoro, pomodoroRemaining, pomodoroStore, resetPomodoro, startPomodoro, startTracking, usePomodoro, type PomodoroPhase } from '@/store/timer';
import { useSettings } from '@/store/settings';
import { openTask } from '@/store/ui';
import { cn, formatDuration } from '@/lib/utils';
import type { Task } from '@/types/models';
import { toast } from '@/store/toast';

const PHASE_LABEL: Record<PomodoroPhase, string> = { work: 'Focus', break: 'Short break', longBreak: 'Long break' };

function FocusTask({ task, onFocus }: { task: Task; onFocus?: () => void }) {
  const { projectById } = useWorkspace();
  const p = task.projectId ? projectById.get(task.projectId) : undefined;
  return (
    <motion.div layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 30 }}>
    <div {...draggableProps({ kind: 'task', id: task.id, label: task.title })} className="group flex cursor-grab items-start gap-3 active:cursor-grabbing rounded-lg border bg-card/70 p-3 transition-colors hover:bg-card">
      <button
        onClick={() => {
          void updateTask(task.id, { status: 'done' });
          toast('Nice. Task completed', { description: task.title, tone: 'success', action: { label: 'Undo', onClick: () => void updateTask(task.id, { status: task.status }) } });
        }}
        className="mt-0.5 flex size-[18px] shrink-0 items-center justify-center rounded-full border-2 border-muted-foreground/40 text-transparent transition-colors hover:border-emerald-500 hover:text-emerald-500 cursor-pointer"
        aria-label={`Complete ${task.title}`}
      >
        <Check className="size-3" strokeWidth={3} />
      </button>
      <button onClick={() => openTask(task.id)} className="min-w-0 flex-1 text-left cursor-pointer">
        <p className="text-[0.85rem] font-medium leading-snug">{task.title}</p>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-[0.7rem] text-muted-foreground">
          {p && (
            <span className="inline-flex items-center gap-1">
              <ProjectDot color={p.color} /> {p.name}
            </span>
          )}
          <DueLabel task={task} />
        </div>
      </button>
      <div className="flex items-center gap-1">
        <div className="flex opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
          {onFocus && (
            <button onClick={onFocus} className="rounded px-1.5 py-1 text-[0.7rem] font-medium text-primary hover:bg-primary/10 cursor-pointer" title="Make this the Now task">
              Focus on this
            </button>
          )}
          <button onClick={() => startTracking(task.id)} className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer" aria-label="Track time" title="Track time">
            <Timer className="size-3.5" />
          </button>
        </div>
        <PriorityBadge priority={task.priority} compact />
      </div>
    </div>
    </motion.div>
  );
}

/** The one task in focus: big, with Done, Start and "Pick another task". */
function NowCard({ task, onPick, onDone }: { task: Task | undefined; onPick: (id: string | null) => void; onDone: (t: Task) => void }) {
  const { projectById } = useWorkspace();
  const [picking, setPicking] = useState(false);
  const p = task?.projectId ? projectById.get(task.projectId) : undefined;
  return (
    <section className="glass rounded-2xl border p-5 shadow-[var(--shadow-float)] sm:p-6">
      <p className="text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-primary">Now</p>
      {task ? (
        <>
          <button onClick={() => openTask(task.id)} className="mt-1.5 block text-left text-xl font-semibold leading-snug tracking-tight hover:underline sm:text-2xl cursor-pointer">
            {task.title}
          </button>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {p && (
              <span className="inline-flex items-center gap-1">
                <ProjectDot color={p.color} /> {p.name}
              </span>
            )}
            <DueLabel task={task} />
            <PriorityBadge priority={task.priority} />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={() => onDone(task)}>
              <Check /> Done
            </Button>
            <Button variant="outline" onClick={() => setPicking((v) => !v)} aria-expanded={picking}>
              <Shuffle /> Pick another task
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="mt-1.5 text-lg font-semibold">Nothing lined up</p>
          <p className="mt-1 text-sm text-muted-foreground">Pick a task to work on, or plan some on Today.</p>
          <div className="mt-4">
            <Button variant="outline" onClick={() => setPicking((v) => !v)} aria-expanded={picking}>
              <Shuffle /> Pick a task
            </Button>
          </div>
        </>
      )}
      {picking && (
        <div className="mt-3 max-w-md">
          <TaskPicker
            value={task?.id ?? null}
            autoOpen
            placeholder="Search your tasks"
            onChange={(id) => {
              onPick(id);
              setPicking(false);
            }}
          />
        </div>
      )}
    </section>
  );
}

/** A short list under the Now card. Dropping a task here plans it for today. */
function QueueList({ title, icon, tone, tasks, onFocus, onDrop, empty }: { title: string; icon: React.ReactNode; tone: string; tasks: Task[]; onFocus: (id: string) => void; onDrop?: (item: DragItem) => void; empty?: string }) {
  const drop = useDropTarget({ accept: onDrop ? ['task'] : [], onDrop });
  return (
    <section {...drop.props} className={cn('rounded-xl transition-colors', drop.active && 'outline-1 outline-dashed outline-primary/40', drop.over && 'bg-primary/5 outline-primary outline-solid')}>
      <header className="mb-2 flex items-center gap-2">
        <span className={cn('flex size-6 items-center justify-center rounded-md [&_svg]:size-3.5', tone)}>{icon}</span>
        <h2 className="text-sm font-semibold">{title}</h2>
      </header>
      <div className="space-y-2">
        <AnimatePresence initial={false}>
          {tasks.map((t) => (
            <FocusTask key={t.id} task={t} onFocus={() => onFocus(t.id)} />
          ))}
        </AnimatePresence>
        {tasks.length === 0 && empty && <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">{empty}</p>}
      </div>
    </section>
  );
}

/**
 * Focus mode, the full-screen mode of Today: a Pomodoro timer, ONE task in focus ("Now") and
 * the next few after it. The queue is today's tasks (due or planned today) by priority, then work
 * in progress, then the top Critical and High. Overdue work stays out of the way behind a count.
 */
export function FocusPage() {
  const { tasks, projects, taskById } = useWorkspace();
  const pomo = usePomodoro((s) => s);
  const settings = useSettings((s) => s);
  const now = useNow(1000);
  const b = focusBuckets(tasks);
  const sort = (list: Task[]) => sortTasks(list, { key: 'priority', direction: 'desc' }, projects);
  const queue = [...sort(b.today), ...b.next];
  const [showOverdue, setShowOverdue] = useState(false);
  const remaining = pomodoroRemaining(pomo, now);
  const total = (pomo.phase === 'work' ? settings.pomodoroWork : pomo.phase === 'break' ? settings.pomodoroBreak : settings.pomodoroLongBreak) * 60_000;
  const pct = Math.round(((total - remaining) / total) * 100);
  const focusTask = pomo.taskId ? taskById.get(pomo.taskId) : undefined;
  const nowTask = focusTask && focusTask.status !== 'done' ? focusTask : queue[0];
  const upNext = queue.filter((t) => t.id !== nowTask?.id).slice(0, 4);
  const overdue = sort(b.overdue).filter((t) => t.id !== nowTask?.id);
  const complete = (t: Task) => {
    void updateTask(t.id, { status: 'done' });
    const following = upNext[0] ?? null;
    pomodoroStore.set({ taskId: following?.id ?? null });
    toast('Nice. Task completed', { description: t.title, tone: 'success', action: { label: 'Undo', onClick: () => { void updateTask(t.id, { status: t.status }); pomodoroStore.set({ taskId: t.id }); } } });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('[role="dialog"]') && !(e.target as HTMLElement).closest?.('input')) navigate('today');
      if (e.key === ' ' && (e.target as HTMLElement).tagName === 'BODY') {
        e.preventDefault();
        if (pomodoroStore.get().running) pausePomodoro();
        else startPomodoro(pomodoroStore.get().taskId ?? undefined);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    document.title = pomo.running ? `${formatDuration(remaining)} · ${PHASE_LABEL[pomo.phase]} · Sundial` : 'Focus · Sundial';
    return () => {
      document.title = 'Sundial';
    };
  }, [remaining, pomo.running, pomo.phase]);

  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-gradient-to-b from-primary/[0.06] via-background to-background">
      <div className="pointer-events-none absolute -top-40 left-1/2 h-80 w-[60rem] -translate-x-1/2 rounded-full bg-primary/10 blur-3xl" />
      <header className="relative flex items-center justify-between gap-4 px-5 py-4 sm:px-8">
        <div className="min-w-0">
          <p className="text-[0.7rem] font-medium uppercase tracking-[0.18em] text-muted-foreground">Focus mode</p>
          <p className="text-lg font-semibold tabular-nums">{format(now, 'EEEE · HH:mm')}</p>
          <PinnedWisdom place="focus" className="mt-0.5" />
        </div>
        <Button variant="outline" onClick={() => navigate('today')}>
          <X /> Exit <span className="hidden text-muted-foreground sm:inline">Esc</span>
        </Button>
      </header>

      <div className="relative grid min-h-0 flex-1 gap-6 overflow-y-auto px-5 pb-6 sm:px-8 [&>*]:min-w-0 grid-cols-[minmax(0,1fr)] lg:grid-cols-[340px_minmax(0,1fr)] lg:overflow-hidden">
        <div className="glass order-2 flex flex-col items-center rounded-2xl border p-6 shadow-[var(--shadow-float)] lg:order-1 lg:self-start">
          <div className="mb-4 flex gap-1 rounded-lg bg-muted p-0.5">
            {(['work', 'break', 'longBreak'] as PomodoroPhase[]).map((p) => (
              <button key={p} onClick={() => resetPomodoro(p)} className={cn('rounded-md px-2.5 py-1 text-[0.72rem] font-medium cursor-pointer', pomo.phase === p ? 'bg-card shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
                {PHASE_LABEL[p]}
              </button>
            ))}
          </div>
          <Ring value={pct} size={210} stroke={10} color={pomo.phase === 'work' ? 'var(--primary)' : '#12a594'}>
            <div className="flex flex-col items-center">
              <span className="text-5xl font-semibold tracking-tight tabular-nums">{formatDuration(remaining)}</span>
              <span className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
                {pomo.phase === 'work' ? <Flame className="size-3" /> : <Coffee className="size-3" />} {PHASE_LABEL[pomo.phase]}
              </span>
            </div>
          </Ring>
          <div className="mt-5 flex gap-2">
            {pomo.running ? (
              <Button size="lg" variant="secondary" onClick={pausePomodoro}>
                <Pause /> Pause
              </Button>
            ) : (
              <Button size="lg" onClick={() => startPomodoro(nowTask?.id)}>
                <Play /> {remaining < total ? 'Resume' : 'Start'}
              </Button>
            )}
            <Button size="lg" variant="outline" onClick={() => resetPomodoro(pomo.phase)} aria-label="Reset">
              <RotateCcw />
            </Button>
          </div>
          {nowTask && <p className="mt-4 max-w-full truncate text-xs text-muted-foreground">Sessions are logged to “{nowTask.title}”.</p>}
          <div className="mt-4 flex gap-1.5" aria-label="Completed sessions">
            {Array.from({ length: 4 }, (_, i) => (
              <span key={i} className={cn('size-2 rounded-full', i < pomo.completedWork % 4 || (pomo.completedWork > 0 && pomo.completedWork % 4 === 0 && pomo.phase === 'longBreak') ? 'bg-primary' : 'bg-muted-foreground/25')} />
            ))}
          </div>
          <p className="mt-2 text-[0.7rem] text-muted-foreground">{pomo.completedWork} sessions today · Space to start/pause</p>
        </div>

        {/* On phones the task comes first, the timer under it. */}
        <div className="order-1 mx-auto w-full max-w-2xl space-y-6 lg:order-2 lg:overflow-y-auto lg:pr-1">
          <NowCard task={nowTask} onPick={(id) => pomodoroStore.set({ taskId: id })} onDone={complete} />
          <QueueList
            title="Up next"
            icon={<ArrowUpRight />}
            tone="bg-primary/15 text-primary"
            tasks={upNext}
            onFocus={(id) => pomodoroStore.set({ taskId: id })}
            onDrop={(i) => void planToday(i.id)}
            empty="Nothing else lined up. Drag a task here to plan it for today."
          />
          {overdue.length > 0 && (
            <div>
              <button onClick={() => setShowOverdue((v) => !v)} aria-expanded={showOverdue} className="inline-flex items-center gap-2 rounded-full bg-red-500/10 px-3 py-1 text-xs font-medium text-red-600 hover:bg-red-500/15 dark:text-red-400 cursor-pointer">
                <AlarmClock className="size-3.5" /> {overdue.length} overdue {overdue.length === 1 ? 'task' : 'tasks'} · {showOverdue ? 'Hide' : 'Show'}
              </button>
              {showOverdue && (
                <div className="mt-3">
                  <QueueList title="Overdue" icon={<AlarmClock />} tone="bg-red-500/15 text-red-600 dark:text-red-400" tasks={overdue} onFocus={(id) => pomodoroStore.set({ taskId: id })} />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
