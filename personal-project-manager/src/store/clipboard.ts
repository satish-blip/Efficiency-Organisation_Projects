/**
 * In-app clipboard for Ctrl/⌘ C and Ctrl/⌘ V on tasks and projects.
 *
 * Views register the currently selected or hovered task(s)/project via `setActiveSelection`.
 */
import { db } from '@/db/database';
import { copyProject, copyTasks } from '@/db/repository';

export type ClipboardSelection =
  | { kind: 'tasks'; ids: string[]; label?: string }
  | { kind: 'project'; id: string; label?: string };

let active: ClipboardSelection | null = null;
let copied: ClipboardSelection | null = null;

export function setActiveSelection(sel: ClipboardSelection | null): void {
  active = sel;
}

export function getActiveSelection(): ClipboardSelection | null {
  return active;
}

export function copyActiveItem(): { ok: boolean; message: string } {
  if (!active) return { ok: false, message: 'Select or hover a task or project first' };
  if (active.kind === 'tasks') {
    if (!active.ids.length) return { ok: false, message: 'No tasks selected' };
    copied = { kind: 'tasks', ids: [...active.ids], label: active.label };
    const n = active.ids.length;
    return { ok: true, message: n === 1 ? `Copied task${active.label ? ` “${active.label}”` : ''}` : `Copied ${n} tasks` };
  }
  copied = { kind: 'project', id: active.id, label: active.label };
  return { ok: true, message: `Copied project${active.label ? ` “${active.label}”` : ''}` };
}

export async function pasteClipboardItem(targetProjectId?: string | null): Promise<{ ok: boolean; message: string }> {
  if (!copied) return { ok: false, message: 'Nothing copied yet' };
  if (copied.kind === 'tasks') {
    const made = await copyTasks(copied.ids, { suffix: ' (copy)' });
    if (targetProjectId && made.length) {
      await db.tasks.bulkPut(made.map((t) => ({ ...t, projectId: targetProjectId })));
    }
    if (!made.length) return { ok: false, message: 'Original task no longer exists' };
    return {
      ok: true,
      message: made.length === 1 ? `Pasted “${made[0].title}”` : `Pasted ${made.length} tasks`,
    };
  }
  const orig = await db.projects.get(copied.id);
  if (!orig) return { ok: false, message: 'Original project no longer exists' };
  const created = await copyProject(orig.id, { name: `${orig.name} (copy)`, shiftDays: 0, includeDone: true });
  if (!created) return { ok: false, message: 'Could not paste project' };
  return { ok: true, message: `Pasted project “${created.name}”` };
}
