import { useEffect, useState } from 'react';
import { Award, Brain, Briefcase, Code2, FlaskConical, LayoutTemplate, Plus, Target, Trash2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/input';
import { Switch } from '@/components/ui/checkbox';
import { TagInput } from './TagInput';
import { useWorkspace } from '@/hooks/useData';
import { uiStore, useUI } from '@/store/ui';
import { db } from '@/db/database';
import { deleteProject, newProject, saveProject } from '@/db/repository';
import { PROJECT_COLORS, PRIORITY_META, PROJECT_STATUS_META } from '@/lib/constants';
import { PRIORITIES, PROJECT_CATEGORIES, PROJECT_STATUSES, type Priority, type Project, type ProjectCategory, type ProjectStatus } from '@/types/models';
import { PROJECT_TEMPLATES, instantiateTemplate, type ProjectTemplate } from '@/lib/templates';
import { cn, parseDate, pluralize } from '@/lib/utils';
import { navigate } from '@/hooks/useRoute';
import { toast } from '@/store/toast';

const TEMPLATE_ICONS = { brain: Brain, award: Award, code: Code2, flask: FlaskConical, briefcase: Briefcase, target: Target };

export function ProjectDialog() {
  const state = useUI((s) => s.projectDialog);
  const close = () => uiStore.set({ projectDialog: null });
  return (
    <Dialog open={!!state} onOpenChange={(o) => !o && close()}>
      {state && <ProjectEditor key={state.id ?? `new-${state.template ?? ''}`} id={state.id} initialTemplate={state.template} onClose={close} />}
    </Dialog>
  );
}

function ProjectEditor({ id, initialTemplate, onClose }: { id: string | null; initialTemplate?: string; onClose: () => void }) {
  const { tags, progress } = useWorkspace();
  const [draft, setDraft] = useState<Project | null>(null);
  const [template, setTemplate] = useState<ProjectTemplate | null>(PROJECT_TEMPLATES.find((t) => t.id === initialTemplate) ?? null);
  const [step, setStep] = useState<'template' | 'details'>(id || initialTemplate ? 'details' : 'template');

  useEffect(() => {
    void (async () => {
      const existing = id ? await db.projects.get(id) : undefined;
      setDraft(existing ?? newProject({ name: '' }));
    })();
  }, [id]);

  useEffect(() => {
    if (!id && template) {
      setDraft((d) => d && { ...d, name: d.name || template.name, category: template.category, description: d.description || template.description, tags: template.tags });
    }
  }, [template, id]);

  if (!draft) return <DialogContent aria-describedby={undefined}><DialogTitle className="sr-only">Loading</DialogTitle></DialogContent>;
  const set = (patch: Partial<Project>) => setDraft((d) => (d ? { ...d, ...patch } : d));

  const save = async () => {
    if (!draft.name.trim()) {
      toast('A project needs a name', { tone: 'error' });
      return;
    }
    if (!id && template) {
      const start = parseDate(draft.startDate) ?? new Date();
      const { project, tasks } = instantiateTemplate(template, { ...draft, id: draft.id, endDate: draft.endDate ?? undefined }, start);
      const finalProject = { ...project, endDate: draft.endDate ?? project.endDate, name: draft.name.trim() };
      await db.transaction('rw', db.projects, db.tasks, async () => {
        await db.projects.put(finalProject);
        await db.tasks.bulkPut(tasks);
      });
      toast('Project created from template', { description: `${finalProject.name} · ${pluralize(tasks.length, 'task')}`, tone: 'success' });
      onClose();
      navigate('projects', finalProject.id);
      return;
    }
    await saveProject({ ...draft, name: draft.name.trim() });
    toast(id ? 'Project saved' : 'Project created', { description: draft.name, tone: 'success' });
    onClose();
    if (!id) navigate('projects', draft.id);
  };

  if (step === 'template') {
    return (
      <DialogContent className="max-w-2xl" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>New project</DialogTitle>
          <DialogDescription>Start blank or from a template with scheduled tasks, milestones and dependencies.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2 px-5 pb-5 sm:grid-cols-2">
          <button
            onClick={() => {
              setTemplate(null);
              setStep('details');
            }}
            className="flex items-start gap-3 rounded-lg border border-dashed p-3 text-left transition-colors hover:border-primary/40 hover:bg-accent/50 cursor-pointer"
          >
            <span className="flex size-8 items-center justify-center rounded-md bg-muted">
              <Plus className="size-4" />
            </span>
            <span>
              <span className="block text-sm font-medium">Blank project</span>
              <span className="text-xs text-muted-foreground">Start from scratch</span>
            </span>
          </button>
          {PROJECT_TEMPLATES.map((t) => {
            const Icon = TEMPLATE_ICONS[t.icon];
            return (
              <button
                key={t.id}
                onClick={() => {
                  setTemplate(t);
                  setStep('details');
                }}
                className="flex items-start gap-3 rounded-lg border p-3 text-left transition-all hover:-translate-y-px hover:border-primary/40 hover:shadow-[var(--shadow-soft)] cursor-pointer"
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                  <Icon className="size-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{t.name}</span>
                  <span className="line-clamp-2 text-xs text-muted-foreground">{t.description}</span>
                  <span className="mt-1 block text-[0.68rem] text-muted-foreground">
                    {pluralize(t.tasks.length, 'task')} · {t.tasks.filter((x) => x.milestone).length} milestones
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </DialogContent>
    );
  }

  return (
    <DialogContent className="max-w-2xl" aria-describedby={undefined}>
      <DialogHeader>
        <DialogTitle>{id ? 'Edit project' : template ? `New project · ${template.name}` : 'New project'}</DialogTitle>
        {template && !id && (
          <DialogDescription className="flex items-center gap-1">
            <LayoutTemplate className="size-3" /> {pluralize(template.tasks.length, 'task')} will be scheduled from the start date.
          </DialogDescription>
        )}
      </DialogHeader>
      <div className="grid gap-3 px-5 pb-5 sm:grid-cols-2">
        <Field label="Name" className="sm:col-span-2">
          <Input autoFocus value={draft.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Deep Learning Specialisation" />
        </Field>
        <Field label="Description" className="sm:col-span-2">
          <Textarea value={draft.description} onChange={(e) => set({ description: e.target.value })} rows={2} />
        </Field>
        <Field label="Category">
          <NativeSelect value={draft.category} onChange={(v: ProjectCategory) => set({ category: v })} options={PROJECT_CATEGORIES.map((c) => ({ value: c, label: c }))} />
        </Field>
        <Field label="Status">
          <NativeSelect value={draft.status} onChange={(v: ProjectStatus) => set({ status: v })} options={PROJECT_STATUSES.map((s) => ({ value: s, label: PROJECT_STATUS_META[s].label }))} />
        </Field>
        <Field label="Priority">
          <NativeSelect value={draft.priority} onChange={(v: Priority) => set({ priority: v })} options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_META[p].label }))} />
        </Field>
        <Field label="Owner">
          <Input value={draft.owner} onChange={(e) => set({ owner: e.target.value })} />
        </Field>
        <Field label="Start date">
          <Input type="date" value={draft.startDate ?? ''} onChange={(e) => set({ startDate: e.target.value || null })} />
        </Field>
        <Field label="End date">
          <Input type="date" value={draft.endDate ?? ''} onChange={(e) => set({ endDate: e.target.value || null })} />
        </Field>
        <Field label="Budget (optional)">
          <Input type="number" min={0} value={draft.budget ?? ''} onChange={(e) => set({ budget: e.target.value === '' ? null : Number(e.target.value) })} placeholder="0" />
        </Field>
        <Field label={draft.progressMode === 'auto' ? `Progress · auto (${id ? progress.get(id) ?? 0 : 0}%)` : `Progress · ${draft.progress}%`}>
          <div className="flex h-8 items-center gap-2">
            <Switch checked={draft.progressMode === 'manual'} onCheckedChange={(c) => set({ progressMode: c ? 'manual' : 'auto' })} aria-label="Manual progress" />
            <span className="text-xs text-muted-foreground">Manual</span>
            {draft.progressMode === 'manual' && (
              <input type="range" min={0} max={100} step={5} value={draft.progress} onChange={(e) => set({ progress: Number(e.target.value) })} className="flex-1 accent-[var(--primary)]" aria-label="Progress" />
            )}
          </div>
        </Field>
        <Field label="Tags" className="sm:col-span-2">
          <TagInput value={draft.tags} onChange={(t) => set({ tags: t })} suggestions={tags} />
        </Field>
        <Field label="Notes" className="sm:col-span-2">
          <Textarea value={draft.notes} onChange={(e) => set({ notes: e.target.value })} rows={3} placeholder="Context, links, stakeholders…" />
        </Field>
        <Field label="Colour" className="sm:col-span-2">
          <div className="flex flex-wrap gap-1.5">
            {PROJECT_COLORS.map((c) => (
              <button
                key={c}
                onClick={() => set({ color: c })}
                className={cn('size-6 rounded-md ring-offset-2 ring-offset-popover transition-transform hover:scale-110 cursor-pointer', draft.color === c && 'ring-2 ring-foreground/60')}
                style={{ background: c }}
                aria-label={`Colour ${c}`}
              />
            ))}
          </div>
        </Field>
      </div>
      <DialogFooter className="justify-between">
        <div>
          {id ? (
            <Button
              variant="ghost"
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={async () => {
                await deleteProject(id, false);
                onClose();
                navigate('projects');
                toast('Project deleted', { description: 'Its tasks were kept as unassigned.' });
              }}
            >
              <Trash2 /> Delete
            </Button>
          ) : (
            <Button variant="ghost" onClick={() => setStep('template')}>
              ← Templates
            </Button>
          )}
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void save()}>{id ? 'Save changes' : 'Create project'}</Button>
        </div>
      </DialogFooter>
    </DialogContent>
  );
}
