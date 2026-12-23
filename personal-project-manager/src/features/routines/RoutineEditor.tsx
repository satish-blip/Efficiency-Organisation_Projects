import { useMemo, useState } from 'react';
import { AlertTriangle, Check, RotateCcw, Scissors, Trash2 } from 'lucide-react';
import { AutoTextarea } from '@/components/ui/auto-textarea';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, NativeSelect } from '@/components/ui/input';
import { Segmented } from '@/components/ui/tabs';
import {
  boundaryOptions,
  dayBlocks,
  editBlock,
  finishRoutine,
  formatSpan,
  MIN_BLOCK_MIN,
  moveBoundary,
  removeBlock,
  SLEEP_FLOOR_MIN,
  sleepMinutesOf,
  splitBlock,
  validateRoutine,
} from '@/lib/customRoutines';
import { fmtMin, ROUTINE_CATEGORIES, type CustomRoutine, type RoutineBlock, type RoutineCategory, type RoutineDayOverride } from '@/lib/routines';
import { cn, nowISO } from '@/lib/utils';
import { useDraftDelete } from '@/lib/deleteActions';
import { ROUTINE_CATEGORY_ICONS } from './RoutinesPage';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
const CATEGORY_OPTIONS = (Object.keys(ROUTINE_CATEGORIES) as RoutineCategory[]).map((value) => ({ value, label: ROUTINE_CATEGORIES[value].label }));

type DayTab = 'base' | `${0 | 1 | 2 | 3 | 4 | 5 | 6}`;

/**
 * Edit one of your own routines. Start and end times are picked from lists limited by the
 * neighbouring blocks, so the 24 hours never get a gap or an overlap while you work.
 */
