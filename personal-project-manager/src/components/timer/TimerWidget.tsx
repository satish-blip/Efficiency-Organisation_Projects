import { useState } from 'react';
import { Pause, Play, Square, Timer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { NativeSelect } from '@/components/ui/input';
import { useWorkspace } from '@/hooks/useData';
import { useNow } from '@/hooks/useNow';
import { pauseTracking, resumeTracking, startTracking, stopTracking, trackerElapsed, trackerStore, useTracker, usePomodoro, pomodoroRemaining } from '@/store/timer';
import { cn, formatDuration } from '@/lib/utils';
import { toast } from '@/store/toast';
import { navigate } from '@/hooks/useRoute';

/** Top-bar time tracker: start, pause, resume, stop. */
export function TimerWidget() {
  const tracker = useTracker((s) => s);
  const pomo = usePomodoro((s) => s);
  const { tasks, taskById } = useWorkspace();
  const running = !!tracker.runningSince;
  const active = running || tracker.accumulatedMs > 0;
  const now = useNow(1000, active || pomo.running);
  const [pick, setPick] = useState('');
  const open = tasks.filter((t) => t.status !== 'done').sort((a, b) => a.title.localeCompare(b.title));
  const task = tracker.taskId ? taskById.get(tracker.taskId) : undefined;

  const stop = async () => {
    const m = await stopTracking();
    toast(m >= 1 ? `Logged ${m} min` : 'Timer stopped', { description: m >= 1 ? task?.title ?? 'Unassigned time' : 'Less than a minute, nothing logged.', tone: 'success' });
  };

  return (
    <div className="flex items-center gap-1.5">
      {pomo.running && (
        <button onClick={() => navigate('focus')} className="hidden md:inline-flex h-8 items-center gap-1.5 rounded-md bg-rose-500/10 px-2 text-xs font-semibold tabular-nums text-rose-600 dark:text-rose-300 cursor-pointer">
          🍅 {formatDuration(pomodoroRemaining(pomo, now))}
        </button>
      )}
      {active ? (
        <div className={cn('flex h-8 items-center gap-1 rounded-lg border pl-2.5 pr-1 text-xs shadow-[var(--shadow-soft)]', running ? 'border-emerald-500/40 bg-emerald-500/5' : 'bg-card')}>
          <span className={cn('size-1.5 rounded-full', running ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500')} />
          <span className="hidden max-w-[140px] truncate text-muted-foreground md:inline">{task?.title ?? 'Unassigned'}</span>
          <span className="font-semibold tabular-nums">{formatDuration(trackerElapsed(trackerStore.get(), now))}</span>
          {running ? (
            <Button variant="ghost" size="icon-sm" onClick={pauseTracking} aria-label="Pause timer">
              <Pause />
            </Button>
          ) : (
            <Button variant="ghost" size="icon-sm" onClick={resumeTracking} aria-label="Resume timer">
              <Play />
            </Button>
          )}
          <Button variant="ghost" size="icon-sm" onClick={stop} aria-label="Stop timer">
            <Square className="fill-current !size-3" />
          </Button>
        </div>
      ) : (
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Start timer">
              <Timer />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-72 space-y-2">
            <p className="text-xs font-semibold">Start time tracking</p>
            <NativeSelect value={pick} onChange={setPick} placeholder="No task (unassigned)" options={open.map((t) => ({ value: t.id, label: t.title }))} aria-label="Task" />
            <Button className="w-full" onClick={() => startTracking(pick || null)}>
              <Play /> Start timer
            </Button>
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}
