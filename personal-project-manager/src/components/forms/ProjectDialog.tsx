import { ReminderPicker } from '@/components/common/ReminderPicker';
import { useEffect, useState } from 'react';
import { Award, Brain, Briefcase, Code2, FlaskConical, LayoutTemplate, Link2, Plus, Repeat, Target, Trash2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/input';
import { Switch } from '@/components/ui/checkbox';
import { TagInput } from './TagInput';
import { useWorkspace } from '@/hooks/useData';
import { uiStore, useUI } from '@/store/ui';
import { db } from '@/db/database';
import { announceMove, dayShift, deleteProject, moveProject, newProject, restoreProject, saveGoal, saveProject } from '@/db/repository';
import { MultiSelect } from '@/components/common/MultiSelect';
import { ProgressControl } from '@/components/common/ProgressControl';
import { formatProgressFraction } from '@/lib/progressInput';
import { ProjectDot } from '@/components/common/badges';
import { addDays } from 'date-fns';
import { categoryColor, PROJECT_COLORS, PRIORITY_META, PROJECT_STATUS_META } from '@/lib/constants';
import { PRIORITIES, PROJECT_CATEGORIES, PROJECT_FREQUENCIES, PROJECT_STATUSES, type Priority, type Project, type ProjectCategory, type ProjectFrequency, type ProjectStatus } from '@/types/models';
import { FREQUENCY_LABEL, defaultRecurrence, nextCreationDate, nextPeriodStart, periodLabel, periodsDue, runProjectRecurrences, seriesName, startOfPeriod } from '@/lib/projectRecurrence';
import { PROJECT_TEMPLATES, instantiateTemplate, type ProjectTemplate } from '@/lib/templates';
import { cn, formatDate, parseDate, pluralize, toISODate } from '@/lib/utils';
import { navigate } from '@/hooks/useRoute';
import { toast } from '@/store/toast';
import { ProjectTeamFields } from '@/features/team/TeamFields';
import { useSettings } from '@/store/settings';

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
  const { tags, progress, projects, tasks, goals } = useWorkspace();
  const [original, setOriginal] = useState<Project | null>(null);
  const [selectedGoalIds, setSelectedGoalIds] = useState<string[]>(() =>
    id ? goals.filter((g) => g.projectIds.includes(id)).map((g) => g.id) : [],
  );
  const [moveTasks, setMoveTasks] = useState(true);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [draft, setDraft] = useState<Project | null>(null);
  const [colorTouched, setColorTouched] = useState(!!id);
  const [template, setTemplate] = useState<ProjectTemplate | null>(PROJECT_TEMPLATES.find((t) => t.id === initialTemplate) ?? null);
  // The blank form opens straight away; templates are one click away, never in the way.
  const [step, setStep] = useState<'template' | 'details'>('details');
  const advanced = useSettings((x) => x.advanced);
  // New projects start with just the essentials; everything else is one click away.
  const [showAll, setShowAll] = useState(!!id);

  useEffect(() => {
    void (async () => {
      const existing = id ? await db.projects.get(id) : undefined;
      setOriginal(existing ?? null);
      // A repeating project is edited by its plain name; the period label is added on save.
      setDraft(existing ? (existing.recurrence ? { ...existing, name: existing.recurrence.baseName } : existing) : newProject({ name: '' }));
    })();
  }, [id]);

  useEffect(() => {
    if (!id && template) {
      setDraft((d) => d && { ...d, name: d.name || template.name, category: template.category, description: d.description || template.description, tags: template.tags });
    }
  }, [template, id]);

  if (!draft) return <DialogContent aria-describedby={undefined}><DialogTitle className="sr-only">Loading</DialogTitle></DialogContent>;
  const set = (patch: Partial<Project>) => setDraft((d) => (d ? { ...d, ...patch } : d));

  const endError = draft.startDate && draft.endDate && draft.endDate < draft.startDate ? 'End is before the start date.' : null;

  const syncProjectGoals = async (projectId: string) => {
    for (const g of goals) {
      const wants = selectedGoalIds.includes(g.id);
      const has = g.projectIds.includes(projectId);
      if (wants && !has) await saveGoal({ ...g, projectIds: [...g.projectIds, projectId] });
      else if (!wants && has) await saveGoal({ ...g, projectIds: g.projectIds.filter((pid) => pid !== projectId) });
    }
  };

  const save = async () => {
    if (!draft.name.trim()) {
      toast('A project needs a name', { tone: 'error' });
      return;
    }
    if (endError) {
      toast('Check the dates', { tone: 'error', description: 'The end date must be on or after the start date.' });
      return;
    }
    const final = withRecurrence(draft);
    if (!id && template) {
      const start = parseDate(draft.startDate) ?? new Date();
      const { project, tasks } = instantiateTemplate(template, { ...final, id: final.id, endDate: final.endDate ?? undefined }, start);
      const finalProject = { ...project, endDate: final.endDate ?? project.endDate, name: final.name, recurrence: final.recurrence ?? null, seriesId: final.seriesId ?? null };
      await db.transaction('rw', db.projects, db.tasks, async () => {
        await db.projects.put(finalProject);
        await db.tasks.bulkPut(tasks);
      });
      await syncProjectGoals(finalProject.id);
      toast('Project created from template', { description: `${finalProject.name} · ${pluralize(tasks.length, 'task')}`, tone: 'success' });
      onClose();
      navigate('projects', finalProject.id);
      void runProjectRecurrences();
      return;
    }
    await saveProject(final);
    await syncProjectGoals(final.id);
    toast(id ? 'Project saved' : 'Project created', { description: final.name, tone: 'success' });
    if (id && original) {
      // Dates changed: bring its tasks along (if chosen) and the projects that start after it.
      const startDays = dayShift(original.startDate, final.startDate);
      const endDays = dayShift(original.endDate, final.endDate) || startDays;
      if (startDays || endDays) announceMove(await moveProject(id, { self: 0, ownTasks: moveTasks ? startDays : 0, after: endDays }), final.name);
    }
    onClose();
    if (!id) navigate('projects', final.id);
    void runProjectRecurrences();
  };

  const toggleRepeat = (on: boolean) => {
    if (!on) return set({ recurrence: null });
    const r = defaultRecurrence(draft);
    set({ recurrence: r, startDate: r.anchorDate });
  };
  const setRepeat = (patch: Partial<NonNullable<Project['recurrence']>>) => draft.recurrence && set({ recurrence: { ...draft.recurrence, ...patch } });
  const preview = draft.recurrence ? withRecurrence(draft).recurrence ?? null : null;

  // Projects that already come after this one can't also come before it.
  const downstream = new Set<string>([draft.id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const p of projects) if (!downstream.has(p.id) && p.dependsOn?.some((d) => downstream.has(d))) (downstream.add(p.id), (grew = true));
  }
  const predecessors = projects.filter((p) => draft.dependsOn?.includes(p.id));
  const latest = predecessors.filter((p) => p.endDate).sort((a, b) => (b.endDate ?? '').localeCompare(a.endDate ?? ''))[0];
  const startsTooEarly = latest && draft.startDate && latest.endDate! >= draft.startDate;
  const startDays = original ? dayShift(original.startDate, draft.startDate) : 0;
  const openDated = id ? tasks.filter((t) => t.projectId === id && t.status !== 'done' && (t.startDate || t.dueDate)).length : 0;

  if (step === 'template') {
    return (
      <DialogContent className="max-w-2xl" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Start from a template</DialogTitle>
          <DialogDescription>Each template adds scheduled tasks and milestones. You can change everything afterwards.</DialogDescription>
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
              <span className="text-xs text-muted-foreground">Back to the empty form</span>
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
                    {pluralize(t.tasks.length, 'task')} · {pluralize(t.tasks.filter((x) => x.milestone).length, 'milestone')}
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
    // Header and footer stay put; only the fields scroll, so Save is always in reach.
    <DialogContent className="flex max-w-2xl flex-col overflow-hidden" aria-describedby={undefined}>
      <DialogHeader className="shrink-0">
        <DialogTitle>{id ? 'Edit project' : template ? `New project · ${template.name}` : 'New project'}</DialogTitle>
        {template && !id && (
          <DialogDescription className="flex items-center gap-1">
            <LayoutTemplate className="size-3" /> {pluralize(template.tasks.length, 'task')} will be scheduled from the start date.
          </DialogDescription>
        )}
      </DialogHeader>
      <div className="grid min-h-0 flex-1 content-start gap-3 overflow-y-auto px-5 pt-1 pb-5 sm:grid-cols-2">
        <Field label="Name" className="sm:col-span-2">
          <Input autoFocus value={draft.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Deep Learning Specialisation" />
        </Field>
        <Field label="Description" className="sm:col-span-2">
          <Textarea value={draft.description} onChange={(e) => set({ description: e.target.value })} rows={2} />
        </Field>
        <ProjectTeamFields project={draft} onChange={set} />
        <Field label="Category">
          <NativeSelect
            value={draft.category}
            onChange={(v: ProjectCategory) => set({ category: v, ...(!colorTouched ? { color: categoryColor(v) } : {}) })}
            options={PROJECT_CATEGORIES.map((c) => ({ value: c, label: c }))}
          />
        </Field>
        <Field label="Colour" hint={!colorTouched ? `Auto from ${draft.category}` : undefined}>
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {PROJECT_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => {
                  setColorTouched(true);
                  set({ color: c });
                }}
                className={cn('size-5 rounded-md ring-offset-2 ring-offset-popover transition-transform hover:scale-110 cursor-pointer', draft.color === c && 'ring-2 ring-foreground/60')}
                style={{ background: c }}
                aria-label={`Colour ${c}`}
              />
            ))}
          </div>
        </Field>
        {goals.length > 0 && (
          <Field label="Goals (optional)" className="sm:col-span-2" hint="Link this project to one or more goals so progress rolls up automatically.">
            <MultiSelect
              label="Goals"
              icon={<Target />}
              options={goals.map((g) => ({ value: g.id, label: <span className="inline-flex items-center gap-2"><ProjectDot color={g.color} />{g.title}</span> }))}
              selected={selectedGoalIds}
              onChange={setSelectedGoalIds}
            />
          </Field>
        )}
        <Field label="Start date">
          <Input type="date" value={draft.startDate ?? ''} onChange={(e) => set({ startDate: e.target.value || null })} />
        </Field>
        <Field label="End date" error={endError}>
          <Input type="date" value={draft.endDate ?? ''} min={draft.startDate ?? undefined} aria-invalid={!!endError} onChange={(e) => set({ endDate: e.target.value || null })} />
        </Field>
        <Field label="Remind me" className="sm:col-span-2" hint="A notification on this computer at that time.">
          <ReminderPicker value={draft.reminderAt} due={draft.endDate} onChange={(v) => set({ reminderAt: v })} />
        </Field>
        {startDays !== 0 && openDated > 0 && (
          <label className="flex items-center gap-2 text-xs sm:col-span-2">
            <Switch checked={moveTasks} onCheckedChange={setMoveTasks} aria-label="Move its tasks too" />
            Move its {pluralize(openDated, 'open task')} {Math.abs(startDays)} day{Math.abs(startDays) === 1 ? '' : 's'} {startDays > 0 ? 'later' : 'earlier'} too
          </label>
        )}
        {/* Advanced planning: shown when it is switched on in Settings, or when this project already uses it. */}
        {(advanced || !!draft.dependsOn?.length || !!draft.recurrence) && (
          <>
        <Field label="Starts after (optional)" className="sm:col-span-2" hint="When one of these moves, this project moves with it.">
          <MultiSelect
            label="Projects"
            icon={<Link2 />}
            options={projects.filter((p) => !downstream.has(p.id)).map((p) => ({ value: p.id, label: <span className="inline-flex items-center gap-2"><ProjectDot color={p.color} />{p.name}</span> }))}
            selected={draft.dependsOn ?? []}
            onChange={(dependsOn) => set({ dependsOn })}
          />
          {startsTooEarly && (
            <button
              type="button"
              className="mt-1 text-left text-xs font-medium text-primary hover:underline cursor-pointer"
              onClick={() => {
                const start = addDays(parseDate(latest.endDate)!, 1);
                const days = dayShift(draft.startDate, toISODate(start));
                set({ startDate: toISODate(start), endDate: draft.endDate ? toISODate(addDays(parseDate(draft.endDate)!, days)) : null });
              }}
            >
              It starts before {latest.name} ends. Start it on {formatDate(toISODate(addDays(parseDate(latest.endDate)!, 1)))} instead
            </button>
          )}
        </Field>
        <div className="rounded-lg border p-3 sm:col-span-2">
          <label className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-sm font-medium">
              <Repeat className="size-4 text-muted-foreground" /> Repeat this project
            </span>
            <Switch checked={!!draft.recurrence} onCheckedChange={toggleRepeat} aria-label="Repeat this project" />
          </label>
          {!draft.recurrence ? (
            <p className="mt-1 text-xs text-muted-foreground">Set it up once and SS creates a fresh copy for each week, month, quarter or year, with its tasks and dates moved forward.</p>
          ) : (
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <Field label="Every">
                <NativeSelect
                  value={draft.recurrence.frequency}
                  onChange={(v: ProjectFrequency) => {
                    const start = parseDate(draft.startDate) ?? startOfPeriod(new Date(), v);
                    set({ recurrence: { ...draft.recurrence!, frequency: v }, startDate: toISODate(start) });
                  }}
                  options={PROJECT_FREQUENCIES.map((f) => ({ value: f, label: FREQUENCY_LABEL[f].noun }))}
                />
              </Field>
              <Field label="Create the next one">
                <NativeSelect
                  value={String(draft.recurrence.leadDays)}
                  onChange={(v: string) => setRepeat({ leadDays: Number(v) })}
                  options={[
                    { value: '0', label: 'When its period starts' },
                    { value: '3', label: '3 days before' },
                    { value: '7', label: '1 week before' },
                    { value: '14', label: '2 weeks before' },
                  ]}
                />
              </Field>
              <Field label="Stop after (optional)">
                <Input type="date" value={draft.recurrence.until ?? ''} onChange={(e) => setRepeat({ until: e.target.value || null })} />
              </Field>
              {preview && (
                <p className="text-xs leading-relaxed text-muted-foreground sm:col-span-3">
                  This project will be named <span className="font-medium text-foreground">{withRecurrence(draft).name}</span>.{' '}
                  {nextCreationDate(preview) ? (
                    <>
                      Next: <span className="font-medium text-foreground">{seriesName(preview.baseName, nextPeriodStart(preview), preview.frequency)}</span>, created on{' '}
                      {formatDate(toISODate(nextCreationDate(preview)!))} with {id ? 'this project’s' : 'its'} tasks copied and dates moved on one {FREQUENCY_LABEL[preview.frequency].noun}.
                    </>
                  ) : (
                    'No further periods: the stop date is before the next one starts.'
                  )}
                  {periodsDue(preview) > 0 && (
                    <span className="mt-1 block font-medium text-amber-700 dark:text-amber-400">
                      The start date is in the past, so saving also creates the {pluralize(periodsDue(preview), 'period')} that {periodsDue(preview) === 1 ? 'has' : 'have'} already begun.
                    </span>
                  )}
                </p>
              )}
            </div>
          )}
        </div>
          </>
        )}
        {showAll ? (
          <>
        <Field label="Status">
          <NativeSelect value={draft.status} onChange={(v: ProjectStatus) => set({ status: v })} options={PROJECT_STATUSES.map((s) => ({ value: s, label: PROJECT_STATUS_META[s].label }))} />
        </Field>
        <Field label="Priority">
          <NativeSelect value={draft.priority} onChange={(v: Priority) => set({ priority: v })} options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_META[p].label }))} />
        </Field>
        <Field
          label={(() => {
            if (draft.progressMode === 'auto') return `Progress · auto (${id ? progress.get(id) ?? 0 : 0}%)`;
            const frac = formatProgressFraction(draft.progressCurrent, draft.progressTarget);
            return `Progress · ${draft.progress}%${frac ? ` (${frac})` : ''}`;
          })()}
        >
          <div className="flex min-h-8 flex-wrap items-center gap-2">
            <Switch checked={draft.progressMode === 'manual'} onCheckedChange={(c) => set({ progressMode: c ? 'manual' : 'auto' })} aria-label="Manual progress" />
            <span className="text-xs text-muted-foreground">Manual</span>
            {draft.progressMode === 'manual' && (
              <div className="min-w-0 flex-1">
                <ProgressControl
                  compact
                  progress={draft.progress}
                  current={draft.progressCurrent}
                  target={draft.progressTarget}
                  onChange={(patch) => set(patch)}
                  ariaLabel="Project progress"
                />
              </div>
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
          </>
        ) : (
          <button type="button" onClick={() => setShowAll(true)} className="justify-self-start text-xs font-medium text-primary hover:underline sm:col-span-2 cursor-pointer">
            + Status, priority, progress, tags, notes and colour
          </button>
        )}
      </div>
      <DialogFooter className="shrink-0 justify-between">
        <div>
          {id ? (
            confirmDelete ? (
              <span className="flex items-center gap-1.5">
                <Button
                  variant="destructive"
                  autoFocus
                  onClick={async () => {
                    const removed = await deleteProject(id, false);
                    onClose();
                    navigate('projects');
                    toast(`Deleted ${draft.name}`, {
                      description: 'Its tasks and notes were kept, without a project.',
                      action: removed ? { label: 'Undo', onClick: () => void restoreProject(removed).then(() => navigate('projects', removed.project.id)) } : undefined,
                      duration: 10000,
                    });
                  }}
                >
                  <Trash2 /> Delete project
                </Button>
                <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
                  Keep
                </Button>
              </span>
            ) : (
              <Button variant="ghost" className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setConfirmDelete(true)}>
                <Trash2 /> Delete
              </Button>
            )
          ) : (
            <Button variant="ghost" onClick={() => setStep('template')}>
              <LayoutTemplate /> Start from a template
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

/** Fill in the repeat settings from the form: the start date anchors the series and the name gets its period label. */
function withRecurrence(draft: Project): Project {
  const name = draft.name.trim();
  if (!draft.recurrence) return { ...draft, name };
  const start = parseDate(draft.startDate) ?? startOfPeriod(new Date(), draft.recurrence.frequency);
  return {
    ...draft,
    startDate: toISODate(start),
    name: `${name} · ${periodLabel(start, draft.recurrence.frequency)}`,
    seriesId: draft.seriesId ?? draft.id,
    recurrence: { ...draft.recurrence, baseName: name, anchorDate: toISODate(start), occurrence: 0 },
  };
}
