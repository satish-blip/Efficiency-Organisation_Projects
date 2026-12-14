import { ReminderPicker } from '@/components/common/ReminderPicker';
import { copyTasks } from '@/db/repository';
import { useDropTarget } from '@/lib/drag';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Diamond, ExternalLink, FileText, Link2, NotebookPen, Paperclip, Play, Plus, Repeat, Timer, Trash2, Zap } from 'lucide-react';
import { Dialog, DialogContent, DialogFooter, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/input';
import { Switch } from '@/components/ui/checkbox';
import { Progress } from '@/components/ui/progress';
import { RatingInput } from './RatingInput';
import { TagInput } from './TagInput';
import { MultiSelect } from '@/components/common/MultiSelect';
import { PriorityBadge } from '@/components/common/badges';
import { useWorkspace } from '@/hooks/useData';
import { openTask, uiStore, useUI } from '@/store/ui';
import { db } from '@/db/database';
import { dayShift, deleteTasks, deleteTimeEntry, logTime, newNote, newTask, saveNote, saveTask } from '@/db/repository';
import { navigate } from '@/hooks/useRoute';
import { excerpt } from '@/lib/markdown';
import { priorityFromScore, priorityScore, suggestUrgency } from '@/lib/priority';
import { PRIORITY_META, TASK_STATUS_META } from '@/lib/constants';
import { PRIORITIES, TASK_STATUSES, type Attachment, type Priority, type RecurrenceFrequency, type Task, type TaskStatus } from '@/types/models';
import { formatDate, formatHours, modKey, parseDate, readFileAsDataURL, round, toISODate, uid } from '@/lib/utils';
import { addDays } from 'date-fns';
import { startTracking } from '@/store/timer';
import { toast } from '@/store/toast';
import { MarkdownEditor } from '@/features/notes/MarkdownEditor';
import { AdvancedOptions, SavedIndicator, useMinimalisticMode, useToolAutosave } from '@/lib/minimalMode';
import { cn } from '@/lib/utils';

/** Fields a new-task draft keeps across reloads in Minimalistic Mode (no attachments: they can be large files). */
type TaskDraftFields = Pick<Task, 'title' | 'description' | 'status' | 'projectId' | 'dueDate'>;

const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;

export function TaskDialog() {
  const state = useUI((s) => s.taskDialog);
  const close = () => uiStore.set({ taskDialog: null });
  return (
    <Dialog open={!!state} onOpenChange={(o) => !o && close()}>
      {state && <TaskEditor key={state.id ?? 'new'} id={state.id} defaults={state.defaults} onClose={close} />}
    </Dialog>
  );
}

function TaskEditor({ id, defaults, onClose }: { id: string | null; defaults?: Partial<Task>; onClose: () => void }) {
  const { projects, tasks, tags, timeEntries, notes } = useWorkspace();
  const [draft, setDraft] = useState<Task | null>(null);
  const [link, setLink] = useState('');
  const [manualMinutes, setManualMinutes] = useState('');
  const [minimal] = useMinimalisticMode();
  const isNewTask = !id;
  const fields: TaskDraftFields | Record<string, never> = draft
    ? { title: draft.title, description: draft.description, status: draft.status, projectId: draft.projectId, dueDate: draft.dueDate }
    : {};
  const autosave = useToolAutosave<Partial<TaskDraftFields>>('orbit:new-task', fields, {
    enabled: minimal && isNewTask,
    save: !!(draft && (draft.title.trim() || draft.description.trim())),
  });
  const [usedDraft, setUsedDraft] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const [showExtras, setShowExtras] = useState(false);
  const [blocks, setBlocks] = useState<string[]>(() => (id ? tasks.filter((t) => t.dependencies.includes(id)).map((t) => t.id) : []));

  useEffect(() => {
    void (async () => {
      const existing = id ? await db.tasks.get(id) : undefined;
      const restored = !existing && autosave.restored && (autosave.restored.title || autosave.restored.description) ? autosave.restored : null;
      setUsedDraft(!!restored);
      setDraft(existing ?? newTask({ title: '', ...defaults, ...(restored ?? {}) }));
    })();
    // autosave.restored is read once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, defaults]);

  const entries = useMemo(() => (id ? timeEntries.filter((e) => e.taskId === id).sort((a, b) => b.start.localeCompare(a.start)) : []), [id, timeEntries]);

  // Before the loading return: hooks must run on every render.
  const fileDrop = useDropTarget({ accept: [], files: (f) => addFiles(f) });
  if (!draft) return <DialogContent className="max-w-4xl h-40" aria-describedby={undefined}><DialogTitle className="sr-only">Loading task</DialogTitle></DialogContent>;

  const set = (patch: Partial<Task>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const score = priorityScore(draft);
  const computed = priorityFromScore(score);
  const isNew = !id;
  const blockOptions = tasks
    .filter((t) => t.id !== draft.id && !draft.dependencies.includes(t.id) && (!draft.projectId || t.projectId === draft.projectId || blocks.includes(t.id)))
    .map((t) => ({ value: t.id, label: t.title }));
  const lastPredecessor = tasks
    .filter((t) => draft.dependencies.includes(t.id) && t.dueDate && t.status !== 'done')
    .sort((a, b) => (b.dueDate ?? '').localeCompare(a.dueDate ?? ''))
    .find((t) => (draft.startDate ?? draft.dueDate) !== null && t.dueDate! >= (draft.startDate ?? draft.dueDate)!);
  const scheduleAfter = () => {
    if (!lastPredecessor?.dueDate) return;
    const start = addDays(parseDate(lastPredecessor.dueDate)!, 1);
    const length = draft.startDate && draft.dueDate ? dayShift(draft.startDate, draft.dueDate) : 0;
    set({ startDate: toISODate(start), dueDate: toISODate(addDays(start, Math.max(0, length))) });
  };
  const depOptions = tasks
    .filter((t) => t.id !== draft.id && (!draft.projectId || t.projectId === draft.projectId || draft.dependencies.includes(t.id)))
    .map((t) => ({ value: t.id, label: t.title }));

  const save = async (another = false) => {
    if (!draft.title.trim()) {
      toast('A task needs a title', { tone: 'error' });
      return;
    }
    await saveTask({ ...draft, title: draft.title.trim() });
    // "Comes before": add or remove this task in the other tasks' dependencies.
    const before = new Set(tasks.filter((t) => t.dependencies.includes(draft.id)).map((t) => t.id));
    const now = new Set(blocks);
    for (const t of tasks) {
      if (now.has(t.id) && !before.has(t.id)) await db.tasks.update(t.id, { dependencies: [...t.dependencies, draft.id] });
      if (!now.has(t.id) && before.has(t.id)) await db.tasks.update(t.id, { dependencies: t.dependencies.filter((d) => d !== draft.id) });
    }
    if (isNew) autosave.clear();
    toast(isNew ? 'Task created' : 'Task saved', { description: draft.title, tone: 'success' });
    if (another) {
      // Start the next task with the same project, status, dates and tags.
      setDraft(newTask({ title: '', projectId: draft.projectId, status: draft.status, dueDate: draft.dueDate, startDate: draft.startDate, tags: draft.tags, inSprint: draft.inSprint, urgency: draft.urgency }));
      setBlocks([]);
      requestAnimationFrame(() => titleRef.current?.focus());
      return;
    }
    onClose();
  };

  const duplicate = async () => {
    // Save edits first so the copy has them, then copy (links between tasks are kept).
    if (!isNew) await saveTask(draft);
    const copy = isNew
      ? await saveTask(newTask({ ...draft, id: uid(), title: `${draft.title} (copy)`, status: 'todo', progress: 0, actualHours: 0, completedAt: null, createdAt: new Date().toISOString(), order: Date.now() }))
      : (await copyTasks([draft.id]))[0];
    toast('Task duplicated', { description: copy.title, tone: 'success' });
    openTask(copy.id);
  };

  const addFiles = async (files: FileList | File[] | null) => {
    if (!files) return;
    const next: Attachment[] = [];
    for (const f of Array.from(files)) {
      if (f.size > MAX_ATTACHMENT_BYTES) {
        toast(`${f.name} is larger than 5 MB`, { tone: 'error', description: 'Attach a link to large files instead.' });
        continue;
      }
      next.push({ id: uid(), name: f.name, type: f.type || 'application/octet-stream', size: f.size, url: await readFileAsDataURL(f) });
    }
    set({ attachments: [...draft.attachments, ...next] });
  };

  return (
    <DialogContent
      className="max-w-4xl top-[5vh] max-h-[90vh]"
      aria-describedby={undefined}
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
          e.preventDefault();
          void save(isNew && e.shiftKey);
        }
      }}
    >
      <DialogTitle className="sr-only">{isNew ? 'New task' : 'Edit task'}</DialogTitle>
      <div className={cn('grid', !minimal && 'md:grid-cols-[1fr_300px]')}>
        <div className={cn('space-y-4 p-5 min-w-0', !minimal && 'md:border-r')}>
          {minimal && (
            <p className="text-sm font-medium">
              Title <span className="font-normal text-muted-foreground">(required)</span>
            </p>
          )}
          <input
            ref={titleRef}
            autoFocus={isNew}
            value={draft.title}
            onChange={(e) => set({ title: e.target.value })}
            placeholder="Task title"
            className={cn('w-full bg-transparent text-lg font-semibold tracking-tight outline-none placeholder:text-muted-foreground/50 pr-8', minimal && '-mt-2 rounded-md border bg-card px-3 py-2')}
            aria-label="Task title"
          />
          <div>
            {minimal && <p className="mb-1.5 text-sm font-medium">Description</p>}
            <Textarea value={draft.description} onChange={(e) => set({ description: e.target.value })} placeholder="Add a description…" rows={3} aria-label="Description" />
          </div>
          {minimal && (
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Status">
                <NativeSelect value={draft.status} onChange={(v: TaskStatus) => set({ status: v, progress: v === 'done' ? 100 : draft.progress })} options={TASK_STATUSES.map((s) => ({ value: s, label: TASK_STATUS_META[s].label }))} />
              </Field>
              <Field label="Project">
                <NativeSelect value={draft.projectId ?? ''} onChange={(v) => set({ projectId: v || null })} placeholder="No project" options={projects.map((p) => ({ value: p.id, label: p.name }))} />
              </Field>
              <Field label="Due date">
                <Input type="date" value={draft.dueDate ?? ''} onChange={(e) => set({ dueDate: e.target.value || null })} />
              </Field>
              <p className="text-sm text-muted-foreground sm:col-span-3">
                Priority: <PriorityBadge priority={draft.priorityOverride ? draft.priority : computed} /> {draft.priorityOverride ? '(set by hand)' : '(worked out from importance, impact and urgency)'}
              </p>
            </div>
          )}

          <AdvancedOptions block label="Advanced options" summary={advancedSummary(draft)}>
          <div className={cn(minimal && 'space-y-4')}>

          {isNew && !showExtras && !draft.notes && !draft.attachments.length ? (
            <div className="flex gap-3">
              <button type="button" onClick={() => setShowExtras(true)} className="text-xs font-medium text-primary hover:underline cursor-pointer">
                + Notes
              </button>
              <button type="button" onClick={() => setShowExtras(true)} className="text-xs font-medium text-primary hover:underline cursor-pointer">
                + Attachments
              </button>
            </div>
          ) : (
          <>
          <div>
            <p className="mb-1.5 text-xs font-medium text-muted-foreground">Notes</p>
            <MarkdownEditor value={draft.notes} onChange={(notes) => set({ notes })} minHeight={140} />
          </div>

          {id && (
            <div className="my-3">
              <div className="mb-1.5 flex items-center justify-between">
                <p className="text-xs font-medium text-muted-foreground">Linked notes</p>
                <button
                  type="button"
                  onClick={async () => {
                    await saveTask(draft);
                    const n = newNote({ type: 'task', taskId: id, projectId: draft.projectId, title: `${draft.title} note` });
                    await saveNote(n);
                    onClose();
                    navigate('notes', n.id);
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-primary hover:underline"
                >
                  <Plus className="size-3.5" /> New note for this task
                </button>
              </div>
              <div className="space-y-1">
                {notes
                  .filter((n) => n.taskId === id)
                  .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
                  .map((n) => (
                    <button
                      type="button"
                      key={n.id}
                      onClick={() => {
                        onClose();
                        navigate('notes', n.id);
                      }}
                      className="flex w-full items-center gap-2 rounded-md border bg-muted/40 px-2 py-1.5 text-left text-xs hover:bg-accent cursor-pointer"
                    >
                      <NotebookPen className="size-3.5 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate">
                        <span className="font-medium">{n.title || 'Untitled'}</span> <span className="text-muted-foreground">{excerpt(n.content, 80)}</span>
                      </span>
                      <span className="shrink-0 text-muted-foreground">{formatDate(n.createdAt, 'd MMM yyyy')}</span>
                    </button>
                  ))}
                {!notes.some((n) => n.taskId === id) && <p className="text-xs text-muted-foreground">No notes linked to this task yet.</p>}
              </div>
            </div>
          )}

          <div {...fileDrop.props} data-drop-files className={cn('-m-1.5 rounded-lg p-1.5 transition-colors', fileDrop.over && 'bg-primary/5 outline-2 outline-dashed outline-primary')}>
            <div className="mb-1.5 flex items-center justify-between">
              <p className="text-xs font-medium text-muted-foreground">Attachments <span className="font-normal opacity-70">· drop files here</span></p>
              <label className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-primary hover:underline">
                <Paperclip className="size-3.5" /> Add files
                <input type="file" multiple className="hidden" onChange={(e) => void addFiles(e.target.files)} />
              </label>
            </div>
            <div className="space-y-1">
              {draft.attachments.map((a) => (
                <div key={a.id} className="flex items-center gap-2 rounded-md border bg-muted/40 px-2 py-1.5 text-xs">
                  {a.type === 'link' ? <Link2 className="size-3.5 text-muted-foreground" /> : <FileText className="size-3.5 text-muted-foreground" />}
                  <a href={a.url} target="_blank" rel="noreferrer" download={a.type === 'link' ? undefined : a.name} className="flex-1 truncate hover:underline">
                    {a.name}
                  </a>
                  {a.type !== 'link' && <span className="text-muted-foreground">{Math.max(1, Math.round(a.size / 1024))} KB</span>}
                  {a.type === 'link' && <ExternalLink className="size-3 text-muted-foreground" />}
                  <button onClick={() => set({ attachments: draft.attachments.filter((x) => x.id !== a.id) })} className="text-muted-foreground hover:text-destructive cursor-pointer" aria-label={`Remove ${a.name}`}>
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              ))}
              <div className="flex gap-1.5">
                <Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https:// link to a document, repo or course" className="h-7 text-xs" />
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7"
                  disabled={!/^https?:\/\//.test(link)}
                  onClick={() => {
                    set({ attachments: [...draft.attachments, { id: uid(), name: link.replace(/^https?:\/\//, '').slice(0, 80), type: 'link', size: 0, url: link }] });
                    setLink('');
                  }}
                >
                  Add link
                </Button>
              </div>
            </div>
          </div>
          </>
          )}

          {!isNew && (
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <p className="text-xs font-medium text-muted-foreground">Time log · {formatHours(draft.actualHours)} of {formatHours(draft.estimatedHours)} planned</p>
                <Button variant="ghost" size="sm" className="h-6" onClick={() => startTracking(draft.id)}>
                  <Play /> Start timer
                </Button>
              </div>
              <div className="max-h-36 space-y-px overflow-y-auto rounded-md border">
                {entries.length === 0 && <p className="p-2 text-xs text-muted-foreground">No time logged yet.</p>}
                {entries.map((e) => (
                  <div key={e.id} className="flex items-center gap-2 px-2 py-1 text-xs odd:bg-muted/30">
                    <Timer className="size-3 text-muted-foreground" />
                    <span className="flex-1">{formatDate(e.start, 'EEE d MMM, HH:mm')}</span>
                    <span className="text-muted-foreground">{e.source}</span>
                    <span className="w-12 text-right tabular-nums">{e.minutes}m</span>
                    <button onClick={() => void deleteTimeEntry(e.id).then(async () => setDraft((d) => d && { ...d, actualHours: round(Math.max(0, d.actualHours - e.minutes / 60), 2) }))} className="text-muted-foreground hover:text-destructive cursor-pointer" aria-label="Delete entry">
                      <Trash2 className="size-3" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="mt-1.5 flex gap-1.5">
                <Input type="number" min={1} value={manualMinutes} onChange={(e) => setManualMinutes(e.target.value)} placeholder="Minutes" className="h-7 w-24 text-xs" />
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7"
                  disabled={!(Number(manualMinutes) > 0)}
                  onClick={async () => {
                    const m = Number(manualMinutes);
                    const end = new Date();
                    await logTime({ taskId: draft.id, projectId: draft.projectId, start: new Date(end.getTime() - m * 60000).toISOString(), end: end.toISOString(), minutes: m, source: 'manual', note: '' });
                    setDraft((d) => d && { ...d, actualHours: round(d.actualHours + m / 60, 2) });
                    setManualMinutes('');
                  }}
                >
                  Log time
                </Button>
              </div>
            </div>
          )}
          </div>
          {minimal && renderSide()}
          </AdvancedOptions>
        </div>

        {!minimal && renderSide()}
      </div>
      <DialogFooter className="justify-between">
        <div>
          {!isNew && (
            <Button
              variant="ghost"
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={async () => {
                const snapshot = draft;
                await deleteTasks([draft.id]);
                onClose();
                toast('Task deleted', { description: snapshot.title, action: { label: 'Undo', onClick: () => void db.tasks.put(snapshot) } });
              }}
            >
              <Trash2 /> Delete
            </Button>
          )}
          {isNew && minimal && usedDraft && (
            <Button
              variant="ghost"
              onClick={() => {
                const before = draft;
                setDraft({ ...draft, title: '', description: '', dueDate: null });
                setUsedDraft(false);
                autosave.clear();
                toast('Draft discarded', { action: { label: 'Undo', onClick: () => setDraft(before) } });
              }}
            >
              Discard draft
            </Button>
          )}
        </div>
        <div className="flex items-center gap-2">
          {minimal && isNew && <SavedIndicator status={autosave.status} />}
          {minimal && isNew && usedDraft && autosave.status === 'idle' && <span className="text-[0.8rem] text-muted-foreground">Your unsaved draft is back</span>}
          <span className="hidden text-[0.7rem] text-muted-foreground lg:inline">{modKey} + Enter to save{isNew ? ` · ${modKey} + Shift + Enter to add another` : ''}</span>
          {!isNew && (
            <Button variant="ghost" onClick={() => void duplicate()} title="Make a copy of this task">
              <Copy /> Duplicate
            </Button>
          )}
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          {isNew && (
            <Button variant="outline" onClick={() => void save(true)}>
              Create & add another
            </Button>
          )}
          <Button onClick={() => void save()}>{isNew ? 'Create task' : 'Save changes'}</Button>
        </div>
      </DialogFooter>
    </DialogContent>
  );

  /** The settings column: beside the editor normally, inside Advanced options in Minimalistic Mode. */
  function renderSide() {
    if (!draft) return null;
    return (
        <div className={cn('space-y-3.5 p-5', minimal ? 'rounded-lg border bg-muted/25' : 'bg-muted/25')}>
          {!minimal && (
            <>
          <Field label="Status">
            <NativeSelect value={draft.status} onChange={(v: TaskStatus) => set({ status: v, progress: v === 'done' ? 100 : draft.progress })} options={TASK_STATUSES.map((s) => ({ value: s, label: TASK_STATUS_META[s].label }))} />
          </Field>
          <Field label="Project">
            <NativeSelect value={draft.projectId ?? ''} onChange={(v) => set({ projectId: v || null })} placeholder="No project" options={projects.map((p) => ({ value: p.id, label: p.name }))} />
          </Field>
            </>
          )}

          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">Priority</p>
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => set({ priorityOverride: false, priority: computed })}
                className={cn('rounded-md border px-2 py-1 text-xs cursor-pointer', !draft.priorityOverride ? 'border-primary/50 bg-primary/10 font-medium text-primary' : 'hover:bg-accent')}
                title="Worked out from importance, impact and urgency"
              >
                <Zap className="mr-0.5 inline size-3" /> Auto · {PRIORITY_META[computed].label}
              </button>
              {PRIORITIES.map((p) => (
                <button
                  type="button"
                  key={p}
                  onClick={() => set({ priorityOverride: true, priority: p })}
                  className={cn('inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs cursor-pointer', draft.priorityOverride && draft.priority === p ? 'border-primary/50 bg-primary/10 font-medium text-primary' : 'hover:bg-accent')}
                >
                  <span className="size-2 rounded-full" style={{ background: PRIORITY_META[p].color }} /> {PRIORITY_META[p].label}
                </button>
              ))}
            </div>
          </div>

          <details className="group rounded-lg border bg-card p-3 [&_summary::-webkit-details-marker]:hidden">
            <summary className="flex cursor-pointer list-none items-center justify-between text-xs font-semibold">
              <span className="flex items-center gap-1">
                <Zap className="size-3.5 text-primary" /> Fine-tune smart priority
              </span>
              <span className="text-[0.68rem] font-normal text-muted-foreground group-open:hidden">score {score}</span>
            </summary>
            <div className="mt-2 space-y-2">
            <RatingInput label="Importance" value={draft.importance} onChange={(importance) => set({ importance })} />
            <RatingInput label="Impact" value={draft.impact} onChange={(impact) => set({ impact })} />
            <RatingInput label="Urgency" value={draft.urgency} onChange={(urgency) => set({ urgency })} />
            <p className="text-[0.7rem] text-muted-foreground">
              Score <b className="text-foreground">{score}</b> / 125 → {PRIORITY_META[computed].label}
              {draft.dueDate && suggestUrgency(draft.dueDate) !== draft.urgency && (
                <button className="ml-1 text-primary hover:underline cursor-pointer" onClick={() => set({ urgency: suggestUrgency(draft.dueDate) })}>
                  Use urgency {suggestUrgency(draft.dueDate)} from due date
                </button>
              )}
            </p>
            <label className="flex items-center justify-between gap-2 text-xs">
              <span>Manual override</span>
              <Switch checked={draft.priorityOverride} onCheckedChange={(c) => set({ priorityOverride: c, priority: c ? draft.priority : computed })} />
            </label>
            {draft.priorityOverride && (
              <NativeSelect value={draft.priority} onChange={(v: Priority) => set({ priority: v })} options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_META[p].label }))} aria-label="Manual priority" />
            )}
            </div>
          </details>

          <Field label="Remind me">
            <ReminderPicker value={draft.reminderAt} due={draft.dueDate} onChange={(v) => set({ reminderAt: v })} />
          </Field>

          <div className="grid grid-cols-2 gap-2">
            <Field label="Start">
              <Input type="date" value={draft.startDate ?? ''} onChange={(e) => set({ startDate: e.target.value || null })} />
            </Field>
            {!minimal && (
            <Field label="Due">
              <Input type="date" value={draft.dueDate ?? ''} onChange={(e) => set({ dueDate: e.target.value || null })} />
            </Field>
            )}
            <Field label="Estimated h">
              <Input type="number" min={0} step={0.25} value={draft.estimatedHours} onChange={(e) => set({ estimatedHours: Number(e.target.value) })} />
            </Field>
            {!isNew && (
            <Field label="Actual h">
              <Input type="number" min={0} step={0.25} value={draft.actualHours} onChange={(e) => set({ actualHours: Number(e.target.value) })} />
            </Field>
            )}
          </div>
          {!isNew && draft.estimatedHours > 0 && (
            <p className="-mt-1.5 text-[0.7rem] text-muted-foreground">
              Variance{' '}
              <b className={draft.actualHours > draft.estimatedHours ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}>
                {draft.actualHours - draft.estimatedHours > 0 ? '+' : ''}
                {formatHours(Math.abs(draft.actualHours - draft.estimatedHours)).replace(/^/, draft.actualHours - draft.estimatedHours < 0 ? '−' : '')}
              </b>
            </p>
          )}

          {!isNew && (
          <Field label={`Progress · ${draft.progress}%`}>
            <input type="range" min={0} max={100} step={5} value={draft.progress} onChange={(e) => set({ progress: Number(e.target.value) })} className="accent-[var(--primary)]" aria-label="Progress" />
            <Progress value={draft.progress} size="sm" />
          </Field>
          )}

          <Field label="Comes after (depends on)">
            <MultiSelect label="Pick tasks" options={depOptions} selected={draft.dependencies} onChange={(dependencies) => set({ dependencies })} />
            {lastPredecessor && (
              <button type="button" onClick={scheduleAfter} className="mt-1 text-left text-[0.7rem] font-medium text-primary hover:underline cursor-pointer">
                Starts before “{lastPredecessor.title}” is due. Schedule it right after
              </button>
            )}
          </Field>

          <Field label="Comes before (blocks)">
            <MultiSelect label="Pick tasks" options={blockOptions} selected={blocks} onChange={setBlocks} />
          </Field>

          <Field label="Tags">
            <TagInput value={draft.tags} onChange={(t) => set({ tags: t })} suggestions={tags} />
          </Field>
          <Field label="Owner">
            <Input value={draft.owner} onChange={(e) => set({ owner: e.target.value })} />
          </Field>

          <div className="space-y-2 rounded-lg border bg-card p-3">
            <label className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5">
                <Diamond className="size-3.5 text-amber-500" /> Milestone
              </span>
              <Switch checked={draft.milestone} onCheckedChange={(milestone) => set({ milestone })} />
            </label>
            <label className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5">
                <Zap className="size-3.5 text-primary" /> In current sprint
              </span>
              <Switch checked={draft.inSprint} onCheckedChange={(inSprint) => set({ inSprint })} />
            </label>
            <label className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5">
                <Repeat className="size-3.5 text-muted-foreground" /> Recurring
              </span>
              <Switch checked={!!draft.recurrence} onCheckedChange={(c) => set({ recurrence: c ? { frequency: 'weekly', interval: 1, until: null } : null })} />
            </label>
            {draft.recurrence && (
              <div className="grid grid-cols-[auto_1fr] items-center gap-2 text-xs">
                <span className="text-muted-foreground">Every</span>
                <div className="flex gap-1.5">
                  <Input type="number" min={1} value={draft.recurrence.interval} onChange={(e) => set({ recurrence: { ...draft.recurrence!, interval: Math.max(1, Number(e.target.value)) } })} className="h-7 w-14" />
                  <NativeSelect
                    className="h-7"
                    value={draft.recurrence.frequency}
                    onChange={(v: RecurrenceFrequency) => set({ recurrence: { ...draft.recurrence!, frequency: v } })}
                    options={[
                      { value: 'daily', label: 'day(s)' },
                      { value: 'weekly', label: 'week(s)' },
                      { value: 'monthly', label: 'month(s)' },
                    ]}
                  />
                </div>
                <span className="text-muted-foreground">Until</span>
                <Input type="date" className="h-7" value={draft.recurrence.until ?? ''} onChange={(e) => set({ recurrence: { ...draft.recurrence!, until: e.target.value || null } })} />
              </div>
            )}
          </div>
        </div>
    );
  }
}

/** Short note of what is set inside Advanced options, so nothing is hidden by surprise. */
function advancedSummary(t: Task): string {
  const bits: string[] = [];
  if (t.tags.length) bits.push(`${t.tags.length} tag${t.tags.length > 1 ? 's' : ''}`);
  if (t.dependencies.length) bits.push(`${t.dependencies.length} dependenc${t.dependencies.length > 1 ? 'ies' : 'y'}`);
  if (t.estimatedHours) bits.push(`${t.estimatedHours} h estimate`);
  if (t.recurrence) bits.push('recurring');
  if (t.milestone) bits.push('milestone');
  if (t.attachments.length) bits.push(`${t.attachments.length} attachment${t.attachments.length > 1 ? 's' : ''}`);
  if (t.notes.trim()) bits.push('notes');
  return bits.join(' · ');
}
