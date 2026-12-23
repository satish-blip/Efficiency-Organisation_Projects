import { useEffect, useState } from 'react';
import { ArrowLeftRight, CalendarDays, ListTodo, Merge } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AutoTextarea } from '@/components/ui/auto-textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, NativeSelect } from '@/components/ui/input';
import { mergeInto } from '@/db/combineRepo';
import { useWorkspace } from '@/hooks/useData';
import { navigate, useRoute } from '@/hooks/useRoute';
import { combineGoals, combineProjects, type MergeKind } from '@/lib/combine';
import { formatDate, pluralize } from '@/lib/utils';
import { createStore, useStore } from '@/store/createStore';
import { toast } from '@/store/toast';
import type { Goal, ID, Project } from '@/types/models';

interface Request {
  kind: MergeKind;
  /** The one that goes away. */
  sourceId: ID;
  /** The one that stays; empty until it is picked. */
  targetId: ID | null;
}

const store = createStore<{ req: Request | null }>({ req: null });
/** Ask to merge a goal or project into another. Without a target, the dialog asks for one. */
export const openMerge = (kind: MergeKind, sourceId: ID, targetId: ID | null = null) => store.set({ req: { kind, sourceId, targetId } });
const close = () => store.set({ req: null });

function span(start: string | null | undefined, end: string | null | undefined, ongoing?: boolean): string {
  if (ongoing) return start ? `${formatDate(start)} → ongoing` : 'Ongoing';
  if (!start && !end) return 'No dates';
  return `${start ? formatDate(start) : 'No start'} → ${end ? formatDate(end) : 'no end'}`;
}

/**
 * Merge two goals or two projects: shows what the result will be (name, timeline, tasks) before
 * anything changes. The merge can be undone from the message that follows, or with Ctrl/⌘ Z.
 */
export function MergeDialog() {
  const req = useStore(store, (s) => s.req);
  const { goals, projects, tasks } = useWorkspace();
  const route = useRoute();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  const kind = req?.kind ?? 'goal';
  const titleOf = (x: Goal | Project) => ('title' in x ? x.title : x.name);
  const list: (Goal | Project)[] = kind === 'goal' ? goals : projects;
  const source = list.find((x) => x.id === req?.sourceId);
  const target = list.find((x) => x.id === req?.targetId);
  useEffect(() => {
    setName(target ? titleOf(target) : '');
    // Start again from the kept one's name only when a different one is kept.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target?.id]);

  if (!req || !source) return null;

  const count = (x: Goal | Project) => tasks.filter((t) => (kind === 'goal' ? (t.projectId ? (x as Goal).projectIds.includes(t.projectId) : t.goalId === x.id) : t.projectId === x.id)).length;
  const dates = (x: Goal | Project) => ('title' in x ? span(x.startDate, x.targetDate, x.ongoing) : span(x.startDate, x.endDate));
  const result = target ? (kind === 'goal' ? combineGoals(source as Goal, target as Goal) : combineProjects(source as Project, target as Project, true)) : null;
  const total = result
    ? kind === 'goal'
      ? tasks.filter((t) => (t.projectId ? (result as Goal).projectIds.includes(t.projectId) : t.goalId === source.id || t.goalId === target!.id)).length
      : count(source) + count(target!)
    : 0;
  const stopsRepeating = kind === 'project' && !!(source as Project).recurrence;

  const submit = async () => {
    if (!target || busy) return;
    setBusy(true);
    try {
      const done = await mergeInto(kind, source.id, target.id, name);
      close();
      if (!done) return;
      // The page of the project that is gone would be empty.
      const wasOpen = kind === 'project' && route.name === 'projects' && route.param === source.id;
      if (wasOpen) navigate('projects', target.id);
      toast(`Merged into ${name.trim() || titleOf(target)}`, {
        tone: 'success',
        duration: 12_000,
        description: `${pluralize(count(source), 'task')} from ${titleOf(source)}`,
        action: { label: 'Undo', onClick: () => void done.undo().then(() => wasOpen && navigate('projects', source.id)) },
      });
    } catch (e) {
      console.error(e);
      toast('Could not merge', { tone: 'error', description: 'Nothing was changed.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Merge className="size-4 text-primary" /> Merge {kind}s
            </DialogTitle>
            <DialogDescription>
              Everything in “{titleOf(source)}” moves into the {kind} you keep. You can undo this.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 px-5 py-4 [&>*]:min-w-0">
            <Field label={`Merge “${titleOf(source)}” into`}>
              <div className="flex items-center gap-2">
                <NativeSelect
                  className="min-w-0 flex-1"
                  aria-label={`Merge ${titleOf(source)} into`}
                  value={target?.id ?? ''}
                  onChange={(id: string) => openMerge(kind, source.id, id || null)}
                  options={[...(target ? [] : [{ value: '', label: `Pick a ${kind}…` }]), ...list.filter((x) => x.id !== source.id).map((x) => ({ value: x.id, label: titleOf(x) }))]}
                />
                <Button type="button" variant="outline" size="sm" disabled={!target} onClick={() => target && openMerge(kind, target.id, source.id)} title={`Keep ${titleOf(source)} instead`}>
                  <ArrowLeftRight /> Swap
                </Button>
              </div>
            </Field>
            {target && result && (
              <>
                <Field label="Name">
                  <AutoTextarea value={name} onChange={(e) => setName(e.target.value)} aria-label={`Name of the merged ${kind}`} />
                </Field>
                <div className="overflow-hidden rounded-lg border text-xs">
                  {[source, target].map((x) => (
                    <div key={x.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 border-b px-3 py-2 text-muted-foreground">
                      <span className="size-2 shrink-0 rounded-full" style={{ background: x.color }} />
                      <span className="min-w-0 flex-1 truncate">{titleOf(x)}</span>
                      <span className="tabular-nums">{dates(x)}</span>
                      <span className="w-14 text-right tabular-nums">{pluralize(count(x), 'task')}</span>
                    </div>
                  ))}
                  <div className="space-y-1.5 bg-primary/5 px-3 py-2.5 font-medium" data-merge-result>
                    <p className="flex items-center gap-2">
                      <CalendarDays className="size-3.5 text-primary" /> {dates(result)}
                    </p>
                    <p className="flex items-center gap-2">
                      <ListTodo className="size-3.5 text-primary" /> {pluralize(total, 'task')} together
                    </p>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  The merged timeline runs from the earlier start to the later end. Each task keeps its own dates, and notes{kind === 'project' ? ', logged time and sub-projects' : ' and projects'} come along.
                  {stopsRepeating && ` ${titleOf(source)} stops repeating.`}
                </p>
              </>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" disabled={!target || busy}>
              <Merge /> Merge
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
