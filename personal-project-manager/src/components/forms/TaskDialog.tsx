import { ReminderPicker } from '@/components/common/ReminderPicker';
import { copyTasks, updateTask } from '@/db/repository';
import { useDropTarget } from '@/lib/drag';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Copy, Diamond, ExternalLink, FileOutput, FileText, Link2, NotebookPen, Paperclip, Play, Plus, Repeat, Timer, Trash2 } from 'lucide-react';
import { Dialog, DialogContent, DialogFooter, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Field, Input, NativeSelect } from '@/components/ui/input';
import { AutoTextarea } from '@/components/ui/auto-textarea';
import { Switch } from '@/components/ui/checkbox';
import { TagInput } from './TagInput';
import { MultiSelect } from '@/components/common/MultiSelect';
import { DurationPicker } from '@/components/common/DurationPicker';
import { ProgressControl } from '@/components/common/ProgressControl';
import { formatProgressFraction } from '@/lib/progressInput';
import { buildNoteEntities, getNoteLinks, parseNoteLinks, type NoteEntityKind } from '@/lib/noteLinks';
import { useTeam } from '@/hooks/useTeam';
import { useSettings } from '@/store/settings';
import { useWorkspace } from '@/hooks/useData';
import { openTask, uiStore, useUI } from '@/store/ui';
import { db } from '@/db/database';
import { dayShift, deleteTimeEntry, logTime, newNote, newTask, saveNote, saveTask } from '@/db/repository';
import { askDelete, askDeleteTasks, useDraftDelete } from '@/lib/deleteActions';
import { navigate } from '@/hooks/useRoute';
import { excerpt } from '@/lib/markdown';
import { PRIORITY_META, PROJECT_COLORS, TASK_STATUS_META } from '@/lib/constants';
import { PRIORITIES, TASK_STATUSES, type Attachment, type Priority, type RecurrenceFrequency, type Task, type TaskStatus } from '@/types/models';
import { findLoop, upstreamOf } from '@/lib/dependencies';
import { downloadAttachment, isSafeFileUrl, isSafeLinkUrl } from '@/lib/attachments';
import { saveBlob } from '@/db/blobs';
import { openHandover } from './HandoverDialog';
import { MAX_ESTIMATE_HOURS, formatDate, formatHours, modKey, parseDate, putBack, readFileAsDataURL, round, toISODate, uid } from '@/lib/utils';
import { addDays } from 'date-fns';
import { startTracking } from '@/store/timer';
import { toast } from '@/store/toast';
import { NoteTextEditor } from '@/features/notes/NoteTextEditor';
import { SavedIndicator, useMinimalisticMode, useToolAutosave } from '@/lib/minimalMode';
import { cn } from '@/lib/utils';
import { AssigneeField, TaskRaciFields, useTeamMode } from '@/features/team/TeamFields';
import { groupHistory } from '@/store/history';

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

/** Subtasks set the task's progress: 2 of 4 done is 50%. */
function withSubtasks(subtasks: NonNullable<Task['subtasks']>): Partial<Task> {
  const total = subtasks.length;
  const done = subtasks.filter((s) => s.done).length;
  return { subtasks, ...(total ? { progress: Math.round((done / total) * 100), progressCurrent: done, progressTarget: total } : { progressCurrent: null, progressTarget: null }) };
}