export function RoutineEditor({ routine, isNew, onSave, onClose }: { routine: CustomRoutine; isNew: boolean; onSave: (r: CustomRoutine) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(routine);
  const [tab, setTab] = useState<DayTab>('base');
  const [tried, setTried] = useState(false);

  const weekday = tab === 'base' ? null : Number(tab);
  const override = weekday === null ? undefined : draft.week.find((w) => w.weekday === weekday);
  const differs = Boolean(override?.overrides.length);
  const blocks = useMemo(() => (weekday === null ? draft.baseDay : dayBlocks(draft, weekday)), [draft, weekday]);
  const issues = useMemo(() => validateRoutine(draft), [draft]);
  const sleep = sleepMinutesOf(blocks);

  const patchDay = (day: number, patch: Partial<RoutineDayOverride>) =>
    setDraft((d) => ({ ...d, week: d.week.map((w) => (w.weekday === day ? { ...w, ...patch } : w)) }));

  const setBlocks = (next: RoutineBlock[]) => {
    if (weekday === null) setDraft((d) => ({ ...d, baseDay: next }));
    else patchDay(weekday, { overrides: next, basis: 'custom', summary: `Your own ${DAY_NAMES[weekday]}` });
  };

  const draftDelete = useDraftDelete();
  const askRemoveBlock = (i: number) => {
    const block = blocks[i];
    const name = block.activity.trim() || ROUTINE_CATEGORIES[block.category].label;
    void draftDelete({
      title: `Delete the block “${name}”?`,
      detail: 'Its time goes to the block beside it.',
      done: `Deleted the block “${name}”`,
      remove: () => setBlocks(removeBlock(blocks, i)),
      restore: () => setBlocks(blocks),
    });
  };

  const save = () => {
    if (issues.length) {
      setTried(true);
      const first = issues[0].weekday;
      setTab(first === null ? 'base' : (String(first) as DayTab));
      return;
    }
    onSave(finishRoutine(draft, nowISO()));
  };

  const nameMissing = tried && !draft.name.trim();
  // The missing name is said beside its field, and only after trying to save.
  const shown = issues.filter((x) => x.message !== 'Give the routine a name.');

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-w-3xl flex-col overflow-hidden" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{isNew ? 'New routine' : 'Edit routine'}</DialogTitle>
          <DialogDescription>
            {draft.sourceName ? `Based on ${draft.sourceName}. ` : ''}Moving a time also moves the block beside it, so the day always adds up to 24 hours.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pb-4">
          <div className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
            <Field label="Name" error={nameMissing ? 'Give the routine a name' : null}>
              <AutoTextarea autoFocus={!draft.name} maxLength={80} value={draft.name} placeholder="Weekday writing days" onChange={(e) => setDraft({ ...draft, name: e.target.value.replace(/\n/g, ' ') })} />
            </Field>
            <Field label="Short description (optional)">
              <AutoTextarea maxLength={300} value={draft.tagline} placeholder="What this routine is for" onChange={(e) => setDraft({ ...draft, tagline: e.target.value })} />
            </Field>
          </div>

          <div className="space-y-2">
            <Segmented<DayTab>
              size="sm"
              value={tab}
              onChange={setTab}
              options={[
                { value: 'base', label: 'Every day' },
                ...DAYS.map((label, i) => ({
                  value: String(i) as DayTab,
                  label: draft.week[i]?.overrides.length ? `${label} •` : label,
                })),
              ]}
            />
            {weekday !== null && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="min-w-0 flex-1">
                  {differs ? `${DAY_NAMES[weekday]} has its own schedule.` : `${DAY_NAMES[weekday]} follows Every day. Change anything below to give it its own schedule.`}
                </span>
                {differs && (
                  <Button variant="outline" size="sm" onClick={() => patchDay(weekday, { overrides: [], dayType: 'Everyday', summary: 'Same as every day', basis: 'custom' })}>
                    <RotateCcw className="size-3.5" /> Same as every day
                  </Button>
                )}
              </div>
            )}
          </div>

          <div className="space-y-1">
            <div className="flex h-3.5 w-full overflow-hidden rounded-md border" aria-hidden="true">
              {blocks.map((x, i) => (
                <span key={i} style={{ width: `${((x.endMin - x.startMin) / 1440) * 100}%`, backgroundColor: ROUTINE_CATEGORIES[x.category].fill }} />
              ))}
            </div>
            <p className={cn('flex items-center gap-1.5 text-[0.7rem] tabular-nums', sleep < SLEEP_FLOOR_MIN ? 'font-medium text-amber-700 dark:text-amber-300' : 'text-muted-foreground')}>
              {sleep < SLEEP_FLOOR_MIN ? <AlertTriangle className="size-3.5" /> : <Check className="size-3.5" />}
              {formatSpan(sleep)} of sleep{sleep < SLEEP_FLOOR_MIN ? '. Keep at least 7h before saving.' : ''}
            </p>
          </div>

          <ul className="divide-y rounded-lg border">
            {blocks.map((x, i) => {
              const Icon = ROUTINE_CATEGORY_ICONS[x.category];
              const meta = ROUTINE_CATEGORIES[x.category];
              const span = `${fmtMin(x.startMin)} to ${fmtMin(x.endMin)}`;
              return (
                // Keyed by position: a new key while typing would lose the cursor.
                <li key={i} className="flex flex-wrap items-center gap-2 px-2.5 py-2">
                  <span className="flex items-center gap-1 text-xs tabular-nums">
                    <TimeSelect label={`Start of block ${i + 1}`} value={x.startMin} options={boundaryOptions(blocks, i)} onChange={(m) => setBlocks(moveBoundary(blocks, i, m))} />
                    <span className="text-muted-foreground">to</span>
                    <TimeSelect label={`End of block ${i + 1}`} value={x.endMin} options={boundaryOptions(blocks, i + 1)} onChange={(m) => setBlocks(moveBoundary(blocks, i + 1, m))} />
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="flex size-6 items-center justify-center rounded-md ring-1 ring-inset ring-black/20 dark:ring-white/20" style={{ backgroundColor: meta.fill, color: meta.text }}>
                      <Icon className="size-3.5" />
                    </span>
                    <NativeSelect value={x.category} onChange={(category) => setBlocks(editBlock(blocks, i, { category }))} aria-label={`Category, ${span}`} className="h-8 w-28 text-xs" options={CATEGORY_OPTIONS} />
                  </span>
                  <AutoTextarea
                    className="min-w-40 flex-1 basis-40"
                    maxLength={300}
                    value={x.activity}
                    placeholder="What happens here"
                    aria-label={`Activity, ${span}`}
                    onChange={(e) => setBlocks(editBlock(blocks, i, { activity: e.target.value.replace(/\n/g, ' ') }))}
                  />
                  <span className="ml-auto flex items-center">
                    <Button variant="ghost" size="icon-sm" disabled={x.endMin - x.startMin < MIN_BLOCK_MIN * 2} onClick={() => setBlocks(splitBlock(blocks, i))} aria-label={`Split block ${i + 1} in two`} title="Split in two">
                      <Scissors />
                    </Button>
                    <Button variant="ghost" size="icon-sm" disabled={blocks.length === 1} onClick={() => askRemoveBlock(i)} aria-label={`Remove block ${i + 1}`} title="Remove (its time goes to the block beside it)">
                      <Trash2 />
                    </Button>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        {shown.length > 0 && (
          <div role="status" className="flex items-start gap-2 border-t bg-amber-500/10 px-5 py-2 text-xs">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
            <p className="min-w-0">
              {shown[0].weekday !== null && <strong>{DAY_NAMES[shown[0].weekday]}: </strong>}
              {shown[0].message}
              {shown.length > 1 && <span className="text-muted-foreground"> And {shown.length - 1} more to fix.</span>}
            </p>
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save}>Save routine</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Midnight at either end of the day is fixed, so it shows as text. */
function TimeSelect({ label, value, options, onChange }: { label: string; value: number; options: number[]; onChange: (m: number) => void }) {
  if (!options.length) return <span className="inline-flex h-8 w-[4.6rem] items-center px-2.5 text-muted-foreground">{fmtMin(value)}</span>;
  return <NativeSelect value={String(value)} onChange={(v) => onChange(Number(v))} aria-label={label} className="h-8 w-[4.6rem] pr-5 text-xs" options={options.map((m) => ({ value: String(m), label: fmtMin(m) }))} />;
}
