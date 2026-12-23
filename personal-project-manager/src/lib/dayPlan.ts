import { format } from 'date-fns';
import { slotMinutes } from '@/lib/utils';
import type { Task } from '@/types/models';

/** My day's working window and grid, shared by the page and anything that plans onto it. */
export const START_HOUR = 6;
export const END_HOUR = 23;
export const SNAP = 15;
export const MIN_MINUTES = 30;

export const minutesOf = (at: string) => {
  const [h, m] = at.slice(11, 16).split(':').map(Number);
  return h * 60 + m;
};
export const atOf = (day: string, minutes: number) => `${day}T${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
export const clock = (minutes: number) => format(new Date(2000, 0, 1, Math.floor(minutes / 60), minutes % 60), 'H:mm');
export const snap = (m: number) => Math.round(m / SNAP) * SNAP;
/** Keep a block inside the hours on screen (`from`–`to`, in minutes); the usual working window when not given. */
export const clampStart = (m: number, len: number, from = START_HOUR * 60, to = END_HOUR * 60) => Math.max(from, Math.min(to - len, m));
/** Where a planned task sits. Its own time always wins, even outside the working window (a 04:30 start stays at 04:30). */
export const slotOf = (t: Task): { start: number; length: number } => {
  const start = Math.max(0, Math.min(24 * 60 - SNAP, minutesOf(t.scheduledAt!) || 0));
  return { start, length: Math.min(lengthOf(t), 24 * 60 - start) };
};
export const lengthOf = (t: Task) => Math.max(MIN_MINUTES, slotMinutes(t));

/**
 * First free gap on `day` for `task`, from `now` (when planning today) or 9:00, never overlapping
 * other open blocks. If no gap fits its full length, the first gap of at least 30 minutes is used
 * and the block shortened to fit. `blocked` adds times taken by something else, such as meetings from
 * an imported calendar. Null when the day is full.
 */
export function findFreeSlot(tasks: Task[], day: string, task: Task, now: Date | null, blocked: readonly (readonly [number, number])[] = []): { start: number; length: number } | null {
  const len = lengthOf(task);
  const from = snap(now ? Math.max(START_HOUR * 60, now.getHours() * 60 + now.getMinutes() + 5) : 9 * 60);
  const busy: (readonly [number, number])[] = tasks
    .filter((t) => t.id !== task.id && t.status !== 'done' && t.scheduledAt?.startsWith(day))
    .map((t) => {
      const s = slotOf(t);
      return [s.start, s.start + s.length] as const;
    })
    .concat(blocked)
    .sort((a, b) => a[0] - b[0]);
  const gaps: { start: number; length: number }[] = [];
  let t = from;
  for (const [s, e] of busy) {
    if (s > t) gaps.push({ start: t, length: s - t });
    if (e > t) t = Math.ceil(e / SNAP) * SNAP;
  }
  if (END_HOUR * 60 > t) gaps.push({ start: t, length: END_HOUR * 60 - t });
  const full = gaps.find((g) => g.length >= len);
  if (full) return { start: full.start, length: len };
  const part = gaps.find((g) => g.length >= MIN_MINUTES);
  return part ? { start: part.start, length: Math.floor(part.length / SNAP) * SNAP } : null;
}
