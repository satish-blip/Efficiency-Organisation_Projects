import { useEffect, useState } from 'react';
import { Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/checkbox';
import { useWorkspace } from '@/hooks/useData';
import { navigate } from '@/hooks/useRoute';
import { copyProject, dayShift, deleteProject } from '@/db/repository';
import { createStore, useStore } from '@/store/createStore';
import { toast } from '@/store/toast';
import { formatDate, pluralize, toISODate } from '@/lib/utils';

const store = createStore<{ id: string | null }>({ id: null });
/** Open the "Copy project" dialog for a project. */
export const openCopyProject = (id: string) => store.set({ id });

/**
 * Copy a project and its tasks in one step: pick a name and a start date, and every task's dates
 * move with it. Useful for work that comes round again (next quarter's report, another release).
 */
export function CopyProjectDialog() {
  const id = useStore(store, (s) => s.id);
  const { projectById, tasks } = useWorkspace();
  const project = id ? projectById.get(id) : undefined;
  const [name, setName] = useState('');
  const [start, setStart] = useState('');
  const [includeDone, setIncludeDone] = useState(true);

  useEffect(() => {
    if (!project) return;
    setName(`${project.name} (copy)`);
    setStart(project.startDate ?? toISODate(new Date()));
    setIncludeDone(true);
    // Reset only when a different project is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (!project) return null;
  const own = tasks.filter((t) => t.projectId === project.id);
  const count = includeDone ? own.length : own.filter((t) => t.status !== 'done').length;
  const shiftDays = project.startDate && start ? dayShift(project.startDate, start) : 0;

  const submit = async () => {
    const copy = await copyProject(project.id, { name, shiftDays, includeDone });
    store.set({ id: null });
    if (!copy) return;
    navigate('projects', copy.id);
    toast(`Copied ${project.name}`, {
      tone: 'success',
      description: `${pluralize(count, 'task')} copied${shiftDays ? `, dates moved ${Math.abs(shiftDays)} days ${shiftDays > 0 ? 'later' : 'earlier'}` : ''}.`,
      action: { label: 'Undo', onClick: () => void deleteProject(copy.id, true).then(() => navigate('projects', project.id)) },
    });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && store.set({ id: null })}>
      <DialogContent>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Copy className="size-4 text-primary" /> Copy project
            </DialogTitle>
            <DialogDescription>A new project with copies of its tasks, all starting again as To do.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 px-5 py-4">
            <Field label="Name">
              <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus aria-label="Name of the copy" />
            </Field>
            <Field label="Starts on" result={project.startDate ? (shiftDays ? `Every date moves ${Math.abs(shiftDays)} days ${shiftDays > 0 ? 'later' : 'earlier'}.` : `Same dates as the original (starts ${formatDate(project.startDate)}).`) : 'The original has no start date, so task dates stay the same.'}>
              <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} disabled={!project.startDate} aria-label="Start date of the copy" />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={includeDone} onCheckedChange={setIncludeDone} aria-label="Include finished tasks" /> Include finished tasks (they start again as To do)
            </label>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => store.set({ id: null })}>
              Cancel
            </Button>
            <Button type="submit">
              <Copy /> Copy with {pluralize(count, 'task')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
