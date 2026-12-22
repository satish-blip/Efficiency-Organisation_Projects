import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Field, Input, NativeSelect } from '@/components/ui/input';
import { AutoTextarea } from '@/components/ui/auto-textarea';
import { Segmented } from '@/components/ui/tabs';
import { MultiSelect } from '@/components/common/MultiSelect';
import { ProjectDot } from '@/components/common/badges';
import { useWorkspace } from '@/hooks/useData';
import { uiStore, useUI } from '@/store/ui';
import { db } from '@/db/database';
import { deleteGoal, newGoal, saveGoal } from '@/db/repository';
import { categoryColor, PROJECT_COLORS } from '@/lib/constants';
import { PROJECT_CATEGORIES, type Goal, type ProjectCategory } from '@/types/models';
import { cn } from '@/lib/utils';
import { toast } from '@/store/toast';

export function GoalDialog() {
  const state = useUI((s) => s.goalDialog);
  const close = () => uiStore.set({ goalDialog: null });
  return (
    <Dialog open={!!state} onOpenChange={(o) => !o && close()}>
      {state && <GoalEditor key={state.id ?? 'new'} id={state.id} onClose={close} />}
    </Dialog>
  );
}

function GoalEditor({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { projects } = useWorkspace();
  const [draft, setDraft] = useState<Goal | null>(null);
  const [colorTouched, setColorTouched] = useState(!!id);
  useEffect(() => {
    setColorTouched(!!id);
    void (async () => setDraft((id ? await db.goals.get(id) : undefined) ?? newGoal({ title: '' })))();
  }, [id]);
  if (!draft) return <DialogContent aria-describedby={undefined}><DialogTitle className="sr-only">Loading</DialogTitle></DialogContent>;
  const set = (patch: Partial<Goal>) => setDraft((d) => (d ? { ...d, ...patch } : d));

  return (
    <DialogContent className="max-w-xl" aria-describedby={undefined}>
      <DialogHeader>
        <DialogTitle>{id ? 'Edit goal' : 'New long-term goal'}</DialogTitle>
      </DialogHeader>
      <div className="grid gap-3 px-5 pb-5 sm:grid-cols-2">
        <Field label="Goal" className="sm:col-span-2">
          <AutoTextarea autoFocus value={draft.title} onChange={(e) => set({ title: e.target.value })} minRows={1} maxHeight={120} placeholder="e.g. Become an AI + Actuarial Leader" />
        </Field>
        <Field label="Why it matters" className="sm:col-span-2">
          <AutoTextarea value={draft.description} onChange={(e) => set({ description: e.target.value })} minRows={2} maxHeight={260} />
        </Field>
        <Field label="Category">
          <NativeSelect
            value={draft.category}
            onChange={(v: ProjectCategory) => set({ category: v, ...(!colorTouched ? { color: categoryColor(v) } : {}) })}
            options={PROJECT_CATEGORIES.map((c) => ({ value: c, label: c }))}
          />
        </Field>
        <Field label="Timeline" className="sm:col-span-2" hint={draft.ongoing ? 'A lifelong goal, such as reading: no end date. Its tasks have no dates until you give them one.' : undefined}>
          <div className="flex flex-wrap items-center gap-2">
            <Segmented value={draft.ongoing ? 'ongoing' : 'date'} onChange={(v) => set(v === 'ongoing' ? { ongoing: true, targetDate: null } : { ongoing: false })} options={[{ value: 'date', label: 'Ends on a date' }, { value: 'ongoing', label: 'Ongoing' }]} />
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              From
              <Input type="date" className="w-[9.5rem]" value={draft.startDate ?? ''} onChange={(e) => set({ startDate: e.target.value || null })} aria-label="Start date" />
            </label>
            {!draft.ongoing && (
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                to
                <Input type="date" className="w-[9.5rem]" value={draft.targetDate ?? ''} onChange={(e) => set({ targetDate: e.target.value || null })} aria-label="Target date" />
              </label>
            )}
          </div>
        </Field>
        <Field label="Linked projects" className="sm:col-span-2" hint="Goal completion is the average progress of these projects.">
          <MultiSelect
            label="Projects"
            options={projects.map((p) => ({
              value: p.id,
              label: (
                <span className="inline-flex items-center gap-2">
                  <ProjectDot color={p.color} />
                  {p.name}
                </span>
              ),
            }))}
            selected={draft.projectIds}
            onChange={(projectIds) => set({ projectIds })}
          />
        </Field>
        <Field label="Colour" className="sm:col-span-2" hint={!colorTouched ? `Auto-selected from ${draft.category}. Pick any swatch to override.` : undefined}>
          <div className="flex flex-wrap items-center gap-1.5">
            {PROJECT_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => {
                  setColorTouched(true);
                  set({ color: c });
                }}
                className={cn('size-6 rounded-md ring-offset-2 ring-offset-popover cursor-pointer', draft.color === c && 'ring-2 ring-foreground/60')}
                style={{ background: c }}
                aria-label={`Colour ${c}`}
              />
            ))}
            {colorTouched && (
              <button
                type="button"
                onClick={() => {
                  setColorTouched(false);
                  set({ color: categoryColor(draft.category) });
                }}
                className="ml-1 rounded px-1.5 py-0.5 text-[0.7rem] text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
              >
                Reset to category
              </button>
            )}
          </div>
        </Field>
      </div>
      <DialogFooter className="justify-between">
        <div>
          {id && (
            <Button
              variant="ghost"
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={async () => {
                await deleteGoal(id);
                onClose();
                toast('Goal deleted');
              }}
            >
              <Trash2 /> Delete
            </Button>
          )}
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={async () => {
              if (!draft.title.trim()) return toast('A goal needs a title', { tone: 'error' });
              await saveGoal({ ...draft, title: draft.title.trim() });
              toast(id ? 'Goal saved' : 'Goal created', { tone: 'success' });
              onClose();
            }}
          >
            {id ? 'Save changes' : 'Create goal'}
          </Button>
        </div>
      </DialogFooter>
    </DialogContent>
  );
}
