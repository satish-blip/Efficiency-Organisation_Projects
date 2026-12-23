import { useEffect, useState } from 'react';
import { FileInput } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, NativeSelect } from '@/components/ui/input';
import { importHandover, previewHandover, readHandoverFile } from '@/db/handoverRepo';
import { useWorkspace } from '@/hooks/useData';
import { navigate } from '@/hooks/useRoute';
import { countsText, planTotal, type HandoverFile, type HandoverPlan } from '@/lib/handover';
import { formatDate, pluralize } from '@/lib/utils';
import { createStore, useStore } from '@/store/createStore';
import { toast } from '@/store/toast';

const store = createStore<{ file: HandoverFile | null }>({ file: null });
const close = () => store.set({ file: null });

/** Read a handover file and show what it would add. Nothing is imported yet. */
export async function openHandoverFile(file: File): Promise<void> {
  try {
    store.set({ file: await readHandoverFile(file) });
  } catch (e) {
    toast('Could not open the handover', { tone: 'error', description: e instanceof Error ? e.message : String(e), duration: 10_000 });
  }
}

/** Ask for a handover file, from anywhere in the app. */
export function pickHandoverFile(): void {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.xlsx';
  input.onchange = () => {
    if (input.files?.[0]) void openHandoverFile(input.files[0]);
  };
  input.click();
}

/** A few lines, and how many more there are. */
function ShortList({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div className="text-xs">
      <p className="font-medium">{title}</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted-foreground">
        {items.slice(0, 5).map((x, i) => (
          <li key={i} className="break-words">{x}</li>
        ))}
        {items.length > 5 && <li>and {items.length - 5} more</li>}
      </ul>
    </div>
  );
}

export function HandoverImportDialog() {
  const file = useStore(store, (s) => s.file);
  const workspace = useWorkspace();
  const [putIn, setPutIn] = useState('');
  const [plan, setPlan] = useState<HandoverPlan | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setPutIn('');
    setPlan(null);
  }, [file]);
  useEffect(() => {
    if (!file) return;
    let current = true;
    void previewHandover(file.data, putIn || null).then((p) => current && setPlan(p));
    return () => {
      current = false;
    };
  }, [file, putIn, workspace.goals, workspace.projects, workspace.tasks, workspace.notes]);

  if (!file || !plan) return null;
  const { data } = file;
  const total = planTotal(plan);
  const { existing } = plan;
  const kept = existing.goals + existing.projects + existing.tasks + existing.notes;
  const places = data.kind === 'task' ? workspace.projects.map((p) => ({ value: p.id, label: p.name })) : data.kind === 'project' && plan.projects.length ? workspace.goals.map((g) => ({ value: g.id, label: g.title })) : [];

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const done = await importHandover(data, putIn || null);
      close();
      if (!done) return;
      const p = done.plan;
      if (p.goals.length) navigate('goals', p.goals[0].id);
      else if (p.projects.length) navigate('projects', (p.projects.find((x) => !x.parentProjectId) ?? p.projects[0]).id);
      else if (p.tasks[0]?.projectId) navigate('projects', p.tasks[0].projectId);
      else navigate(p.tasks.length ? 'tasks' : 'notes');
      toast('Handover imported', { tone: 'success', duration: 12_000, description: countsText(p), action: { label: 'Undo', onClick: () => void done.undo() } });
    } catch (e) {
      console.error(e);
      toast('Could not import the handover', { tone: 'error', description: 'Nothing was changed.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 pr-6">
            <FileInput className="size-4 shrink-0 text-primary" />
            <span className="min-w-0 truncate">Import “{data.title}”</span>
          </DialogTitle>
          <DialogDescription>
            Handover{data.from && ` from ${data.from}`}, {formatDate(data.exportedAt)}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 px-5 pb-4 [&>*]:min-w-0">
          <div className="rounded-lg border bg-primary/5 px-3 py-2.5 text-xs" data-handover-plan>
            <p className="font-medium">{total ? `Adds ${countsText(plan)}` : 'Nothing new: everything in this file is already here.'}</p>
            <p className="mt-0.5 text-muted-foreground">
              {kept > 0 && total > 0 && `${pluralize(kept, 'item')} from this file ${kept === 1 ? 'is' : 'are'} already here and ${kept === 1 ? 'stays' : 'stay'} as ${kept === 1 ? 'it is' : 'they are'}. `}
              Your own work is not changed{total > 0 && ', and you can undo the import'}.
            </p>
          </div>
          {total > 0 && (
            <>
              <ShortList title={plan.projects.length ? 'New projects' : 'New tasks'} items={plan.projects.length ? plan.projects.map((p) => p.name) : plan.tasks.map((t) => t.title)} />
              {places.length > 0 && (
                <Field label={data.kind === 'task' ? 'Put them in a project' : 'Add it to a goal'}>
                  <NativeSelect aria-label={data.kind === 'task' ? 'Project for these tasks' : 'Goal for this project'} value={putIn} onChange={(v: string) => setPutIn(v)} options={[{ value: '', label: data.kind === 'task' ? 'No project' : 'No goal' }, ...places]} />
                </Field>
              )}
              {plan.people.length > 0 && <ShortList title="New people in Team" items={plan.people.map((p) => p.name)} />}
              {plan.unassigned.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  Tasks assigned to {plan.unassigned.slice(0, 4).join(', ')}
                  {plan.unassigned.length > 4 && ` and ${plan.unassigned.length - 4} more`} will be yours. To keep the names, turn on Team mode in Settings before you import.
                </p>
              )}
              <ShortList title="Changed in Excel, and kept" items={file.edits} />
              <ShortList title="Changed in Excel, but not imported" items={file.ignored} />
            </>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={close}>
            {total ? 'Cancel' : 'Close'}
          </Button>
          {total > 0 && (
            <Button onClick={() => void submit()} disabled={busy}>
              <FileInput /> Import
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
