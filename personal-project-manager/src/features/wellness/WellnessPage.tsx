/**
 * Wellness: meals with approximate macros (offline food table) and an activity log against a weekly
 * active-minutes target. Private: never part of team views, reports or the Team OS export.
 */
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { addDays, format, parseISO, startOfWeek } from 'date-fns';
import { ChevronLeft, ChevronRight, Dumbbell, HeartPulse, Plus, Search, Trash2, Utensils } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty';
import { Field, Input, NativeSelect } from '@/components/ui/input';
import { Progress, Ring } from '@/components/ui/progress';
import { Segmented } from '@/components/ui/tabs';
import { DurationPicker } from '@/components/common/DurationPicker';
import { db } from '@/db/database';
import { navigate } from '@/hooks/useRoute';
import { usePersistentState } from '@/hooks/usePersistentState';
import { FOODS, FOOD_GROUPS, type Food } from '@/lib/foods';
import { parseItem, parseMeal, range, round1, suggestFoods, sumMacros } from '@/lib/nutrition';
import { ACTIVITY_KINDS, activeMinutes, caloriesBurned, intensityOf, kindById, parseActivity } from '@/lib/activity';
import { cn, todayISO, toISODate, uid, nowISO } from '@/lib/utils';
import { updateSettings, useSettings } from '@/store/settings';
import { toast } from '@/store/toast';
import { deleteRow } from '@/db/removal';
import { askDelete } from '@/lib/deleteActions';
import { MEAL_SLOTS, type Activity, type Macros, type Meal, type MealItem, type MealSlot, type MyFood } from '@/types/wellness';
import { MiniBars } from '@/features/team/ui';
import { useWeekActivity, useWellnessDay } from './WellnessStrip';

const SLOT_LABEL: Record<MealSlot, string> = { breakfast: 'Breakfast', lunch: 'Lunch', snack: 'Snack', dinner: 'Dinner' };
const slotNow = (): MealSlot => {
  const h = new Date().getHours();
  return h < 11 ? 'breakfast' : h < 16 ? 'lunch' : h < 19 ? 'snack' : 'dinner';
};
const k = (n: number) => Math.round(n).toLocaleString();

export function WellnessPage() {
  const on = useSettings((s) => s.wellness);
  const [tab, setTab] = usePersistentState<'today' | 'week' | 'foods'>('wellness-tab', 'today');
  const [day, setDay] = useState(todayISO());
  if (!on) {
    return (
      <div>
        <PageHeader icon={<HeartPulse />} title="Wellness" />
        <Card>
          <EmptyState
            icon={<HeartPulse />}
            title="Wellness is off"
            description="Log meals in plain words and see approximate calories, protein, carbs, fat and fibre, plus your activity against a weekly target. Works offline. Private to you."
            action={
              <div className="flex gap-2">
                <Button onClick={() => updateSettings({ wellness: true })}>Switch on Wellness</Button>
                <Button variant="outline" onClick={() => navigate('settings')}>
                  Settings
                </Button>
              </div>
            }
          />
        </Card>
      </div>
    );
  }
  const today = day === todayISO();
  return (
    <div>
      <PageHeader
        icon={<HeartPulse />}
        title="Wellness"
        description={`${format(parseISO(day), 'EEEE d MMMM')} · estimates, not medical or diet advice`}
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <Segmented value={tab} onChange={setTab} options={[{ value: 'today', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'foods', label: 'My foods' }]} />
            <Button variant="outline" size="icon-sm" onClick={() => setDay(toISODate(addDays(parseISO(day), -1)))} aria-label="Previous day">
              <ChevronLeft />
            </Button>
            <Button variant={today ? 'secondary' : 'outline'} size="sm" onClick={() => setDay(todayISO())}>
              Today
            </Button>
            <Button variant="outline" size="icon-sm" onClick={() => setDay(toISODate(addDays(parseISO(day), 1)))} aria-label="Next day" disabled={today}>
              <ChevronRight />
            </Button>
          </div>
        }
      />
      {tab === 'today' && <DayView day={day} />}
      {tab === 'week' && <WeekView day={day} />}
      {tab === 'foods' && <FoodsView />}
    </div>
  );
}

