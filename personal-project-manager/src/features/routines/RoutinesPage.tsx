import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CalendarClock,
  Check,
  Clock,
  Copy,
  Flame,
  Footprints,
  Info,
  Moon,
  PenLine,
  Pencil,
  Plus,
  Sparkles,
  Sun,
  Trash2,
  Users,
  Utensils,
  X,
  type LucideIcon,
} from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/checkbox';
import { NativeSelect } from '@/components/ui/input';
import { Segmented } from '@/components/ui/tabs';
import { navigate } from '@/hooks/useRoute';
import { getSettings, updateSettings, useSettings } from '@/store/settings';
import { openQuickAdd } from '@/store/ui';
import { toast } from '@/store/toast';
import { atOf } from '@/lib/dayPlan';
import { fillHeight } from '@/lib/fillHeight';
import { cn, nowISO, putBack, toISODate, uid } from '@/lib/utils';
import { askDelete } from '@/lib/deleteActions';
import { recordHistory } from '@/store/history';
import { blankRoutine, duplicateRoutine, MAX_CUSTOM_ROUTINES } from '@/lib/customRoutines';
import {
  BASIS_META,
  fmtMin,
  getRoutineById,
  isCustomRoutine,
  resolveRoutineDay,
  ROUTINE_CATEGORIES,
  ROUTINES,
  routineWeekInfo,
  type ActiveRoutineConfig,
  type CustomRoutine,
  type RoutineBasis,
  type RoutineCategory,
  type RoutineGenre,
  type RoutineTemplate,
  toggleRoutineBlock,
  type ResolvedRoutineBlock,
} from '@/lib/routines';
import { RoutineEditor } from './RoutineEditor';

export const ROUTINE_CATEGORY_ICONS: Record<RoutineCategory, LucideIcon> = {
  sleep: Moon,
  work: PenLine,
  study: BookOpen,
  move: Footprints,
  meals: Utensils,
  reflect: Flame,
  chores: Sparkles,
  social: Users,
};

const WEEKDAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const GENRES: ('All' | RoutineGenre)[] = ['All', 'Custom', 'Creative', 'Scholarly', 'Monastic', 'Expedition', 'Athletic'];

/** Build wake-time options from 04:00 to 10:00 in 15-minute steps. */
const WAKE_OPTIONS = Array.from({ length: 25 }, (_, i) => 4 * 60 + i * 15);

export function RoutineCategoryPill({ category, compact = false }: { category: RoutineCategory; compact?: boolean }) {
  const meta = ROUTINE_CATEGORIES[category];
  const Icon = ROUTINE_CATEGORY_ICONS[category];
  const isChores = category === 'chores';
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-md font-medium leading-none',
        compact ? 'px-1.5 py-0.5 text-[0.65rem]' : 'px-2 py-1 text-[0.7rem]',
        meta.paleOnLight && 'ring-1 ring-inset ring-black/45 dark:ring-white/20',
        isChores && 'bg-black text-white dark:bg-[#E0E0E0] dark:text-black',
      )}
      style={isChores ? undefined : { backgroundColor: meta.fill, color: meta.text }}
    >
      <Icon className={compact ? 'size-2.5' : 'size-3'} />
      <span>{meta.label}</span>
    </span>
  );
}

function BasisPill({ basis }: { basis: RoutineBasis }) {
  const m = BASIS_META[basis];
  return (
    <span
      title={`${m.label}: ${m.help}`}
      className={cn(
        'inline-flex shrink-0 items-center rounded px-1.5 py-0.5 text-[0.64rem] font-semibold uppercase tracking-wide',
        basis === 'documented' && 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
        basis === 'adapted' && 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
        basis === 'custom' && 'bg-primary/10 text-primary',
        basis === 'reconstructed' && 'bg-zinc-500/15 text-zinc-700 dark:text-zinc-300',
      )}
    >
      {m.label}
    </span>
  );
}

