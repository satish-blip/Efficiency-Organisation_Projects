/**
 * Deleting anything in Sundial goes through here: a warning first, then the delete, then a message
 * with Undo. Ctrl+Z (⌘Z on a Mac) and the message's Undo button bring everything back.
 */
import { useCallback, useEffect, useRef } from 'react';
import { db } from '@/db/database';
import { deleteGoal, deleteNote, deleteProject, deleteTasks } from '@/db/repository';
import { confirmDelete, type ConfirmQuestion } from '@/store/confirm';
import { forgetHistory, recordHistory, undoEntry, type HistoryEntry } from '@/store/history';
import { dismissToast, toast } from '@/store/toast';
import { modKey, pluralize, uid } from '@/lib/utils';
import type { ID } from '@/types/models';

export const UNDO_KEYS = modKey === '⌘' ? '⌘Z' : 'Ctrl+Z';

/** Long enough to read the message and reach for Undo. */
const UNDO_MS = 12_000;

/** The message each delete is showing, so it can go away with a form that closes. */
const messages = new WeakMap<HistoryEntry, string>();

export interface DeleteRequest extends ConfirmQuestion {
  /** Does the delete and returns its history entry, or null when there was nothing to delete. */
  run: () => Promise<HistoryEntry | null> | HistoryEntry | null;
  /** The message afterwards, such as "Goal deleted". */
  done: string;
  /** After the delete, such as closing the dialog it was in. */
  after?: () => void;
  /** After the message's Undo button. */
  onUndo?: () => void;
}

/** Warn, delete, and offer to undo. Resolves to true when it was deleted. */
export async function askDelete({ run, done, after, onUndo, ...question }: DeleteRequest): Promise<boolean> {
  if (!(await confirmDelete(question))) return false;
  const entry = await run();
  if (!entry) return false;
  after?.();
  const id = uid();
  messages.set(entry, id);
  toast(done, {
    id,
    description: `Press ${UNDO_KEYS} to bring it back`,
    duration: UNDO_MS,
    action: { label: 'Undo', onClick: () => void undoEntry(entry).then((ok) => ok && onUndo?.()) },
  });
  return true;
}

type Hooks = Pick<DeleteRequest, 'after' | 'onUndo'>;

const listed = (parts: string[]): string => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0] ?? '');
const counted = (pairs: [number, string][]): string => listed(pairs.filter(([n]) => n > 0).map(([n, word]) => pluralize(n, word)));

/** "Its 2 projects and 3 tasks are kept, without a goal." Empty when there is nothing to keep. */
const kept = (pairs: [number, string][], without: string): string | undefined => {
  const things = counted(pairs);
  if (!things) return undefined;
  // "Its project is kept", not "Its 1 project is kept".
  const one = pairs.reduce((n, [x]) => n + x, 0) === 1;
  return `Its ${one ? things.replace(/^1 /, '') : things} ${one ? 'is' : 'are'} kept, ${without}.`;
};

export async function askDeleteGoal(id: ID, hooks: Hooks = {}): Promise<boolean> {
  const goal = await db.goals.get(id);
  if (!goal) return false;
  const [tasks, notes] = await Promise.all([db.tasks.filter((t) => t.goalId === id).count(), db.notes.filter((n) => n.goalId === id || !!n.goalIds?.includes(id)).count()]);
  const projects = await db.projects.where('id').anyOf(goal.projectIds).count();
  return askDelete({
    title: `Delete the goal “${goal.title}”?`,
    detail: kept([[projects, 'project'], [tasks, 'task'], [notes, 'note']], 'without this goal'),
    run: () => deleteGoal(id),
    done: `Deleted the goal “${goal.title}”`,
    ...hooks,
  });
}

export async function askDeleteProject(id: ID, hooks: Hooks = {}): Promise<boolean> {
  const project = await db.projects.get(id);
  if (!project) return false;
  const [tasks, notes, subs] = await Promise.all([
    db.tasks.where('projectId').equals(id).count(),
    db.notes.filter((n) => n.projectId === id || !!n.projectIds?.includes(id)).count(),
    db.projects.filter((p) => p.parentProjectId === id).count(),
  ]);
  const what = project.parentProjectId ? 'sub-project' : 'project';
  return askDelete({
    title: `Delete the ${what} “${project.name}”?`,
    detail: kept([[subs, 'sub-project'], [tasks, 'task'], [notes, 'note']], `without this ${what}`),
    run: () => deleteProject(id),
    done: `Deleted the ${what} “${project.name}”`,
    ...hooks,
  });
}

export async function askDeleteNote(id: ID, hooks: Hooks = {}): Promise<boolean> {
  const note = await db.notes.get(id);
  if (!note) return false;
  const title = note.title || 'Untitled note';
  return askDelete({ title: `Delete the note “${title}”?`, detail: 'Everything written in it goes too.', run: () => deleteNote(id), done: `Deleted the note “${title}”`, ...hooks });
}

export async function askDeleteTasks(ids: ID[], hooks: Hooks = {}): Promise<boolean> {
  const tasks = (await db.tasks.bulkGet(ids)).filter((t) => !!t);
  if (!tasks.length) return false;
  const gone = new Set(tasks.map((t) => t.id));
  const [notes, waiting] = await Promise.all([
    db.notes.filter((n) => (!!n.taskId && gone.has(n.taskId)) || !!n.taskIds?.some((x) => gone.has(x))).count(),
    db.tasks.filter((t) => !gone.has(t.id) && t.dependencies.some((d) => gone.has(d))).count(),
  ]);
  const one = tasks.length === 1;
  const lines = [
    notes ? `${one ? 'Its' : 'Their'} ${notes === 1 ? 'note' : pluralize(notes, 'note')} ${notes === 1 ? 'is' : 'are'} kept.` : '',
    waiting ? `${pluralize(waiting, 'other task')} will no longer wait for ${one ? 'it' : 'them'}.` : '',
  ].filter(Boolean);
  return askDelete({
    title: one ? `Delete the task “${tasks[0].title}”?` : `Delete ${tasks.length} tasks?`,
    detail: lines.join(' ') || undefined,
    run: () => deleteTasks(ids),
    done: one ? `Deleted the task “${tasks[0].title}”` : `Deleted ${tasks.length} tasks`,
    ...hooks,
  });
}

/**
 * Deletes inside an open form (a subtask, an attachment, a routine block): nothing is stored until
 * the form is saved, so Undo works on the form, and only while it is open.
 */
export function useDraftDelete(): (request: ConfirmQuestion & { done: string; remove: () => void; restore: () => void }) => Promise<boolean> {
  const mine = useRef(new Set<HistoryEntry>());
  useEffect(() => {
    const entries = mine.current;
    return () => {
      forgetHistory(entries);
      for (const entry of entries) dismissToast(messages.get(entry) ?? '');
    };
  }, []);
  return useCallback(
    ({ remove, restore, ...request }) =>
      askDelete({
        ...request,
        run: () => {
          remove();
          const entry = recordHistory({ label: request.done.replace(/^\w/, (c) => c.toLowerCase()), undo: async () => restore(), redo: async () => remove() });
          mine.current.add(entry);
          return entry;
        },
      }),
    [],
  );
}
