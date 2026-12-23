/** Handover files: gather the records to export, and add an imported handover in one step with Undo. */
import { db } from './database';
import { normaliseProject, normaliseTask } from './repository';
import { isSafeFileUrl, sanitizeTaskAttachments } from '@/lib/attachments';
import { blobIdsIn, handoverFileName, handoverSheets, handoverText, packHandover, planHandover, planTotal, readHandover, type Collected, type HandoverData, type HandoverFile, type HandoverKind, type HandoverPlan, type HandoverTarget } from '@/lib/handover';
import { buildXlsx } from '@/lib/xlsx';
import { looksLikeZip, readXlsx } from '@/lib/xlsxRead';
import { downloadFile, nowISO } from '@/lib/utils';
import { getSettings } from '@/store/settings';
import { recordHistory } from '@/store/history';
import type { Goal, ID, Note, StoredBlob } from '@/types/models';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const MAX_FILE_BYTES = 150 * 1024 * 1024;

/** The stored pictures and files these records use, and their size. */
export async function handoverBlobs(c: Pick<HandoverData, 'goals' | 'projects' | 'tasks' | 'notes'>): Promise<{ blobs: StoredBlob[]; bytes: number }> {
  const blobs = (await db.blobs.bulkGet(blobIdsIn(c))).filter((b): b is StoredBlob => !!b);
  return { blobs, bytes: blobs.reduce((n, b) => n + b.size, 0) };
}

async function gather(kind: HandoverKind, c: Collected, notes: Note[]): Promise<HandoverData> {
  return packHandover(kind, { ...c, notes }, await db.people.toArray(), getSettings().ownerName, nowISO());
}

/** Save the Excel file: the one to read and to import. */
export async function exportHandoverExcel(kind: HandoverKind, c: Collected, notes: Note[], withFiles: boolean): Promise<string> {
  const data = await gather(kind, c, notes);
  if (withFiles) data.blobs = (await handoverBlobs(data)).blobs;
  const name = `${handoverFileName(data)}.xlsx`;
  downloadFile(name, new Blob([buildXlsx(handoverSheets(data))], { type: XLSX_MIME }));
  return name;
}

export async function makeHandoverText(kind: HandoverKind, c: Collected, notes: Note[]): Promise<{ name: string; text: string }> {
  const data = await gather(kind, c, notes);
  return { name: `${handoverFileName(data)}.txt`, text: handoverText(data) };
}

export async function readHandoverFile(file: File): Promise<HandoverFile> {
  if (file.size > MAX_FILE_BYTES) throw new Error('This file is too large to open.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!looksLikeZip(bytes)) throw new Error('This is not an .xlsx file. Handover files end in .xlsx.');
  return readHandover(await readXlsx(bytes), nowISO());
}

async function target(): Promise<HandoverTarget> {
  const [goals, projects, tasks, notes, people, blobIds] = await Promise.all([db.goals.toArray(), db.projects.toArray(), db.tasks.toArray(), db.notes.toArray(), db.people.toArray(), db.blobs.toCollection().primaryKeys()]);
  const { ownerName, meId, teamMode } = getSettings();
  return { goals, projects, tasks, notes, people, blobIds: new Set(blobIds), ownerName, meId, teamMode };
}

export async function previewHandover(d: HandoverData, putIn: ID | null): Promise<HandoverPlan> {
  return planHandover(d, await target(), nowISO(), putIn);
}

const TABLES = () => [db.goals, db.projects, db.tasks, db.notes, db.people, db.blobs];

/** Add a handover. Only adds: nothing that is already here changes, except a goal that gains its projects. */
export async function importHandover(d: HandoverData, putIn: ID | null): Promise<{ plan: HandoverPlan; undo: () => Promise<void> } | null> {
  // Planned again now, in case something changed while the preview was open.
  const plan = await previewHandover(d, putIn);
  if (!planTotal(plan)) return null;
  const projects = plan.projects.map((p) => normaliseProject(p));
  const tasks = plan.tasks.map((t) => normaliseTask(sanitizeTaskAttachments(t)));
  const blobs = plan.blobs.filter((b) => isSafeFileUrl(b.data));

  const linkGoals = async (add: boolean) => {
    for (const { goalId, projectIds } of plan.goalLinks) {
      const g: Goal | undefined = await db.goals.get(goalId);
      if (!g) continue;
      const rest = g.projectIds.filter((id) => !projectIds.includes(id));
      await db.goals.put({ ...g, projectIds: add ? [...rest, ...projectIds] : rest, updatedAt: nowISO() });
    }
  };
  const put = () =>
    db.transaction('rw', TABLES(), async () => {
      await db.blobs.bulkPut(blobs);
      await db.people.bulkPut(plan.people);
      await db.projects.bulkPut(projects);
      await db.tasks.bulkPut(tasks);
      await db.goals.bulkPut(plan.goals);
      await db.notes.bulkPut(plan.notes);
      await linkGoals(true);
    });
  const undo = () =>
    db.transaction('rw', TABLES(), async () => {
      await linkGoals(false);
      await db.notes.bulkDelete(plan.notes.map((x) => x.id));
      await db.goals.bulkDelete(plan.goals.map((x) => x.id));
      await db.tasks.bulkDelete(tasks.map((x) => x.id));
      await db.projects.bulkDelete(projects.map((x) => x.id));
      await db.people.bulkDelete(plan.people.map((x) => x.id));
      await db.blobs.bulkDelete(blobs.map((x) => x.id));
    });
  await put();
  recordHistory({ label: `import handover “${d.title}”`, undo, redo: put });
  return { plan, undo };
}
