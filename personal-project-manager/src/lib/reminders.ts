import { useEffect } from 'react';
import { addDays, addHours, format, setHours, setMinutes, startOfDay } from 'date-fns';
import { useWorkspace } from '@/hooks/useData';
import { navigate } from '@/hooks/useRoute';
import { buildBriefing, briefingSummary } from '@/lib/briefing';
import { notificationPermission, notificationsSupported, notify, requestNotificationPermission } from '@/lib/notifications';
import { isDesktop, scheduleReminders, type ScheduledReminder } from '@/lib/desktop';
import { parseDate } from '@/lib/utils';
import { getSettings, updateSettings } from '@/store/settings';
import { toast } from '@/store/toast';
import { openTask } from '@/store/ui';
import type { Project, Task } from '@/types/models';

/**
 * Reminders for tasks and projects, shown as notifications on the computer (and as a message in
 * SS). They are checked every 20 seconds while SS is open in a tab or as an installed app;
 * a reminder that came due while SS was closed shows the next time it opens. The morning
 * briefing notification works the same way.
 *
 * In the Mac app the app itself shows the notifications (desktop/src-tauri/src/reminders.rs):
 * SS hands it the upcoming list, so they arrive on time even with the window closed. The
 * in-app messages still come from here.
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
  if (getSettings().notifications && notificationPermission() === 'granted') return true;
  const p = await requestNotificationPermission();
  if (p === 'granted') {
    updateSettings({ notifications: true });
    return true;
  }
  toast('Reminders will show inside SS only', { description: 'Allow notifications for this site in your browser to get them on your computer.' });
  return false;
}

function due(items: { reminderAt?: string | null; id: string }[], now: string, fired: Record<string, true>) {
  return items.filter((i) => i.reminderAt && i.reminderAt <= now && !fired[`${i.id}@${i.reminderAt}`]);
}

/** Keys match the web side's fired list, so a reminder is never shown twice. */
const reminderKey = (x: { id: string; reminderAt?: string | null }) => `${x.id}@${x.reminderAt}`;

/**
 * Everything the Mac app should show from now on: reminders not shown yet (and ones that just
 * came due, which the app de-duplicates itself), and the briefing for today and tomorrow.
 */
export function upcoming(tasks: Task[], projects: Project[], progress: Parameters<typeof buildBriefing>[2], now: Date): ScheduledReminder[] {
  const s = getSettings();
  if (!s.notifications) return [];
  const fired = readFired();
  const recent = localStamp(new Date(now.getTime() - 10 * 60_000));
  const keep = (x: { id: string; reminderAt?: string | null }) => !!x.reminderAt && (!fired[reminderKey(x)] || x.reminderAt >= recent);
  const at = (stamp: string) => parseDate(stamp)?.getTime() ?? new Date(stamp).getTime();
  const out: ScheduledReminder[] = [
    ...tasks
      .filter((x) => x.status !== 'done' && keep(x))
      .map((x) => ({ key: reminderKey(x), at: at(x.reminderAt!), title: `Reminder: ${x.title}`, body: 'Task in Sundial' })),
    ...projects
      .filter((x) => !['completed', 'cancelled'].includes(x.status) && keep(x))
      .map((x) => ({ key: reminderKey(x), at: at(x.reminderAt!), title: `Reminder: ${x.name}`, body: 'Project in Sundial' })),
  ].filter((r) => Number.isFinite(r.at));
  if (s.briefingNotify) {
    const [h, m] = s.briefingTime.split(':').map(Number);
    for (const day of [now, addDays(now, 1)]) {
      const when = setMinutes(setHours(startOfDay(day), h || 0), m || 0);
      out.push({ key: `briefing@${format(day, 'yyyy-MM-dd')}`, at: when.getTime(), title: 'Your day in Sundial', body: briefingSummary(buildBriefing(tasks, projects, progress, s.dailyHours, when)) });
    }
  }
  return out;
}

export function useReminders() {
  const { tasks, projects, progress, loaded } = useWorkspace();

  // Sync the desktop reminder schedule only when data changes (not on every 20-second tick).
  useEffect(() => {
    if (!loaded || !isDesktop) return;
    void scheduleReminders(upcoming(tasks, projects, progress, new Date()));
  }, [tasks, projects, progress, loaded]);

  useEffect(() => {
    if (!loaded) return;
    const remindedTasks = tasks.filter((x) => x.status !== 'done' && !!x.reminderAt);
    const remindedProjects = projects.filter((x) => !['completed', 'cancelled'].includes(x.status) && !!x.reminderAt);
    let lastDay = format(new Date(), 'yyyy-MM-dd');
    const check = () => {
      const now = new Date();
      const stamp = localStamp(now);
      const fired = readFired();
      const t = due(remindedTasks, stamp, fired) as Task[];
      const p = due(remindedProjects, stamp, fired) as Project[];
      if (t.length || p.length) {
        markFired([...t, ...p].map((x) => `${x.id}@${x.reminderAt}`));
        const all = [...t.map((x) => ({ title: x.title, open: () => openTask(x.id), kind: 'Task' })), ...p.map((x) => ({ title: x.name, open: () => navigate('projects', x.id), kind: 'Project' }))];
        if (all.length > 3) {
          if (!isDesktop) void notify(`${all.length} reminders`, all.map((a) => a.title).slice(0, 4).join(' · '), 'orbit-reminders', () => navigate('briefing'));
          toast(`${all.length} reminders`, { description: all.map((a) => a.title).slice(0, 3).join(' · '), action: { label: 'Briefing', onClick: () => navigate('briefing') } });
        } else
          for (const a of all) {
            if (!isDesktop) void notify(`Reminder: ${a.title}`, `${a.kind} in Sundial · click to open`, `orbit-${a.title}`, a.open);
            toast(`Reminder: ${a.title}`, { description: a.kind, action: { label: 'Open', onClick: a.open } });
          }
      }
      // The morning briefing, once a day at the chosen time.
      const s = getSettings();
      const today = format(now, 'yyyy-MM-dd');
      if (today !== lastDay) {
        lastDay = today;
        if (isDesktop) void scheduleReminders(upcoming(tasks, projects, progress, now));
      }
      let shownToday = false;
      try {
        shownToday = localStorage.getItem(BRIEFING_KEY) === today;
        if (s.briefingNotify && !shownToday && format(now, 'HH:mm') >= s.briefingTime) localStorage.setItem(BRIEFING_KEY, today);
      } catch {
        shownToday = true; // storage blocked: skip rather than repeat it every minute
      }
      if (s.briefingNotify && format(now, 'HH:mm') >= s.briefingTime && !shownToday) {
        const b = buildBriefing(tasks, projects, progress, s.dailyHours, now);
        if (!isDesktop) void notify('Your day in Sundial', briefingSummary(b), 'orbit-briefing', () => navigate('briefing'));
      }
    };
    check();
    const id = setInterval(check, 20_000);
    return () => clearInterval(id);
  }, [tasks, projects, progress, loaded]);
}
