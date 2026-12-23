/** Wellness data hooks and the one-line summary on Today (kept apart so Today does not load the Wellness page). */
import { useLiveQuery } from 'dexie-react-hooks';
import { addDays, parseISO, startOfWeek } from 'date-fns';
import { HeartPulse } from 'lucide-react';
import { db } from '@/db/database';
import { navigate } from '@/hooks/useRoute';
import { activeMinutes } from '@/lib/activity';
import { round1, sumMacros } from '@/lib/nutrition';
import { todayISO, toISODate } from '@/lib/utils';
import { useSettings } from '@/store/settings';

const k = (n: number) => Math.round(n).toLocaleString();

export function useWellnessDay(day: string) {
  const meals = useLiveQuery(() => db.meals.where('date').equals(day).toArray(), [day]) ?? [];
  const activities = useLiveQuery(() => db.activities.where('date').equals(day).toArray(), [day]) ?? [];
  return { meals, activities, totals: sumMacros(meals.flatMap((m) => m.items)) };
}

/** Active (moderate-equivalent) minutes in the week containing `day`. */
export function useWeekActivity(day: string) {
  const weekStartsOn = useSettings((x) => x.weekStartsOn);
  const from = toISODate(startOfWeek(parseISO(day), { weekStartsOn }));
  const to = toISODate(addDays(parseISO(from), 6));
  const list = useLiveQuery(() => db.activities.where('date').between(from, to, true, true).toArray(), [from, to]) ?? [];
  return {
    from,
    minutes: list.reduce((s, a) => s + activeMinutes(a), 0),
    strengthDays: new Set(list.filter((a) => a.strength).map((a) => a.date)).size,
    list,
  };
}

/** Today page line: meals, calories, protein and this week's active minutes. */
export function WellnessStrip() {
  const on = useSettings((s) => s.wellness);
  const target = useSettings((s) => s.activeMinutesTarget);
  const day = todayISO();
  const { meals, totals } = useWellnessDay(day);
  const week = useWeekActivity(day);
  if (!on) return null;
  return (
    <button onClick={() => navigate('wellness')} className="mb-3 flex w-full flex-wrap items-center gap-3 rounded-xl border bg-card px-3 py-2 text-left text-[0.8rem] shadow-[var(--shadow-soft)] hover:bg-accent/40 cursor-pointer">
      <HeartPulse className="size-4 text-primary" />
      <span className="font-medium">Wellness</span>
      <span className="text-muted-foreground">
        {meals.length} {meals.length === 1 ? 'meal' : 'meals'} · ~{k(totals.kcal)} kcal · {round1(totals.protein)} g protein · active {k(week.minutes)}/{target} min this week
      </span>
      <span className="ml-auto text-[0.72rem] text-primary">Log a meal →</span>
    </button>
  );
}
