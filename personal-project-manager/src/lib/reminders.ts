import { useEffect } from 'react';
import { addDays, addHours, format, setHours, setMinutes, startOfDay } from 'date-fns';
import { useWorkspace } from '@/hooks/useData';
import { navigate } from '@/hooks/useRoute';
import { buildBriefing, briefingSummary } from '@/lib/briefing';
import { notificationsSupported, notify, requestNotificationPermission } from '@/lib/notifications';
import { parseDate } from '@/lib/utils';
import { getSettings, updateSettings } from '@/store/settings';
import { toast } from '@/store/toast';
import { openTask } from '@/store/ui';
import type { Project, Task } from '@/types/models';

/**
 * Reminders for tasks and projects, shown as notifications on the computer (and as a message in
 * Orbit). They are checked every 20 seconds while Orbit is open in a tab or as an installed app;
 * a reminder that came due while Orbit was closed shows the next time it opens. The morning
 * briefing notification works the same way.
 */

const FIRED_KEY = 'orbit:reminders-fired';
const BRIEFING_KEY = 'orbit:briefing-sent';

export const localStamp = (d: Date) => format(d, "yyyy-MM-dd'T'HH:mm");

function readFired(): Record<string, true> {
  try {
    return JSON.parse(localStorage.getItem(FIRED_KEY) ?? '{}') as Record<string, true>;
  } catch {
    return {};
  }
}
function markFired(keys: string[]) {
  const fired = readFired();
  keys.forEach((k) => (fired[k] = true));
  // Keep the list short: only the latest few hundred matter.
  const entries = Object.keys(fired).slice(-400);
  try {
    localStorage.setItem(FIRED_KEY, JSON.stringify(Object.fromEntries(entries.map((k) => [k, true]))));
  } catch {
    /* Storage blocked: a reminder may show again after a reload, which is harmless. */
  }
}

/** Ready-made reminder times for a task or project, from its due or end date. */
export function reminderPresets(due: string | null | undefined, now = new Date()): { label: string; at: string }[] {
  const at9 = (d: Date) => localStamp(setMinutes(setHours(startOfDay(d), 9), 0));
  const out = [
    { label: 'In 1 hour', at: localStamp(addHours(now, 1)) },
    { label: 'Tomorrow 9:00', at: at9(addDays(now, 1)) },
  ];
  const d = parseDate(due);
  if (d) {
    const dayBefore = addDays(d, -1);
    if (dayBefore >= startOfDay(now)) out.push({ label: 'Day before, 9:00', at: at9(dayBefore) });
    if (d >= startOfDay(now)) out.push({ label: 'On the day, 9:00', at: at9(d) });
  }
  return out;
}

/** Turn notifications on when someone sets their first reminder (asks the browser once). */
export async function ensureNotifications(): Promise<boolean> {
  if (!notificationsSupported()) return false;
  if (getSettings().notifications && Notification.permission === 'granted') return true;
  const p = await requestNotificationPermission();
  if (p === 'granted') {
    updateSettings({ notifications: true });
    return true;
  }
  toast('Reminders will show inside Orbit only', { description: 'Allow notifications for this site in your browser to get them on your computer.' });
  return false;
}

function due(items: { reminderAt?: string | null; id: string }[], now: string, fired: Record<string, true>) {
  return items.filter((i) => i.reminderAt && i.reminderAt <= now && !fired[`${i.id}@${i.reminderAt}`]);
}

export function useReminders() {
  const { tasks, projects, progress, loaded } = useWorkspace();
  useEffect(() => {
    if (!loaded) return;
    const check = () => {
      const now = new Date();
      const stamp = localStamp(now);
      const fired = readFired();
      const t = due(tasks.filter((x) => x.status !== 'done'), stamp, fired) as Task[];
      const p = due(projects.filter((x) => !['completed', 'cancelled'].includes(x.status)), stamp, fired) as Project[];
      if (t.length || p.length) {
        markFired([...t, ...p].map((x) => `${x.id}@${x.reminderAt}`));
        const all = [...t.map((x) => ({ title: x.title, open: () => openTask(x.id), kind: 'Task' })), ...p.map((x) => ({ title: x.name, open: () => navigate('projects', x.id), kind: 'Project' }))];
        if (all.length > 3) {
          void notify(`${all.length} reminders`, all.map((a) => a.title).slice(0, 4).join(' · '), 'orbit-reminders', () => navigate('briefing'));
          toast(`${all.length} reminders`, { description: all.map((a) => a.title).slice(0, 3).join(' · '), action: { label: 'Briefing', onClick: () => navigate('briefing') } });
        } else
          for (const a of all) {
            void notify(`Reminder: ${a.title}`, `${a.kind} in Orbit · click to open`, `orbit-${a.title}`, a.open);
            toast(`Reminder: ${a.title}`, { description: a.kind, action: { label: 'Open', onClick: a.open } });
          }
      }
      // The morning briefing, once a day at the chosen time.
      const s = getSettings();
      const today = format(now, 'yyyy-MM-dd');
      let shownToday = false;
      try {
        shownToday = localStorage.getItem(BRIEFING_KEY) === today;
        if (s.briefingNotify && !shownToday && format(now, 'HH:mm') >= s.briefingTime) localStorage.setItem(BRIEFING_KEY, today);
      } catch {
        shownToday = true; // storage blocked: skip rather than repeat it every minute
      }
      if (s.briefingNotify && format(now, 'HH:mm') >= s.briefingTime && !shownToday) {
        const b = buildBriefing(tasks, projects, progress, s.dailyHours, now);
        void notify('Your day in Orbit', briefingSummary(b), 'orbit-briefing', () => navigate('briefing'));
      }
    };
    check();
    const id = setInterval(check, 20_000);
    return () => clearInterval(id);
  }, [tasks, projects, progress, loaded]);
}