function TaskEditor({ id, defaults, onClose }: { id: string | null; defaults?: Partial<Task>; onClose: () => void }) {
  const { projects, goals, tasks, tags, timeEntries, notes } = useWorkspace();
  const [draft, setDraft] = useState<Task | null>(null);
  const [link, setLink] = useState('');
  const [manualMinutes, setManualMinutes] = useState('');
  const [minimal] = useMinimalisticMode();
  const teamMode = useTeamMode();
  const isNewTask = !id;
  const fields: TaskDraftFields | Record<string, never> = draft
    ? { title: draft.title, description: draft.description, status: draft.status, projectId: draft.projectId, dueDate: draft.dueDate }
    : {};
  const autosave = useToolAutosave<Partial<TaskDraftFields>>('orbit:new-task', fields, {
    enabled: minimal && isNewTask,
    save: !!(draft && (draft.title.trim() || draft.description.trim())),
  });
  const [usedDraft, setUsedDraft] = useState(false);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  // Every task opens short (title, description, the four fields that matter), so a quick fix is a
  // couple of clicks. The "More details" line says what is tucked away behind it.
  const [showDetails, setShowDetails] = useState(false);
  const [subtaskDraft, setSubtaskDraft] = useState('');
  const teamOn = useSettings((s) => s.teamMode);
  const team = useTeam();
  const noteEntities = useMemo(
    () => buildNoteEntities(goals, projects, tasks, notes, teamOn ? team.people : [], teamOn ? team.units : []),
    [goals, projects, tasks, notes, teamOn, team.people, team.units],
  );
  const openEntityLink = (kind: NoteEntityKind, targetId: string) => {
    onClose();
    if (kind === 'goal') navigate('goals', targetId);
    else if (kind === 'project') navigate('projects', targetId);
    else if (kind === 'note') navigate('notes', targetId);
    else if (kind === 'task') openTask(targetId);
    else if (kind === 'person') navigate('team', targetId);
    else if (kind === 'team') navigate('team');
  };
  const setSubtasks = (nextList: NonNullable<Task['subtasks']>) => set(withSubtasks(nextList));
  const draftDelete = useDraftDelete();
  const removeSubtask = (st: NonNullable<Task['subtasks']>[number]) => {
    const at = (draft?.subtasks ?? []).findIndex((x) => x.id === st.id);
    void draftDelete({
      title: `Delete the subtask “${st.title}”?`,
      done: `Deleted the subtask “${st.title}”`,
      remove: () => setDraft((d) => d && { ...d, ...withSubtasks((d.subtasks ?? []).filter((x) => x.id !== st.id)) }),
      restore: () => setDraft((d) => d && { ...d, ...withSubtasks(putBack(d.subtasks ?? [], st, at)) }),
    });
  };
  const removeAttachment = (a: Attachment) => {
    const at = (draft?.attachments ?? []).findIndex((x) => x.id === a.id);
    void draftDelete({
      title: `Remove “${a.name}” from this task?`,
      verb: 'Remove',
      done: `Removed “${a.name}”`,
      remove: () => setDraft((d) => d && { ...d, attachments: d.attachments.filter((x) => x.id !== a.id) }),
      restore: () => setDraft((d) => d && { ...d, attachments: putBack(d.attachments, a, at) }),
    });
  };
  const addSubtask = () => {
    const t = subtaskDraft.trim();
    if (!t) return;
    if (!draft) return;
    setSubtasks([...(draft.subtasks ?? []), { id: uid(), title: t, done: false }]);
    setSubtaskDraft('');
  };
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

  // Time logged or deleted while the form is open (here, by a timer, or by Undo) moves "time spent" by the same amount.
  const storedHours = id ? tasks.find((t) => t.id === id)?.actualHours : undefined;
  const seenHours = useRef(storedHours);
  useEffect(() => {
    const before = seenHours.current;
    seenHours.current = storedHours;
    if (before === undefined || storedHours === undefined || before === storedHours) return;
    setDraft((d) => d && { ...d, actualHours: round(Math.max(0, d.actualHours + storedHours - before), 2) });
  }, [storedHours]);

  // Before the loading return: hooks must run on every render.
  const fileDrop = useDropTarget({ accept: [], files: (f) => addFiles(f) });
  if (!draft) return <DialogContent className="max-w-4xl h-40" aria-describedby={undefined}><DialogTitle className="sr-only">Loading task</DialogTitle></DialogContent>;

  const set = (patch: Partial<Task>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const isNew = !id;
  // Offer only links that can't make a loop; tasks already linked are always listed, so they show by title.
  const depsOf = (x: string) => (x === draft.id ? draft.dependencies : tasks.find((t) => t.id === x)?.dependencies);
  const waitsFor = upstreamOf(draft.id, depsOf);
  const waitingOnThis = new Set(tasks.filter((t) => t.id !== draft.id && (blocks.includes(t.id) || upstreamOf(t.id, depsOf).has(draft.id))).map((t) => t.id));
  const blockOptions = tasks
    .filter((t) => t.id !== draft.id && (blocks.includes(t.id) || (!waitsFor.has(t.id) && (!draft.projectId || t.projectId === draft.projectId))))
    .map((t) => ({ value: t.id, label: t.title }));
  const loop = findLoop(tasks, draft.id, draft.dependencies, blocks);
  const loopText = loop ? loop.map((x) => (x === draft.id ? draft.title || 'This task' : tasks.find((t) => t.id === x)?.title ?? 'a removed task')).join(' → ') : null;
  const dateError = draft.startDate && draft.dueDate && draft.startDate > draft.dueDate ? 'Start is after the due date.' : null;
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
    .filter((t) => t.id !== draft.id && (draft.dependencies.includes(t.id) || (!waitingOnThis.has(t.id) && (!draft.projectId || t.projectId === draft.projectId))))
    .map((t) => ({ value: t.id, label: t.title }));

  const save = async (another = false): Promise<boolean> => {
    if (!draft.title.trim()) {
      toast('A task needs a title', { tone: 'error' });
      return false;
    }
    if (dateError) {
      setShowDetails(true);
      toast('Check the dates', { tone: 'error', description: 'The start date must be on or before the due date.' });
      return false;
    }
    if (loopText) {
      setShowDetails(true);
      toast('These links make a loop', { tone: 'error', description: `${loopText}. Remove one link so the order can be worked out.` });
      return false;
    }
    await groupHistory(`${isNew ? 'create' : 'edit'} task “${draft.title.trim()}”`, async () => {
      await saveTask({ ...draft, title: draft.title.trim() });
      // "Comes before": add or remove this task in the other tasks' dependencies.
      const before = new Set(tasks.filter((t) => t.dependencies.includes(draft.id)).map((t) => t.id));
      const now = new Set(blocks);
      for (const t of tasks) {
        if (now.has(t.id) && !before.has(t.id)) await updateTask(t.id, { dependencies: [...t.dependencies, draft.id] });
        if (!now.has(t.id) && before.has(t.id)) await updateTask(t.id, { dependencies: t.dependencies.filter((d) => d !== draft.id) });
      }
    });
    if (isNew) autosave.clear();
    toast(isNew ? 'Task created' : 'Task saved', { description: draft.title, tone: 'success' });
    if (another) {
      // Start the next task with the same project, status, dates and tags.
      setDraft(newTask({ title: '', projectId: draft.projectId, status: draft.status, dueDate: draft.dueDate, startDate: draft.startDate, tags: draft.tags, priority: draft.priority }));
      setBlocks([]);
      requestAnimationFrame(() => titleRef.current?.focus());
      return true;
    }
    onClose();
    return true;
  };

  /** Save edits first, so the file has them. */
  const handOver = async () => {
    if (await save()) openHandover({ kind: 'task', ids: [draft.id] });
  };

  const duplicate = async () => {
    // Save edits first so the copy has them, then copy (links between tasks are kept).
    if (!isNew) await saveTask(draft);
    const copy = isNew
      ? await saveTask(newTask({ ...draft, id: uid(), title: `${draft.title} (copy)`, status: 'todo', progress: 0, progressCurrent: null, progressTarget: null, actualHours: 0, completedAt: null, createdAt: new Date().toISOString(), order: Date.now() }))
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
      const dataUrl = await readFileAsDataURL(f);
      const mime = f.type || 'application/octet-stream';
      const ref = await saveBlob(dataUrl, mime, f.size);
      next.push({ id: uid(), name: f.name, type: mime, size: f.size, url: ref });
    }
    set({ attachments: [...draft.attachments, ...next] });
  };

  return (
    <DialogContent
      className="flex max-w-3xl flex-col overflow-hidden top-[5vh] max-h-[90vh]"
      aria-describedby={undefined}
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
          e.preventDefault();
          void save(isNew && e.shiftKey);
        }
      }}
    >
      {/* A fixed header row holds the close button, so scrolled fields never slide underneath it. */}
      <div className="flex h-11 shrink-0 items-center border-b px-5 pr-12">
        <DialogTitle className="text-xs font-semibold text-muted-foreground">{isNew ? 'New task' : 'Edit task'}</DialogTitle>
      </div>
      {/* Only the body scrolls: the Cancel and Save buttons below always stay in view. */}
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
        <AutoTextarea
          ref={titleRef}
          autoFocus={isNew}
          value={draft.title}
          onChange={(e) => set({ title: e.target.value })}
          placeholder="Task title"
          minRows={1}
          maxHeight={180}
          className={cn(
            'border-0 bg-transparent px-0 py-0 text-lg font-semibold tracking-tight shadow-none focus-visible:ring-0 placeholder:text-muted-foreground/50',
            minimal && 'rounded-md border bg-card px-3 py-2',
          )}
          aria-label="Task title"
        />
        {/* Auto-expands to show the full description box while adding or editing. */}
        <AutoTextarea
          value={draft.description}
          onChange={(e) => set({ description: e.target.value })}
          placeholder="Add a description…"
          minRows={2}
          maxHeight={360}
          aria-label="Description"
        />

        <div className={cn('grid grid-cols-2 gap-3', teamMode ? 'lg:grid-cols-5' : 'lg:grid-cols-4')}>
          <Field label="Status">
            <NativeSelect value={draft.status} onChange={(v: TaskStatus) => set({ status: v })} options={TASK_STATUSES.map((s) => ({ value: s, label: TASK_STATUS_META[s].label }))} />
          </Field>
          <Field label="Project or goal">
            <NativeSelect
              value={draft.projectId ?? (draft.goalId ? `goal:${draft.goalId}` : '')}
              onChange={(v) => (v.startsWith('goal:') ? set({ projectId: null, goalId: v.slice(5) }) : set({ projectId: v || null, goalId: null }))}
              placeholder="None"
              options={[...projects.map((p) => ({ value: p.id, label: p.name })), ...goals.map((g) => ({ value: `goal:${g.id}`, label: `Goal: ${g.title}` }))]}
            />
          </Field>
          <Field label="Due">
            <Input type="date" value={draft.dueDate ?? ''} onChange={(e) => set({ dueDate: e.target.value || null })} />
          </Field>
          <Field label="Priority">
            <NativeSelect value={draft.priority} onChange={(v: Priority) => set({ priority: v, priorityOverride: true })} options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_META[p].label }))} />
          </Field>
          <AssigneeField task={draft} onChange={set} />
        </div>

        {/* Inline Subtasks / Checklist (auto-syncs progress & fraction) */}
        <div className="space-y-1.5 rounded-lg border bg-muted/15 p-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-muted-foreground">
              Subtasks{draft.subtasks?.length ? ` · ${draft.subtasks.filter((s) => s.done).length}/${draft.subtasks.length}` : ''}
            </span>
          </div>
          {(draft.subtasks ?? []).map((st) => (
            <div key={st.id} className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={st.done}
                onChange={(e) => setSubtasks((draft.subtasks ?? []).map((x) => (x.id === st.id ? { ...x, done: e.target.checked } : x)))}
                className="size-3.5 accent-[var(--primary)] cursor-pointer"
                aria-label={st.title}
              />
              <span className={cn('min-w-0 flex-1 truncate', st.done && 'line-through text-muted-foreground')}>{st.title}</span>
              <button
                type="button"
                onClick={() => removeSubtask(st)}
                className="text-muted-foreground hover:text-destructive cursor-pointer"
                aria-label={`Remove subtask ${st.title}`}
              >
                <Trash2 className="size-3" />
              </button>
            </div>
          ))}
          <div className="flex items-center gap-1.5">
            <Input
              value={subtaskDraft}
              onChange={(e) => setSubtaskDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addSubtask();
                }
              }}
              placeholder="Add a subtask and press Enter…"
              className="h-7 flex-1 text-xs"
              aria-label="Add subtask"
            />
            <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={addSubtask}>
              <Plus className="size-3" /> Add
            </Button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowDetails((v) => !v)}
          className="flex w-full items-center gap-2 border-t pt-3 text-left text-xs font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
          aria-expanded={showDetails}
        >
          <ChevronDown className={cn('size-4 transition-transform', !showDetails && '-rotate-90')} />
          More details
          {!showDetails && detailsSummary(draft) && <span className="truncate font-normal">· {detailsSummary(draft)}</span>}
        </button>

        {showDetails && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-muted-foreground">Colour</span>
              {(() => {
                const inherited =
                  (draft.projectId && projects.find((p) => p.id === draft.projectId)?.color) ||
                  (draft.goalId && goals.find((g) => g.id === draft.goalId)?.color) ||
                  '#8b8d98';
                return (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => set({ color: null })}
                      className={cn(
                        'inline-flex h-6 items-center gap-1.5 rounded-md border px-2 text-[0.7rem] font-medium cursor-pointer',
                        !draft.color ? 'border-foreground/50 bg-accent text-foreground' : 'text-muted-foreground hover:bg-accent/50',
                      )}
                      title="Inherit colour from project or goal"
                    >
                      <span className="size-2.5 rounded-full" style={{ background: inherited }} />
                      Auto
                    </button>
                    {PROJECT_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => set({ color: c })}
                        className={cn('size-5 rounded-md ring-offset-2 ring-offset-popover transition-transform hover:scale-110 cursor-pointer', draft.color === c && 'ring-2 ring-foreground/60')}
                        style={{ background: c }}
                        aria-label={`Task colour ${c}`}
                      />
                    ))}
                  </div>
                );
              })()}
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Start" error={dateError}>
                <Input type="date" value={draft.startDate ?? ''} max={draft.dueDate ?? undefined} aria-invalid={!!dateError} onChange={(e) => set({ startDate: e.target.value || null })} />
              </Field>
              <Field label="Estimate">
                <DurationPicker label="Estimate" minutes={Math.round(draft.estimatedHours * 60)} max={MAX_ESTIMATE_HOURS * 60} onChange={(m) => set({ estimatedHours: round(m / 60, 2) })} emptyText="No estimate" />
              </Field>
              {!isNew && (
                <Field label="Time spent">
                  <DurationPicker label="Time spent" minutes={Math.round(draft.actualHours * 60)} max={MAX_ESTIMATE_HOURS * 60} onChange={(m) => set({ actualHours: round(m / 60, 2) })} emptyText="None yet" />
                </Field>
              )}
              <Field
                label={(() => {
                  const frac = formatProgressFraction(draft.progressCurrent, draft.progressTarget);
                  return `Progress · ${draft.progress}%${frac ? ` (${frac})` : ''}`;
                })()}
              >
                <ProgressControl
                  draft
                  progress={draft.progress}
                  current={draft.progressCurrent}
                  target={draft.progressTarget}
                  onChange={(patch) => set(patch)}
                  ariaLabel="Task progress"
                />
              </Field>
              <Field label="Remind me" className="sm:col-span-2">
                <ReminderPicker value={draft.reminderAt} due={draft.dueDate} onChange={(v) => set({ reminderAt: v })} />
              </Field>
              <Field label="Tags" className="sm:col-span-2">
                <TagInput value={draft.tags} onChange={(t) => set({ tags: t })} suggestions={tags} />
              </Field>
            </div>

            <TaskRaciFields task={draft} project={draft.projectId ? projects.find((p) => p.id === draft.projectId) : undefined} onChange={set} />

            <div className="grid gap-3 sm:grid-cols-2">
              {loopText && <p role="alert" className="text-[0.72rem] font-medium text-destructive sm:col-span-2">Loop: {loopText}. Remove one of these links.</p>}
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
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-lg border p-3">
              <label className="flex items-center gap-2 text-xs">
                <Switch checked={draft.milestone} onCheckedChange={(milestone) => set({ milestone })} aria-label="Milestone" />
                <Diamond className="size-3.5 text-amber-500" /> Milestone
              </label>
              <label className="flex items-center gap-2 text-xs">
                <Switch checked={!!draft.recurrence} onCheckedChange={(c) => set({ recurrence: c ? { frequency: 'weekly', interval: 1, until: null } : null })} aria-label="Repeats" />
                <Repeat className="size-3.5 text-muted-foreground" /> Repeats
              </label>
              {draft.recurrence && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-muted-foreground">every</span>
                  <Input type="number" min={1} value={draft.recurrence.interval} onChange={(e) => set({ recurrence: { ...draft.recurrence!, interval: Math.max(1, Number(e.target.value)) } })} className="h-7 w-14" aria-label="Repeat interval" />
                  <NativeSelect
                    className="h-7 w-28"
                    value={draft.recurrence.frequency}
                    onChange={(v: RecurrenceFrequency) => set({ recurrence: { ...draft.recurrence!, frequency: v } })}
                    options={[
                      { value: 'daily', label: 'day(s)' },
                      { value: 'weekly', label: 'week(s)' },
                      { value: 'monthly', label: 'month(s)' },
                    ]}
                    aria-label="Repeat unit"
                  />
                  <span className="text-muted-foreground">until</span>
                  <Input type="date" className="h-7 w-[9rem]" value={draft.recurrence.until ?? ''} onChange={(e) => set({ recurrence: { ...draft.recurrence!, until: e.target.value || null } })} aria-label="Repeat until" />
                </div>
              )}
            </div>

            <div>
              <p className="mb-1.5 text-xs font-medium text-muted-foreground">Notes</p>
              <NoteTextEditor
                value={draft.notes}
                onChange={(notes) => set({ notes })}
                minHeight={120}
                entities={noteEntities}
                people={teamOn ? team.people : undefined}
                onOpenLink={openEntityLink}
              />
            </div>

            {id && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <p className="text-xs font-medium text-muted-foreground">Linked notes &amp; backlinks</p>
                  <button
                    type="button"
                    onClick={async () => {
                      await saveTask(draft);
                      const n = newNote({
                        type: 'task',
                        taskId: id,
                        taskIds: [id],
                        projectId: draft.projectId,
                        projectIds: draft.projectId ? [draft.projectId] : [],
                        title: `${draft.title} note`,
                      });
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
                    .filter(
                      (n) =>
                        getNoteLinks(n).taskIds.includes(id) ||
                        parseNoteLinks(n.content, noteEntities).some((l) => l.target?.kind === 'task' && l.target.id === id),
                    )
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
                  {!notes.some((n) => getNoteLinks(n).taskIds.includes(id) || parseNoteLinks(n.content, noteEntities).some((l) => l.target?.kind === 'task' && l.target.id === id)) && <p className="text-xs text-muted-foreground">No notes linked to this task yet.</p>}
                </div>
              </div>
            )}

            <div {...fileDrop.props} data-drop-files className={cn('-m-1.5 rounded-lg p-1.5 transition-colors', fileDrop.over && 'bg-primary/5 outline-2 outline-dashed outline-primary')}>
              <div className="mb-1.5 flex items-center justify-between">
                <p className="text-xs font-medium text-muted-foreground">Attachments <span className="font-normal opacity-70">· drop files here</span></p>
                <button type="button" onClick={() => fileInput.current?.click()} className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-primary hover:underline">
                  <Paperclip className="size-3.5" /> Add files
                </button>
                <input ref={fileInput} type="file" multiple className="hidden" tabIndex={-1} onChange={(e) => void addFiles(e.target.files)} />
              </div>
              <div className="space-y-1">
                {draft.attachments.map((a) => (
                  <div key={a.id} className="flex items-center gap-2 rounded-md border bg-muted/40 px-2 py-1.5 text-xs">
                    {a.type === 'link' ? <Link2 className="size-3.5 text-muted-foreground" /> : <FileText className="size-3.5 text-muted-foreground" />}
                    {a.type === 'link' ? (
                      isSafeLinkUrl(a.url) ? (
                        <a href={a.url} target="_blank" rel="noreferrer noopener" className="flex-1 truncate hover:underline">
                          {a.name}
                        </a>
                      ) : (
                        <span className="flex-1 truncate text-muted-foreground" title="Blocked unsafe link">
                          {a.name}
                        </span>
                      )
                    ) : isSafeFileUrl(a.url) ? (
                      <button type="button" onClick={() => void downloadAttachment(a)} className="flex-1 truncate text-left hover:underline cursor-pointer">
                        {a.name}
                      </button>
                    ) : (
                      <span className="flex-1 truncate text-muted-foreground" title="Blocked unsafe attachment">
                        {a.name}
                      </span>
                    )}
                    {a.type !== 'link' && <span className="text-muted-foreground">{Math.max(1, Math.round(a.size / 1024))} KB</span>}
                    {a.type === 'link' && <ExternalLink className="size-3 text-muted-foreground" />}
                    <button type="button" onClick={() => removeAttachment(a)} className="text-muted-foreground hover:text-destructive cursor-pointer" aria-label={`Remove ${a.name}`}>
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
                      <button type="button" onClick={() => void askDelete({ title: `Delete ${e.minutes} minutes of logged time?`, detail: 'It also comes off the time spent on this task.', run: () => deleteTimeEntry(e.id), done: `Deleted ${e.minutes} minutes of logged time` })} className="text-muted-foreground hover:text-destructive cursor-pointer" aria-label="Delete entry">
                        <Trash2 className="size-3" />
                      </button>
                    </div>
                  ))}
                </div>
                <div className="mt-1.5 flex gap-1.5">
                  <DurationPicker label="Time to log" minutes={Number(manualMinutes) || 0} onChange={(m) => setManualMinutes(m ? String(m) : '')} presets={[15, 30, 45, 60, 90, 120]} emptyText="How long?" className="h-7 w-32 text-xs" />
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7"
                    disabled={!(Number(manualMinutes) > 0)}
                    onClick={async () => {
                      const m = Number(manualMinutes);
                      const end = new Date();
                      await logTime({ taskId: draft.id, projectId: draft.projectId, start: new Date(end.getTime() - m * 60000).toISOString(), end: end.toISOString(), minutes: m, source: 'manual', note: '' });
                      setManualMinutes('');
                    }}
                  >
                    Log time
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      <DialogFooter className="shrink-0 flex-wrap justify-between">
        <div>
          {!isNew && (
            <Button
              variant="ghost"
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={() => void askDeleteTasks([draft.id], { after: onClose })}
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
        <div className="flex flex-wrap items-center justify-end gap-2">
          {minimal && isNew && <SavedIndicator status={autosave.status} />}
          {minimal && isNew && usedDraft && autosave.status === 'idle' && <span className="text-[0.8rem] text-muted-foreground">Your unsaved draft is back</span>}
          <span className="hidden text-[0.7rem] text-muted-foreground xl:inline">{modKey} + Enter to save{isNew ? ` · ${modKey} + Shift + Enter to add another` : ''}</span>
          {!isNew && (
            <Button variant="ghost" onClick={() => void duplicate()} title="Make a copy of this task">
              <Copy /> Duplicate
            </Button>
          )}
          {!isNew && (
            <Button variant="ghost" onClick={() => void handOver()} title="Save, then make an Excel or text file of this task with its subtasks and notes">
              <FileOutput /> Hand over
            </Button>
          )}
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          {isNew && (
            <Button variant="outline" className="hidden sm:inline-flex" onClick={() => void save(true)}>
              Create & add another
            </Button>
          )}
          <Button data-keys="mod Enter" onClick={() => void save()}>{isNew ? 'Create task' : 'Save changes'}</Button>
        </div>
      </DialogFooter>
    </DialogContent>
  );
}

/** What is set under "More details", so a collapsed section never hides something by surprise. */
function detailsSummary(t: Task): string {
  const bits: string[] = [];
  if (t.startDate) bits.push('start date');
  if (t.estimatedHours) bits.push(`${t.estimatedHours} h estimate`);
  if (t.reminderAt) bits.push('reminder');
  if (t.tags.length) bits.push(`${t.tags.length} tag${t.tags.length > 1 ? 's' : ''}`);
  if (t.dependencies.length) bits.push(`${t.dependencies.length} dependenc${t.dependencies.length > 1 ? 'ies' : 'y'}`);
  if (t.recurrence) bits.push('repeats');
  if (t.milestone) bits.push('milestone');
  if (t.attachments.length) bits.push(`${t.attachments.length} attachment${t.attachments.length > 1 ? 's' : ''}`);
  if (t.notes.trim()) bits.push('notes');
  if (t.raci && (t.raci.accountableId || t.raci.consulted?.length || t.raci.informed?.length)) bits.push('accountability');
  return bits.join(' · ');
}
