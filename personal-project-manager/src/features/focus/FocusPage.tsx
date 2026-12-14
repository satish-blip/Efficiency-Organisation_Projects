import { draggableProps, useDropTarget, type DragItem } from '@/lib/drag';
import { addToSprint, setTaskDue } from '@/lib/dropActions';
import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { format } from 'date-fns';
import { AlarmClock, Check, Coffee, Flame, Pause, Play, RotateCcw, Sun, Timer, X, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/input';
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

function FocusTask({ task }: { task: Task }) {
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
          <button onClick={() => startPomodoro(task.id)} className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer" aria-label="Pomodoro on this task" title="Pomodoro on this task">
            🍅
          </button>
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

function Bucket({ title, icon, tasks, tone, empty, onDrop }: { title: string; icon: React.ReactNode; tasks: Task[]; tone: string; empty: string; onDrop?: (item: DragItem) => void }) {
  const drop = useDropTarget({ accept: onDrop ? ['task'] : [], onDrop });
  return (
    <section {...drop.props} data-drop-bucket={title} className={cn('flex min-h-0 flex-col rounded-xl transition-colors', drop.active && 'outline-1 outline-dashed outline-primary/40', drop.over && 'bg-primary/5 outline-primary outline-solid')}>
      <header className="mb-2.5 flex items-center gap-2">
        <span className={cn('flex size-6 items-center justify-center rounded-md [&_svg]:size-3.5', tone)}>{icon}</span>
        <h2 className="text-sm font-semibold">{title}</h2>
        <span className="text-xs text-muted-foreground tabular-nums">{tasks.length}</span>
      </header>
      <div className="flex-1 space-y-2 overflow-y-auto pr-1">
        <AnimatePresence initial={false}>
          {tasks.map((t) => (
            <FocusTask key={t.id} task={t} />
          ))}
        </AnimatePresence>
        {tasks.length === 0 && <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">{empty}</p>}
      </div>
    </section>
  );
}

/** Distraction-free focus mode: today's work, critical work, overdue, current sprint + Pomodoro. */
export function FocusPage() {
  const { tasks, projects, taskById } = useWorkspace();
  const pomo = usePomodoro((s) => s);
  const settings = useSettings((s) => s);
  const now = useNow(1000);
  const b = focusBuckets(tasks);
  const sort = (list: Task[]) => sortTasks(list, { key: 'priority', direction: 'desc' }, projects);
  const remaining = pomodoroRemaining(pomo, now);
  const total = (pomo.phase === 'work' ? settings.pomodoroWork : pomo.phase === 'break' ? settings.pomodoroBreak : settings.pomodoroLongBreak) * 60_000;
  const pct = Math.round(((total - remaining) / total) * 100);
  const focusTask = pomo.taskId ? taskById.get(pomo.taskId) : undefined;
  const open = tasks.filter((t) => t.status !== 'done');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('[role="dialog"]')) navigate('dashboard');
      if (e.key === ' ' && (e.target as HTMLElement).tagName === 'BODY') {
        e.preventDefault();
        if (pomodoroStore.get().running) pausePomodoro();
        else startPomodoro();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    document.title = pomo.running ? `${formatDuration(remaining)} · ${PHASE_LABEL[pomo.phase]} · Orbit` : 'Focus · Orbit';
    return () => {
      document.title = 'Orbit · Personal Project & Goal Manager';
    };
  }, [remaining, pomo.running, pomo.phase]);

  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-gradient-to-b from-primary/[0.06] via-background to-background">
      <div className="pointer-events-none absolute -top-40 left-1/2 h-80 w-[60rem] -translate-x-1/2 rounded-full bg-primary/10 blur-3xl" />
      <header className="relative flex items-center justify-between px-5 py-4 sm:px-8">
        <div>
          <p className="text-[0.7rem] font-medium uppercase tracking-[0.18em] text-muted-foreground">Focus mode</p>
          <p className="text-lg font-semibold tabular-nums">{format(now, 'EEEE · HH:mm')}</p>
        </div>
        <Button variant="outline" onClick={() => navigate('dashboard')}>
          <X /> Exit <span className="hidden text-muted-foreground sm:inline">Esc</span>
        </Button>
      </header>

      <div className="relative grid min-h-0 flex-1 gap-6 overflow-y-auto px-5 pb-6 sm:px-8 lg:grid-cols-[340px_1fr] lg:overflow-hidden">
        <div className="glass flex flex-col items-center rounded-2xl border p-6 shadow-[var(--shadow-float)] lg:self-start">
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
              <Button size="lg" onClick={() => startPomodoro()}>
                <Play /> {remaining < total ? 'Resume' : 'Start'}
              </Button>
            )}
            <Button size="lg" variant="outline" onClick={() => resetPomodoro(pomo.phase)} aria-label="Reset">
              <RotateCcw />
            </Button>
          </div>
          <div className="mt-5 w-full space-y-1.5">
            <p className="text-[0.7rem] font-medium text-muted-foreground">Working on</p>
            <NativeSelect value={pomo.taskId ?? ''} onChange={(v) => pomodoroStore.set({ taskId: v || null })} placeholder="No specific task" options={open.map((t) => ({ value: t.id, label: t.title }))} aria-label="Focus task" />
            {focusTask && <p className="truncate text-xs text-muted-foreground">Sessions are logged to “{focusTask.title}”.</p>}
          </div>
          <div className="mt-4 flex gap-1.5" aria-label="Completed sessions">
            {Array.from({ length: 4 }, (_, i) => (
              <span key={i} className={cn('size-2 rounded-full', i < pomo.completedWork % 4 || (pomo.completedWork > 0 && pomo.completedWork % 4 === 0 && pomo.phase === 'longBreak') ? 'bg-primary' : 'bg-muted-foreground/25')} />
            ))}
          </div>
          <p className="mt-2 text-[0.7rem] text-muted-foreground">{pomo.completedWork} sessions today · Space to start/pause</p>
        </div>

        <div className="grid min-h-0 gap-6 md:grid-cols-2 lg:overflow-hidden">
          <Bucket title="Today" icon={<Sun />} tasks={sort(b.today)} tone="bg-amber-500/15 text-amber-600 dark:text-amber-400" empty="Nothing due today." onDrop={(i) => void setTaskDue(i.id, 'today')} />
          <Bucket title="Overdue" icon={<AlarmClock />} tasks={sort(b.overdue)} tone="bg-red-500/15 text-red-600 dark:text-red-400" empty="No overdue work. 🎉" />
          <Bucket title="Critical work" icon={<Flame />} tasks={sort(b.critical)} tone="bg-orange-500/15 text-orange-600 dark:text-orange-400" empty="No critical tasks." />
          <Bucket title="Current sprint" icon={<Zap />} tasks={sort(b.sprint)} tone="bg-primary/15 text-primary" empty="Drag tasks here, or add them from the task editor or table." onDrop={(i) => void addToSprint(i.id)} />
        </div>
      </div>
    </div>
  );
}
