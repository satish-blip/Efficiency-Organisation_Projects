/**
 * Time tracking timer (start / pause / resume / stop) and Pomodoro timer.
 * State is persisted to LocalStorage so a running timer survives reloads.
 */
import type { ID } from '@/types/models';
import { createStore, useStore } from './createStore';
import { logTime } from '@/db/repository';
import { getSettings } from './settings';
import { notify } from '@/lib/notifications';
import { toast } from './toast';
import { todayISO } from '@/lib/utils';

export interface TrackerState {
  taskId: ID | null;
  /** Epoch ms when the current running segment started; null while paused/stopped. */
  runningSince: number | null;
  /** Milliseconds accumulated across finished segments. */
  accumulatedMs: number;
  /** ISO time the session first started (used for the time entry). */
  sessionStart: string | null;
}

export type PomodoroPhase = 'work' | 'break' | 'longBreak';
export interface PomodoroState {
  phase: PomodoroPhase;
  running: boolean;
  endsAt: number | null;
  remainingMs: number;
  completedWork: number;
  /** The day `completedWork` counts, so a new day starts at none. */
  day?: string;
  taskId: ID | null;
}

const TKEY = 'orbit:tracker';
const PKEY = 'orbit:pomodoro';

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...(JSON.parse(raw) as T) } : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore quota errors */
  }
}

export const trackerStore = createStore<TrackerState>(
  read<TrackerState>(TKEY, { taskId: null, runningSince: null, accumulatedMs: 0, sessionStart: null }),
  (s) => write(TKEY, s),
);

export const useTracker = <S,>(sel: (s: TrackerState) => S) => useStore(trackerStore, sel);

export function trackerElapsed(s: TrackerState, now = Date.now()): number {
  return s.accumulatedMs + (s.runningSince ? now - s.runningSince : 0);
}

/**
 * Only one clock runs at a time, so the same minutes are never logged twice: starting the
 * stopwatch pauses a running focus session, and starting a focus session stops (and logs) the
 * stopwatch.
 */
function pauseFocusSession(): void {
  if (!pomodoroStore.get().running) return;
  pausePomodoro();
  toast('Focus session paused', { description: 'The stopwatch is running instead, so time is not counted twice.' });
}

export function startTracking(taskId: ID | null): void {
  pauseFocusSession();
  const s = trackerStore.get();
  if (s.runningSince || s.accumulatedMs > 0) void stopTracking();
  trackerStore.set({ taskId, runningSince: Date.now(), accumulatedMs: 0, sessionStart: new Date().toISOString() });
}

export function pauseTracking(): void {
  const s = trackerStore.get();
  if (!s.runningSince) return;
  trackerStore.set({ accumulatedMs: trackerElapsed(s), runningSince: null });
}

export function resumeTracking(): void {
  const s = trackerStore.get();
  if (s.runningSince || !s.sessionStart) return;
  pauseFocusSession();
  trackerStore.set({ runningSince: Date.now() });
}

/** Stop the timer and save the tracked time as a time entry. Returns minutes logged. */
export async function stopTracking(note = ''): Promise<number> {
  const s = trackerStore.get();
  const ms = trackerElapsed(s);
  trackerStore.set({ taskId: null, runningSince: null, accumulatedMs: 0, sessionStart: null });
  const minutes = Math.round(ms / 60000);
  if (minutes >= 1 && s.sessionStart) {
    await logTime({
      taskId: s.taskId,
      projectId: null,
      start: s.sessionStart,
      end: new Date().toISOString(),
      minutes,
      source: 'timer',
      note,
    });
  }
  return minutes;
}

/* ----------------------------------------------------------------------------- Pomodoro */

function phaseMs(phase: PomodoroPhase): number {
  const st = getSettings();
  const min = phase === 'work' ? st.pomodoroWork : phase === 'break' ? st.pomodoroBreak : st.pomodoroLongBreak;
  return min * 60_000;
}

export const pomodoroStore = createStore<PomodoroState>(
  read<PomodoroState>(PKEY, {
    phase: 'work',
    running: false,
    endsAt: null,
    remainingMs: phaseMs('work'),
    completedWork: 0,
    taskId: null,
  }),
  (s) => write(PKEY, s),
);

/** Focus sessions finished today. */
export const sessionsToday = (s: PomodoroState): number => (s.day === todayISO() ? s.completedWork : 0);

export const usePomodoro = <S,>(sel: (s: PomodoroState) => S) => useStore(pomodoroStore, sel);

export function pomodoroRemaining(s: PomodoroState, now = Date.now()): number {
  return s.running && s.endsAt ? Math.max(0, s.endsAt - now) : s.remainingMs;
}

/** A new length in Settings applies at once to a session that has not started. One under way keeps its time. */
export function pomodoroLengthChanged(phase: PomodoroPhase, beforeMinutes: number): void {
  const s = pomodoroStore.get();
  if (!s.running && s.phase === phase && s.remainingMs === beforeMinutes * 60_000) pomodoroStore.set({ remainingMs: phaseMs(phase) });
}

export function startPomodoro(taskId?: ID | null): void {
  const t = trackerStore.get();
  if (t.runningSince || t.accumulatedMs > 0) {
    void stopTracking();
    toast('Stopwatch stopped and logged', { description: 'The focus session counts the time now, so it is not counted twice.' });
  }
  const s = pomodoroStore.get();
  pomodoroStore.set({
    running: true,
    endsAt: Date.now() + s.remainingMs,
    taskId: taskId === undefined ? s.taskId : taskId,
  });
}

export function pausePomodoro(): void {
  const s = pomodoroStore.get();
  pomodoroStore.set({ running: false, remainingMs: pomodoroRemaining(s), endsAt: null });
}

export function resetPomodoro(phase: PomodoroPhase = 'work'): void {
  pomodoroStore.set({ phase, running: false, endsAt: null, remainingMs: phaseMs(phase) });
}

/** Called every second by the app shell: completes a phase when its time is up. */
export async function tickPomodoro(): Promise<void> {
  const s = pomodoroStore.get();
  if (!s.running || !s.endsAt || Date.now() < s.endsAt) return;
  if (s.phase === 'work') {
    const minutes = Math.round(phaseMs('work') / 60000);
    // When it was due to end: the app may have been closed in the meantime.
    const end = new Date(s.endsAt);
    const completed = sessionsToday(s) + 1;
    const next: PomodoroPhase = completed % 4 === 0 ? 'longBreak' : 'break';
    // Moved on before the time is saved, so the next tick can't log the same session again.
    pomodoroStore.set({ completedWork: completed, day: todayISO(), phase: next, running: false, endsAt: null, remainingMs: phaseMs(next) });
    await logTime({
      taskId: s.taskId,
      projectId: null,
      start: new Date(end.getTime() - minutes * 60000).toISOString(),
      end: end.toISOString(),
      minutes,
      source: 'pomodoro',
      note: 'Pomodoro focus session',
    });
    notify('Focus session complete', `Nice work. Time for a ${next === 'longBreak' ? 'long ' : ''}break.`);
  } else {
    pomodoroStore.set({ phase: 'work', running: false, endsAt: null, remainingMs: phaseMs('work') });
    notify('Break over', 'Ready for the next focus session?');
  }
}