/* ------------------------------------------------------------------ day */
function DayView({ day }: { day: string }) {
  const s = useSettings((x) => x);
  const { meals, activities, totals } = useWellnessDay(day);
  const week = useWeekActivity(day);
  const allItems = meals.flatMap((m) => m.items);
  const [lo, hi] = range(totals.kcal, allItems);
  const burned = activities.reduce((n, a) => n + (caloriesBurned(a, s.weightKg) ?? 0), 0);

  return (
    <div className="grid gap-3 lg:grid-cols-[1fr_340px]">
      <div className="space-y-3">
        <MealLogger day={day} />
        {MEAL_SLOTS.map((slot) => {
          const list = meals.filter((m) => m.slot === slot);
          if (!list.length) return null;
          const t = sumMacros(list.flatMap((m) => m.items));
          return (
            <Card key={slot} className="p-3">
              <div className="mb-1.5 flex items-baseline justify-between">
                <h2 className="text-sm font-semibold">{SLOT_LABEL[slot]}</h2>
                <span className="text-[0.75rem] text-muted-foreground">
                  ~{k(t.kcal)} kcal · {round1(t.protein)} g protein
                </span>
              </div>
              <ul className="divide-y">
                {list.map((m) => (
                  <li key={m.id} className="flex items-start gap-2 py-1.5 text-[0.8rem]">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">{m.text}</div>
                      <div className="text-[0.72rem] text-muted-foreground">{m.items.map((i) => (i.foodId ? `${i.foodName} ${i.grams} g` : `${i.foodName} (not counted)`)).join(' · ')}</div>
                    </div>
                    <span className="whitespace-nowrap tabular-nums text-muted-foreground">~{k(sumMacros(m.items).kcal)} kcal</span>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Delete ${m.text}`}
                      onClick={() => void askDelete({ title: `Delete “${m.text}”?`, detail: 'It comes off the day’s totals.', run: () => deleteRow(db.meals, m.id, 'delete meal'), done: 'Meal deleted' })}
                    >
                      <Trash2 />
                    </Button>
                  </li>
                ))}
              </ul>
            </Card>
          );
        })}
        <ActivityLogger day={day} activities={activities} />
      </div>

      <div className="space-y-3">
        <Card className="space-y-3 p-4">
          <div className="flex items-center gap-3">
            <Ring value={s.kcalTarget ? Math.min(100, (100 * totals.kcal) / s.kcalTarget) : 0} size={72} stroke={7}>
              <span className="text-[0.7rem] font-semibold tabular-nums">{k(totals.kcal)}</span>
            </Ring>
            <div>
              <div className="text-lg font-semibold">~{k(totals.kcal)} kcal</div>
              <div className="text-[0.72rem] text-muted-foreground">
                {totals.kcal ? `likely ${k(lo)} to ${k(hi)}` : 'Nothing logged yet'}
                {s.kcalTarget ? ` · target ${k(s.kcalTarget)}` : ''}
              </div>
              {burned > 0 && <div className="text-[0.72rem] text-muted-foreground">About {k(burned)} kcal burned in activity</div>}
            </div>
          </div>
          <MacroRow label="Protein" value={totals.protein} target={s.proteinTarget} color="#3b82f6" />
          <MacroRow label="Carbs" value={totals.carbs} color="#f59e0b" />
          <MacroRow label="Fat" value={totals.fat} color="#ef4444" />
          <MacroRow label="Fibre" value={totals.fibre} target={30} color="#10b981" />
        </Card>
        <Card className="space-y-2 p-4">
          <div className="flex items-baseline justify-between">
            <h2 className="text-sm font-semibold">Active this week</h2>
            <span className="text-[0.75rem] tabular-nums text-muted-foreground">
              {k(week.minutes)} / {s.activeMinutesTarget} min
            </span>
          </div>
          <Progress value={Math.min(100, (100 * week.minutes) / Math.max(1, s.activeMinutesTarget))} label="Active minutes this week" />
          <p className="text-[0.72rem] text-muted-foreground">
            {week.strengthDays} strength {week.strengthDays === 1 ? 'day' : 'days'} this week. Vigorous minutes count double. WHO suggests at least 150 minutes of moderate activity a week and strength work on 2 or more days.
          </p>
        </Card>
        <Targets />
      </div>
    </div>
  );
}

function MacroRow({ label, value, target, color }: { label: string; value: number; target?: number; color: string }) {
  return (
    <div>
      <div className="mb-0.5 flex justify-between text-[0.75rem]">
        <span>{label}</span>
        <span className="tabular-nums text-muted-foreground">
          {round1(value)} g{target ? ` / ${target} g` : ''}
        </span>
      </div>
      <Progress value={target ? Math.min(100, (100 * value) / target) : Math.min(100, value)} color={color} size="sm" label={label} />
    </div>
  );
}

function Targets() {
  const s = useSettings((x) => x);
  const num = (v: string) => Math.max(0, Math.min(10000, Number(v) || 0));
  return (
    <Card className="p-4">
      <details>
        <summary className="cursor-pointer text-sm font-semibold">Targets (optional)</summary>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Field label="Calories a day">
            <Input type="number" min={0} value={s.kcalTarget || ''} placeholder="None" onChange={(e) => updateSettings({ kcalTarget: num(e.target.value) })} />
          </Field>
          <Field label="Protein g a day">
            <Input type="number" min={0} value={s.proteinTarget || ''} placeholder="None" onChange={(e) => updateSettings({ proteinTarget: num(e.target.value) })} />
          </Field>
          <Field label="Active time a week">
            <DurationPicker label="Active time a week" minuteStep={10} min={30} max={20 * 60} presets={[90, 150, 210, 300]} minutes={s.activeMinutesTarget || 150} onChange={(m) => updateSettings({ activeMinutesTarget: m || 150 })} />
          </Field>
          <Field label="Weight kg" hint="Only for calories burned.">
            <Input type="number" min={0} value={s.weightKg || ''} placeholder="Not set" onChange={(e) => updateSettings({ weightKg: num(e.target.value) })} />
          </Field>
        </div>
      </details>
    </Card>
  );
}

/* ------------------------------------------------------------------ logging */
function MealLogger({ day }: { day: string }) {
  const mine = useLiveQuery(() => db.foods.toArray(), []) ?? [];
  const [text, setText] = useState('');
  const [slot, setSlot] = useState<MealSlot>(slotNow());
  const [picks, setPicks] = useState<Record<number, string>>({});
  const items = useMemo(() => {
    const base = text.trim() ? parseMeal(text, mine) : [];
    return base.map((it, i) => {
      const pick = picks[i];
      if (!pick || it.foodId) return it;
      const food = FOODS.find((f) => f.id === pick);
      return food ? parseItem(it.text, mine, food) : it;
    });
  }, [text, mine, picks]);
  const t = sumMacros(items);
  const saved = mine.filter((m) => m.mealText);

  const log = async () => {
    if (!items.length) return;
    const meal: Meal = { id: uid(), date: day, slot, text: text.trim(), items, createdAt: nowISO() };
    const typed = text;
    const chosen = picks;
    setText('');
    setPicks({});
    // Remember picks for words SS did not know, so they match next time.
    const base = parseMeal(typed, mine);
    for (const [i, id] of Object.entries(chosen)) {
      const raw = base[Number(i)];
      const food = FOODS.find((f) => f.id === id);
      if (!raw || raw.foodId || !food) continue;
      await db.foods.put({ id: uid(), name: raw.foodName, aliases: [raw.foodName.toLowerCase()], serving: { unit: food.unit, grams: food.grams }, per100g: food.per100g });
    }
    await db.meals.put(meal);
    toast(`${SLOT_LABEL[slot]} logged · ~${k(t.kcal)} kcal`, { tone: 'success', action: { label: 'Undo', onClick: () => void db.meals.delete(meal.id) } });
  };

  return (
    <Card className="space-y-2 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Utensils className="size-4 text-primary" />
        <NativeSelect aria-label="Meal" className="w-32" value={slot} onChange={setSlot} options={MEAL_SLOTS.map((m) => ({ value: m, label: SLOT_LABEL[m] }))} />
        <Input
          className="min-w-52 flex-1"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setPicks({});
          }}
          onKeyDown={(e) => e.key === 'Enter' && void log()}
          placeholder="What did you eat? e.g. 2 rotis, dal, 1 cup rice, salad"
          aria-label="What did you eat"
        />
        <Button onClick={() => void log()} disabled={!items.length}>
          <Plus /> Log
        </Button>
      </div>
      {saved.length > 0 && !text && (
        <div className="flex flex-wrap items-center gap-1.5 text-[0.72rem]">
          <span className="text-muted-foreground">Saved meals:</span>
          {saved.map((m) => (
            <button key={m.id} onClick={() => setText(m.name)} className="rounded-md bg-muted px-2 py-0.5 hover:bg-accent cursor-pointer">
              {m.name}
            </button>
          ))}
        </div>
      )}
      {items.length > 0 && (
        <div className="rounded-lg bg-muted/40 p-2">
          <ul className="space-y-1">
            {items.map((it, i) => (
              <ItemPreview key={i} item={it} mine={mine} pick={picks[i] ?? ''} onPick={(id) => setPicks((p) => ({ ...p, [i]: id }))} />
            ))}
          </ul>
          <div className="mt-1.5 border-t pt-1.5 text-[0.75rem] font-medium">
            About {k(t.kcal)} kcal · {round1(t.protein)} g protein · {round1(t.carbs)} g carbs · {round1(t.fat)} g fat · {round1(t.fibre)} g fibre
          </div>
        </div>
      )}
    </Card>
  );
}

const CONF: Record<MealItem['confidence'], string> = { high: 'bg-emerald-500', medium: 'bg-amber-500', low: 'bg-red-500' };
const CONF_LABEL: Record<MealItem['confidence'], string> = { high: 'Clear amount', medium: 'Amount guessed: one serving', low: 'Not recognised' };

function ItemPreview({ item, mine, pick, onPick }: { item: MealItem; mine: MyFood[]; pick: string; onPick: (id: string) => void }) {
  const sugg = !item.foodId ? suggestFoods(item.foodName, mine) : [];
  return (
    <li className="flex flex-wrap items-center gap-2 text-[0.78rem]">
      <span className={cn('size-2 rounded-full', CONF[item.confidence])} title={CONF_LABEL[item.confidence]} aria-label={CONF_LABEL[item.confidence]} />
      {item.foodId ? (
        <>
          <span className="font-medium">{item.foodName}</span>
          <span className="text-muted-foreground">
            {item.unit === 'g' ? `${item.grams} g` : `${item.qty} ${item.unit} (${item.grams} g)`}
          </span>
          <span className="ml-auto tabular-nums text-muted-foreground">
            {k(item.kcal)} kcal · {round1(item.protein)} g P
          </span>
        </>
      ) : (
        <>
          <span>
            Don't know "<b>{item.foodName}</b>".
          </span>
          <NativeSelect aria-label={`Closest food to ${item.foodName}`} className="h-7 w-52" value={pick} onChange={onPick} placeholder={sugg.length ? 'Pick the closest' : 'Search in My foods'} options={[...sugg, ...FOODS.filter((f) => !sugg.includes(f))].map((f) => ({ value: f.id, label: f.name }))} />
          <span className="text-[0.7rem] text-muted-foreground">Sundial remembers your pick.</span>
        </>
      )}
    </li>
  );
}

function ActivityLogger({ day, activities }: { day: string; activities: Activity[] }) {
  const weight = useSettings((s) => s.weightKg);
  const [text, setText] = useState('');
  const p = text.trim() ? parseActivity(text) : null;
  const log = async () => {
    if (!p?.kind || !p.minutes) return toast('Try "walk 30", "gym 45" or "8000 steps"', { tone: 'error' });
    const a: Activity = { id: uid(), date: day, kind: p.kind.id, minutes: p.minutes, intensity: intensityOf(p.kind.met), strength: p.strength, steps: p.steps, note: text.trim(), createdAt: nowISO() };
    setText('');
    await db.activities.put(a);
    toast(`${p.kind.label} · ${p.minutes} min logged`, { tone: 'success', action: { label: 'Undo', onClick: () => void db.activities.delete(a.id) } });
  };
  return (
    <Card className="space-y-2 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Dumbbell className="size-4 text-primary" />
        <Input className="min-w-52 flex-1" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void log()} placeholder="Activity: walk 30, gym 45 strength, yoga 20, 8000 steps" aria-label="Activity" />
        <Button variant="outline" onClick={() => void log()} disabled={!p?.kind || !p.minutes}>
          <Plus /> Log
        </Button>
      </div>
      {p && (
        <p className="text-[0.75rem] text-muted-foreground">
          {p.kind ? `${p.kind.label} · ${p.minutes || '?'} min · ${intensityOf(p.kind.met)}${p.strength ? ' · strength' : ''}${p.steps ? ` · ${p.steps.toLocaleString()} steps` : ''}` : `Pick one of: ${ACTIVITY_KINDS.slice(0, 8).map((x) => x.label.toLowerCase()).join(', ')}…`}
        </p>
      )}
      {activities.length > 0 && (
        <ul className="divide-y">
          {activities.map((a) => {
            const cal = caloriesBurned(a, weight);
            return (
              <li key={a.id} className="flex items-center gap-2 py-1.5 text-[0.8rem]">
                <span className="flex-1">
                  <b>{kindById(a.kind).label}</b> · {a.minutes} min · {a.intensity}
                  {a.strength && ' · strength'}
                  {a.steps ? ` · ${a.steps.toLocaleString()} steps` : ''}
                </span>
                {cal !== null && <span className="text-muted-foreground">~{cal} kcal</span>}
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Delete activity"
                  onClick={() => void askDelete({ title: 'Delete this activity?', detail: 'It comes off the day’s totals.', run: () => deleteRow(db.activities, a.id, 'delete activity'), done: 'Activity deleted' })}
                >
                  <Trash2 />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ week */
function WeekView({ day }: { day: string }) {
  const s = useSettings((x) => x);
  const weekStartsOn = useSettings((x) => x.weekStartsOn);
  const from = toISODate(startOfWeek(parseISO(day), { weekStartsOn }));
  const to = toISODate(addDays(parseISO(from), 6));
  const meals = useLiveQuery(() => db.meals.where('date').between(from, to, true, true).toArray(), [from, to]) ?? [];
  const week = useWeekActivity(day);
  const days = Array.from({ length: 7 }, (_, i) => toISODate(addDays(parseISO(from), i)));
  const per = days.map((d) => sumMacros(meals.filter((m) => m.date === d).flatMap((m) => m.items)));
  const logged = per.filter((m) => m.kcal > 0);
  const avg = (f: (m: Macros) => number) => (logged.length ? logged.reduce((n, m) => n + f(m), 0) / logged.length : 0);
  const labels = days.map((d) => format(parseISO(d), 'EEE'));
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Card className="p-4">
        <h2 className="mb-1 text-sm font-semibold">Calories by day</h2>
        <p className="mb-2 text-[0.75rem] text-muted-foreground">
          Average ~{k(avg((m) => m.kcal))} kcal on {logged.length} logged {logged.length === 1 ? 'day' : 'days'}
          {s.kcalTarget ? ` · target ${k(s.kcalTarget)}` : ''}
        </p>
        <MiniBars values={per.map((m) => Math.round(m.kcal))} labels={labels} />
      </Card>
      <Card className="p-4">
        <h2 className="mb-1 text-sm font-semibold">Protein by day (g)</h2>
        <p className="mb-2 text-[0.75rem] text-muted-foreground">
          Average {round1(avg((m) => m.protein))} g{s.proteinTarget ? ` · target ${s.proteinTarget} g` : ''}
        </p>
        <MiniBars values={per.map((m) => Math.round(m.protein))} labels={labels} />
      </Card>
      <Card className="p-4">
        <h2 className="mb-1 text-sm font-semibold">Active minutes by day</h2>
        <p className="mb-2 text-[0.75rem] text-muted-foreground">
          {k(week.minutes)} of {s.activeMinutesTarget} this week · {week.strengthDays} strength days
        </p>
        <MiniBars values={days.map((d) => week.list.filter((a) => a.date === d).reduce((n, a) => n + activeMinutes(a), 0))} labels={labels} />
      </Card>
      <Card className="p-4">
        <h2 className="mb-2 text-sm font-semibold">Average day</h2>
        <dl className="grid grid-cols-2 gap-2 text-[0.8rem]">
          {(
            [
              ['Protein', avg((m) => m.protein)],
              ['Carbs', avg((m) => m.carbs)],
              ['Fat', avg((m) => m.fat)],
              ['Fibre', avg((m) => m.fibre)],
            ] as const
          ).map(([l, v]) => (
            <div key={l} className="rounded-lg border px-3 py-2">
              <dt className="text-[0.7rem] text-muted-foreground">{l}</dt>
              <dd className="font-semibold">{round1(v)} g</dd>
            </div>
          ))}
        </dl>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ my foods */
function FoodsView() {
  const mine = useLiveQuery(() => db.foods.toArray(), []) ?? [];
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('');
  const [f, setF] = useState({ name: '', unit: 'serving', grams: '100', kcal: '', protein: '', carbs: '', fat: '', fibre: '' });
  const [meal, setMeal] = useState({ name: '', text: '' });
  const n = q.trim().toLowerCase();
  const list = FOODS.filter((x) => (!group || x.group === group) && (!n || [x.name, ...x.aliases].some((a) => a.toLowerCase().includes(n))));

  const addFood = async () => {
    const g = Number(f.grams) || 100;
    if (!f.name.trim() || !f.kcal) return toast('Add a name and calories per serving', { tone: 'error' });
    const per = (v: string) => ((Number(v) || 0) * 100) / g;
    await db.foods.put({ id: uid(), name: f.name.trim(), aliases: [f.name.trim().toLowerCase()], serving: { unit: f.unit || 'serving', grams: g }, per100g: { kcal: per(f.kcal), protein: per(f.protein), carbs: per(f.carbs), fat: per(f.fat), fibre: per(f.fibre) } });
    setF({ name: '', unit: 'serving', grams: '100', kcal: '', protein: '', carbs: '', fat: '', fibre: '' });
    toast('Food saved', { tone: 'success' });
  };

  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <div className="space-y-3">
        <Card className="space-y-2 p-4">
          <h2 className="text-sm font-semibold">Save a usual meal</h2>
          <p data-guide className="text-[0.72rem] text-muted-foreground">Type its name when logging (or tap it) to log the whole meal.</p>
          <Input value={meal.name} onChange={(e) => setMeal({ ...meal, name: e.target.value })} placeholder="Name, e.g. Usual breakfast" aria-label="Meal name" />
          <Input value={meal.text} onChange={(e) => setMeal({ ...meal, text: e.target.value })} placeholder="e.g. 2 eggs, 1 brown bread slice, chai no sugar" aria-label="Meal foods" />
          <Button
            variant="outline"
            disabled={!meal.name.trim() || !meal.text.trim()}
            onClick={async () => {
              await db.foods.put({ id: uid(), name: meal.name.trim(), aliases: [], serving: { unit: 'meal', grams: 0 }, per100g: { kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0 }, mealText: meal.text.trim() });
              setMeal({ name: '', text: '' });
              toast('Meal saved', { tone: 'success' });
            }}
          >
            Save meal
          </Button>
        </Card>
        <Card className="space-y-2 p-4">
          <h2 className="text-sm font-semibold">Add your own food</h2>
          <p data-guide className="text-[0.72rem] text-muted-foreground">From a label or a recipe. Values are for one serving.</p>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Name" className="col-span-3">
              <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Mom's besan ladoo" />
            </Field>
            <Field label="Serving">
              <Input value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} />
            </Field>
            <Field label="Grams">
              <Input type="number" value={f.grams} onChange={(e) => setF({ ...f, grams: e.target.value })} />
            </Field>
            <Field label="kcal">
              <Input type="number" value={f.kcal} onChange={(e) => setF({ ...f, kcal: e.target.value })} />
            </Field>
            <Field label="Protein g">
              <Input type="number" value={f.protein} onChange={(e) => setF({ ...f, protein: e.target.value })} />
            </Field>
            <Field label="Carbs g">
              <Input type="number" value={f.carbs} onChange={(e) => setF({ ...f, carbs: e.target.value })} />
            </Field>
            <Field label="Fat g">
              <Input type="number" value={f.fat} onChange={(e) => setF({ ...f, fat: e.target.value })} />
            </Field>
          </div>
          <Button variant="outline" onClick={() => void addFood()}>
            Save food
          </Button>
        </Card>
        {mine.length > 0 && (
          <Card className="divide-y">
            {mine.map((m) => (
              <div key={m.id} className="flex items-center gap-2 p-2.5 text-[0.8rem]">
                <span className="flex-1">
                  <b>{m.name}</b>{' '}
                  <span className="text-muted-foreground">{m.mealText ? `meal: ${m.mealText}` : `${Math.round((m.per100g.kcal * m.serving.grams) / 100)} kcal per ${m.serving.unit}`}</span>
                </span>
                <Button variant="ghost" size="icon-sm" aria-label={`Delete ${m.name}`} onClick={() => void askDelete({ title: `Delete your food “${m.name}”?`, detail: 'Meals already logged with it keep their numbers.', run: () => deleteRow(db.foods, m.id, 'delete your food'), done: `Deleted “${m.name}”` })}>
                  <Trash2 />
                </Button>
              </div>
            ))}
          </Card>
        )}
      </div>
      <Card className="p-4">
        <h2 className="mb-2 text-sm font-semibold">Built-in food table ({FOODS.length} foods)</h2>
        <div className="mb-2 flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2 size-4 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search foods" className="pl-8" aria-label="Search foods" />
          </div>
          <NativeSelect aria-label="Group" className="w-44" value={group} onChange={setGroup} options={[{ value: '', label: 'All groups' }, ...FOOD_GROUPS.map((g) => ({ value: g, label: g }))]} />
        </div>
        <div className="max-h-[60vh] overflow-y-auto" tabIndex={0} role="region" aria-label="Food table">
          <table className="w-full text-[0.75rem]">
            <thead className="sticky top-0 bg-card text-left text-[0.68rem] text-muted-foreground">
              <tr>
                <th className="py-1 font-medium">Food (one serving)</th>
                <th className="py-1 text-right font-medium">kcal</th>
                <th className="py-1 text-right font-medium">P</th>
                <th className="py-1 text-right font-medium">C</th>
                <th className="py-1 text-right font-medium">F</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {list.map((x: Food) => {
                const m = (v: number) => Math.round((v * x.grams) / 10) / 10;
                return (
                  <tr key={x.id}>
                    <td className="py-1">
                      {x.name} <span className="text-muted-foreground">· 1 {x.unit} ({x.grams} g)</span>
                    </td>
                    <td className="py-1 text-right tabular-nums">{Math.round((x.per100g.kcal * x.grams) / 100)}</td>
                    <td className="py-1 text-right tabular-nums">{m(x.per100g.protein)}</td>
                    <td className="py-1 text-right tabular-nums">{m(x.per100g.carbs)}</td>
                    <td className="py-1 text-right tabular-nums">{m(x.per100g.fat)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[0.7rem] text-muted-foreground">Approximate values for home-style cooking, from USDA FoodData Central (public domain) and typical Indian recipes.</p>
      </Card>
    </div>
  );
}