export default function RoutinesPage() {
  const activeRoutine = useSettings((s) => s.activeRoutine);
  const customRoutines = useSettings((s) => s.customRoutines);
  const [editing, setEditing] = useState<{ routine: CustomRoutine; isNew: boolean } | null>(null);
  const [genre, setGenre] = useState<'All' | RoutineGenre>('All');
  const [selectedId, setSelectedId] = useState<string>(() => activeRoutine?.routineId ?? ROUTINES[3].id);
  const [tab, setTab] = useState<'day' | 'week' | 'month'>('day');

  const filtered = useMemo(() => {
    const all: RoutineTemplate[] = [...customRoutines, ...ROUTINES];
    return genre === 'All' ? all : all.filter((r) => r.genre === genre);
  }, [genre, customRoutines]);
  const selected: RoutineTemplate = useMemo(() => getRoutineById(selectedId, customRoutines) ?? ROUTINES[0], [selectedId, customRoutines]);
  const custom = isCustomRoutine(selected) ? selected : null;

  const isSelectedActive = activeRoutine?.routineId === selected.id;
  const [draftWake, setDraftWake] = useState<number>(selected.defaultWakeMinutes);
  const [draftMode, setDraftMode] = useState<'anchors' | 'full'>(custom ? 'full' : 'anchors');
  const [draftWeek, setDraftWeek] = useState<1 | 2 | 3 | 4>(1);

  const selectRoutine = (r: RoutineTemplate) => {
    setSelectedId(r.id);
    if (activeRoutine?.routineId === r.id) {
      setDraftWake(activeRoutine.wakeMinutes);
      setDraftMode(activeRoutine.mode);
      setDraftWeek(activeRoutine.weekNumber);
    } else {
      setDraftWake(r.defaultWakeMinutes);
      // Your own routine starts with the whole day you wrote; a historical one is phased in.
      setDraftMode(isCustomRoutine(r) ? 'full' : 'anchors');
      setDraftWeek(1);
    }
  };

  const effectiveConfig: ActiveRoutineConfig = isSelectedActive
    ? activeRoutine
    : {
        routineId: selected.id,
        wakeMinutes: draftWake,
        mode: draftMode,
        weekNumber: draftWeek,
        startDate: toISODate(new Date()),
        disabledBlockIds: [],
        showOnToday: true,
        showOnCalendar: false,
      };

  const today = useMemo(() => new Date(), []);
  const resolved = useMemo(() => resolveRoutineDay(selected, today, effectiveConfig), [selected, today, effectiveConfig]);
  const weekInfo = isSelectedActive ? routineWeekInfo(activeRoutine.startDate, today) : null;

  const activate = () => {
    const cfg: ActiveRoutineConfig = {
      routineId: selected.id,
      wakeMinutes: draftWake,
      mode: draftMode,
      weekNumber: draftWeek,
      startDate: toISODate(new Date()),
      disabledBlockIds: [],
      showOnToday: true,
      showOnCalendar: false,
    };
    updateSettings({ activeRoutine: cfg });
    toast(`Active routine: ${selected.name}`, {
      description: 'Now overlaid on Today. Drag tasks onto blocks or adjust anytime.',
      tone: 'success',
      action: { label: 'Open Today', onClick: () => navigate('today') },
    });
  };

  const deactivate = () => {
    updateSettings({ activeRoutine: null });
    toast('Routine turned off', { description: 'Your tasks and schedule are untouched.' });
  };

  const startNew = (from?: RoutineTemplate) => {
    if (customRoutines.length >= MAX_CUSTOM_ROUTINES) {
      toast(`You have ${MAX_CUSTOM_ROUTINES} routines of your own`, { description: 'Delete one you no longer use first.', tone: 'error' });
      return;
    }
    const id = `custom-${uid()}`;
    const taken = [...ROUTINES, ...customRoutines].map((r) => r.name);
    setEditing({ routine: from ? duplicateRoutine(from, id, nowISO(), taken) : blankRoutine(id, nowISO()), isNew: true });
  };

  const saveRoutine = (r: CustomRoutine) => {
    const before = customRoutines.find((x) => x.id === r.id);
    const active = getSettings().activeRoutine;
    updateSettings({
      customRoutines: before ? customRoutines.map((x) => (x.id === r.id ? r : x)) : [r, ...customRoutines],
      // The chosen wake shift is kept relative to the edited times; switched-off blocks may no longer exist.
      ...(before && active?.routineId === r.id
        ? { activeRoutine: { ...active, wakeMinutes: (((active.wakeMinutes + r.defaultWakeMinutes - before.defaultWakeMinutes) % 1440) + 1440) % 1440, disabledBlockIds: [] } }
        : {}),
    });
    setEditing(null);
    if (genre !== 'All' && genre !== 'Custom') setGenre('All');
    if (active?.routineId !== r.id) selectRoutine(r);
    toast(`Saved ${r.name}`, { description: before ? undefined : 'Choose Use this routine to see it on Today.', tone: 'success' });
  };

  const deleteRoutine = (r: CustomRoutine) => {
    const inUse = getSettings().activeRoutine?.routineId === r.id;
    void askDelete({
      title: `Delete the routine “${r.name}”?`,
      detail: inUse ? 'You are using it now, so Today will show no routine.' : undefined,
      run: () => {
        const { activeRoutine: active, customRoutines: list } = getSettings();
        const at = list.findIndex((x) => x.id === r.id);
        if (at < 0) return null;
        const wasActive = active?.routineId === r.id;
        const remove = () => updateSettings({ customRoutines: getSettings().customRoutines.filter((x) => x.id !== r.id), ...(wasActive ? { activeRoutine: null } : {}) });
        remove();
        return recordHistory({
          label: `delete routine “${r.name}”`,
          undo: async () => {
            const now = getSettings();
            if (now.customRoutines.some((x) => x.id === r.id)) return;
            updateSettings({ customRoutines: putBack(now.customRoutines, r, at), ...(wasActive && !now.activeRoutine ? { activeRoutine: active } : {}) });
          },
          redo: async () => remove(),
        });
      },
      done: `Deleted the routine “${r.name}”`,
      after: () => selectRoutine(ROUTINES[0]),
      onUndo: () => setSelectedId(r.id),
    });
  };

  const patchActive = (patch: Partial<ActiveRoutineConfig>) => {
    if (isSelectedActive) {
      updateSettings({ activeRoutine: { ...activeRoutine, ...patch } });
    } else {
      if (patch.wakeMinutes !== undefined) setDraftWake(patch.wakeMinutes);
      if (patch.mode !== undefined) setDraftMode(patch.mode);
      if (patch.weekNumber !== undefined) setDraftWeek(patch.weekNumber);
    }
  };

  const toggleBlock = (block: ResolvedRoutineBlock) => {
    if (!isSelectedActive) return;
    updateSettings({ activeRoutine: { ...activeRoutine, disabledBlockIds: toggleRoutineBlock(activeRoutine.disabledBlockIds, block) } });
  };

  const todayISO = toISODate(today);
  const yoursHours = custom ? Math.round(custom.baseDay.reduce((n, x) => (x.basis === 'custom' ? n + x.endMin - x.startMin : n), 0) / 6) / 10 : 0;
  // The routine's own wake time (04:55, or anything in a custom routine) is always in the list.
  const wakeOptions = [...new Set([...WAKE_OPTIONS, selected.defaultWakeMinutes, effectiveConfig.wakeMinutes])].sort((a, b) => a - b);

  return (
    <div className="space-y-3">
      <PageHeader
        icon={<CalendarClock />}
        title="Routines"
        guide="Ten ready-made 24-hour routines, plus your own. Copy one and change it, or start from scratch."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {activeRoutine && (
              <Button variant="outline" size="sm" onClick={() => navigate('today')}>
                <Sun className="size-3.5" /> Open in Today
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => startNew()}>
              <Plus className="size-3.5" /> New routine
            </Button>
          </div>
        }
      />

      <div className="grid gap-3 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
        {/* Left: Gallery: your own first, then the ten built-in ones */}
        <Card className="flex flex-col overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b p-3">
            <span className="text-xs font-semibold">{customRoutines.length ? `${customRoutines.length} of yours, 10 built in` : '10 built-in routines'}</span>
            <NativeSelect
              value={genre}
              onChange={(v) => setGenre(v as 'All' | RoutineGenre)}
              aria-label="Filter routines by category"
              className="h-7 w-32 text-xs"
              options={GENRES.map((g) => ({ value: g, label: g === 'All' ? 'All types' : g === 'Custom' ? 'Yours' : g }))}
            />
          </div>
          <div ref={fillHeight} className="max-h-[70vh] space-y-1.5 overflow-y-auto p-2 lg:max-h-[max(320px,calc(var(--fill)-2px))]">
            {filtered.length === 0 && (
              <div className="space-y-2 px-2 py-6 text-center text-xs text-muted-foreground">
                <p>You have no routines of your own yet.</p>
                <Button variant="outline" size="sm" onClick={() => startNew()}>
                  <Plus className="size-3.5" /> New routine
                </Button>
              </div>
            )}
            {filtered.map((r) => {
              const isSel = r.id === selected.id;
              const isAct = activeRoutine?.routineId === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => selectRoutine(r)}
                  className={cn(
                    'w-full rounded-lg border p-2.5 text-left transition-colors cursor-pointer',
                    isSel ? 'border-primary bg-primary/5 ring-1 ring-inset ring-primary/30' : 'bg-card hover:bg-accent/50',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[0.82rem] font-semibold">{r.name}</span>
                    {isAct && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[0.62rem] font-semibold text-primary-foreground">
                        <Check className="size-2.5" /> Active
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[0.7rem] text-muted-foreground">{r.tagline}</p>
                  <div className="mt-2 flex items-center justify-between gap-2 text-[0.66rem] tabular-nums text-muted-foreground">
                    <span>
                      {r.categoryLabel} · Wake {fmtMin(r.defaultWakeMinutes)} · {r.sleepHours}h sleep
                    </span>
                  </div>
                  {/* 24h mini Okabe-Ito ribbon */}
                  <div className="mt-1.5 flex h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    {r.baseDay.map((seg, idx) => {
                      const cat = ROUTINE_CATEGORIES[seg.category];
                      return (
                        <span
                          key={idx}
                          style={{
                            width: `${((seg.endMin - seg.startMin) / 1440) * 100}%`,
                            backgroundColor: cat.fill,
                          }}
                          title={`${cat.label}: ${seg.activity}`}
                        />
                      );
                    })}
                  </div>
                </button>
              );
            })}
          </div>
        </Card>

        {/* Right: Routine Workbench */}
        <div className="min-w-0 space-y-3">
          <Card className="p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-semibold tracking-tight">{selected.name}</h2>
                  <span className="rounded-full bg-muted px-2 py-0.5 text-[0.68rem] font-medium text-muted-foreground">
                    {selected.categoryLabel}
                  </span>
                  <span className="rounded-full bg-muted px-2 py-0.5 text-[0.68rem] tabular-nums text-muted-foreground">
                    {selected.sleepHours}h sleep
                  </span>
                </div>
                <p className="text-xs italic text-muted-foreground">{selected.tagline}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isSelectedActive ? (
                  <>
                    <Button size="sm" onClick={() => navigate('today')}>
                      <Sun className="size-3.5" /> Open in Today
                    </Button>
                    <Button variant="outline" size="sm" onClick={deactivate}>
                      <X className="size-3.5" /> Stop routine
                    </Button>
                  </>
                ) : (
                  <Button size="sm" onClick={activate}>
                    <Check className="size-3.5" /> Use this routine
                  </Button>
                )}
                {custom && (
                  <Button variant="outline" size="sm" onClick={() => setEditing({ routine: custom, isNew: false })}>
                    <Pencil className="size-3.5" /> Edit
                  </Button>
                )}
                <Button variant="outline" size="sm" onClick={() => startNew(selected)}>
                  <Copy className="size-3.5" /> {custom ? 'Duplicate' : 'Duplicate & edit'}
                </Button>
                {custom && (
                  <Button variant="ghost" size="icon-sm" onClick={() => deleteRoutine(custom)} aria-label={`Delete ${custom.name}`} title="Delete this routine">
                    <Trash2 />
                  </Button>
                )}
              </div>
            </div>

            {/* Customization controls */}
            <div className="grid gap-3 rounded-lg border bg-muted/20 p-3 sm:grid-cols-2 xl:grid-cols-3">
              <label className="min-w-0 space-y-1 text-xs">
                <span className="flex items-center gap-1 font-medium">
                  <Clock className="size-3 text-muted-foreground" /> Shift wake time
                </span>
                <NativeSelect
                  value={String(effectiveConfig.wakeMinutes)}
                  onChange={(v) => patchActive({ wakeMinutes: Number(v) })}
                  className="h-8 w-full text-xs"
                  options={wakeOptions.map((m) => ({
                    value: String(m),
                    label: `${fmtMin(m)}${m === selected.defaultWakeMinutes ? ' (template default)' : ''}`,
                  }))}
                />
                <p data-guide className="text-[0.66rem] text-muted-foreground">
                  Shifts the whole 24h clock. Tip: adjust by ~15 min/day.
                </p>
              </label>

              <div className="min-w-0 space-y-1 text-xs">
                <span className="font-medium">Adoption mode</span>
                <div className="flex items-center gap-2">
                  <Segmented<'anchors' | 'full'>
                    size="sm"
                    value={effectiveConfig.mode}
                    onChange={(mode) => patchActive({ mode })}
                    options={[
                      { value: 'anchors', label: 'Anchors' },
                      { value: 'full', label: 'Full day' },
                    ]}
                  />
                  {effectiveConfig.mode === 'anchors' && (
                    <NativeSelect
                      value={String(effectiveConfig.weekNumber)}
                      onChange={(v) => patchActive({ weekNumber: Number(v) as 1 | 2 | 3 | 4 })}
                      aria-label="Phase-in week"
                      className="h-7 w-24 text-xs"
                      options={[
                        { value: '1', label: 'Week 1' },
                        { value: '2', label: 'Week 2' },
                        { value: '3', label: 'Week 3' },
                        { value: '4', label: 'Week 4' },
                      ]}
                    />
                  )}
                </div>
                <p data-guide className="text-[0.66rem] text-muted-foreground">
                  {effectiveConfig.mode === 'anchors'
                    ? 'Starts with 2–4 anchor blocks; the rest of the day stays yours.'
                    : 'Shows the complete 24-hour waking schedule.'}
                </p>
              </div>

              <div className="min-w-0 space-y-2 text-xs">
                <span className="font-medium">Planner overlays</span>
                <div className="flex flex-col gap-1.5">
                  <label className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Show on Today</span>
                    <Switch
                      checked={effectiveConfig.showOnToday}
                      disabled={!isSelectedActive}
                      onCheckedChange={(showOnToday) => patchActive({ showOnToday })}
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Show on Calendar (Week/Day)</span>
                    <Switch
                      checked={effectiveConfig.showOnCalendar}
                      disabled={!isSelectedActive}
                      onCheckedChange={(showOnCalendar) => patchActive({ showOnCalendar })}
                    />
                  </label>
                </div>
              </div>
            </div>

            {/* Post-Week-4 gentle check-in */}
            {weekInfo?.pastWeek4 && (
              <div className="flex items-start gap-2 rounded-lg border border-primary/25 bg-primary/5 px-3 py-2 text-xs">
                <Info className="mt-0.5 size-3.5 shrink-0 text-primary" />
                <p className="text-muted-foreground">
                  <strong className="text-foreground">Past week 4 ({weekInfo.daysElapsed} days):</strong> Review which blocks genuinely help, shrink or drop the rest, and keep going for 2–5 months at your own pace. Missed days never reset anything.
                </p>
              </div>
            )}

            {/* Clinician prompt for athletic templates */}
            {selected.clinicianPrompt && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <div className="space-y-1">
                  <p className="font-medium text-foreground">Health & training note</p>
                  <p className="text-muted-foreground">
                    Consult a clinician before starting interval or strength training if you are pregnant, recovering from injury, or managing a heart or health condition.
                  </p>
                  {selected.scaledSession && <p className="text-muted-foreground"><strong>Scaled session:</strong> {selected.scaledSession}</p>}
                </div>
              </div>
            )}

            {/* Honest Evidence summary */}
            <div className="rounded-lg border bg-card p-3 text-xs space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">Evidence & adaptation</span>
                <span className="tabular-nums text-[0.7rem] text-muted-foreground">
                  Documented {selected.darHours.d}h · Adapted {selected.darHours.a}h · Reconstructed {selected.darHours.r}h{yoursHours > 0 && ` · Yours ${yoursHours}h`}
                </span>
              </div>
              <p className="text-muted-foreground">{selected.evidenceSummary}</p>
              {selected.adaptedNote && <p className="text-muted-foreground">{selected.adaptedNote}</p>}
            </div>
          </Card>

          {/* Day / Week / Month views */}
          <Card className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Segmented<'day' | 'week' | 'month'>
                value={tab}
                onChange={setTab}
                options={[
                  { value: 'day', label: 'Day (24h)' },
                  { value: 'week', label: 'Week (7 days)' },
                  { value: 'month', label: 'Month (4 weeks)' },
                ]}
              />
              <span className="text-xs text-muted-foreground">
                Today: <strong className="text-foreground">{resolved.dayType}</strong>
              </span>
            </div>

            {tab === 'day' && (
              <div className="space-y-3">
                {/* 24h Okabe-Ito bar */}
                <div className="space-y-1">
                  <div className="flex h-4 w-full overflow-hidden rounded-md border">
                    {resolved.blocks.map((seg) => {
                      const cat = ROUTINE_CATEGORIES[seg.category];
                      return (
                        <div
                          key={seg.id}
                          style={{
                            width: `${((seg.endMin - seg.startMin) / 1440) * 100}%`,
                            backgroundColor: cat.fill,
                            opacity: seg.enabled ? 1 : 0.22,
                          }}
                          title={`${fmtMin(seg.startMin)}–${fmtMin(seg.endMin)} · ${cat.label}: ${seg.activity}`}
                        />
                      );
                    })}
                  </div>
                  <div className="flex justify-between text-[0.65rem] tabular-nums text-muted-foreground">
                    <span>00:00</span>
                    <span>06:00</span>
                    <span>12:00</span>
                    <span>18:00</span>
                    <span>24:00</span>
                  </div>
                </div>

                {/* Block list */}
                <div className="divide-y rounded-lg border">
                  {resolved.blocks.map((seg) => (
                    <div
                      key={seg.id}
                      className={cn(
                        'flex flex-wrap items-center gap-2.5 px-3 py-2 text-xs',
                        !seg.enabled && 'opacity-45',
                      )}
                    >
                      {isSelectedActive && seg.category !== 'sleep' && (
                        <input
                          type="checkbox"
                          checked={seg.enabled}
                          onChange={() => toggleBlock(seg)}
                          aria-label={`Include ${seg.activity}`}
                          className="size-3.5 cursor-pointer rounded accent-[var(--primary)]"
                        />
                      )}
                      <span className="w-24 shrink-0 font-mono text-[0.72rem] tabular-nums text-muted-foreground">
                        {fmtMin(seg.startMin)}–{fmtMin(seg.endMin)}
                      </span>
                      <RoutineCategoryPill category={seg.category} compact />
                      <span className="min-w-0 flex-1 font-medium text-foreground">{seg.activity}</span>
                      <BasisPill basis={seg.basis} />
                      {seg.category !== 'sleep' && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 px-2 text-[0.68rem]"
                          onClick={() =>
                            openQuickAdd({
                              title: seg.activity,
                              dueDate: todayISO,
                              scheduledAt: atOf(todayISO, seg.startMin),
                              scheduledMinutes: Math.min(180, Math.max(30, seg.endMin - seg.startMin)),
                            })
                          }
                          title="Create a task in this time slot"
                        >
                          <Plus className="size-3" /> Task
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'week' && (
              <div className="space-y-2">
                {selected.dateBasedMonth && (
                  <p className="text-xs text-muted-foreground">
                    Note: <strong>{selected.name}</strong> follows calendar dates (dates ending in 4 &amp; 9 are Care days; 3, 8, 13, 18, 23, 28 are Cleaning days). Below is a sample opening week starting on Monday.
                  </p>
                )}
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b bg-muted/40 text-[0.7rem] text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 font-medium">Day</th>
                        <th className="px-3 py-2 font-medium">Type</th>
                        <th className="px-3 py-2 font-medium">Changes from base day</th>
                        <th className="px-3 py-2 font-medium">Basis</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {selected.week.map((w) => (
                        <tr key={w.weekday}>
                          <td className="px-3 py-2 font-medium">{WEEKDAY_NAMES[w.weekday]}</td>
                          <td className="px-3 py-2">{w.dayType}</td>
                          <td className="px-3 py-2 text-muted-foreground">{w.summary}</td>
                          <td className="px-3 py-2">
                            <BasisPill basis={w.basis} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {tab === 'month' && (
              <div className="space-y-3">
                {/* 4-group summary */}
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {(['Rest', 'Focus', 'Body', 'Life'] as const).map((grp) => (
                    <div key={grp} className="rounded-lg border bg-muted/20 p-3">
                      <p className="text-[0.68rem] font-medium uppercase tracking-wider text-muted-foreground">{grp}</p>
                      <p className="mt-1 text-lg font-semibold tabular-nums">
                        {(resolved.groupMinutes[grp] / 60).toFixed(1)}h
                        <span className="ml-1 text-xs font-normal text-muted-foreground">/ day</span>
                      </p>
                    </div>
                  ))}
                </div>
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b bg-muted/40 text-[0.7rem] text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 font-medium">Week</th>
                        <th className="px-3 py-2 font-medium">Focus</th>
                        <th className="px-3 py-2 font-medium">Switch on (new users)</th>
                        <th className="px-3 py-2 font-medium">Change (returning)</th>
                        <th className="px-3 py-2 font-medium">Basis</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {selected.month.map((m) => (
                        <tr key={m.week} className={effectiveConfig.weekNumber === m.week ? 'bg-primary/5' : undefined}>
                          <td className="px-3 py-2 font-medium tabular-nums">Week {m.week}</td>
                          <td className="px-3 py-2 font-medium">{m.focus}</td>
                          <td className="px-3 py-2 text-muted-foreground">{m.switchOn}</td>
                          <td className="px-3 py-2 text-muted-foreground">{m.change}</td>
                          <td className="px-3 py-2">
                            <BasisPill basis={m.basis} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </Card>
        </div>
      </div>
      {editing && <RoutineEditor key={editing.routine.id} routine={editing.routine} isNew={editing.isNew} onSave={saveRoutine} onClose={() => setEditing(null)} />}
    </div>
  );
}
