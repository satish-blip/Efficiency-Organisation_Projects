import Dexie, { type Table } from 'dexie';
import type { FlowDiagram } from '@/types/flow';
import { ACTUARIAL_TEMPLATES } from '@/templates/actuarialTemplates';

class ActuarialFlowStudioDB extends Dexie {
  diagrams!: Table<FlowDiagram, string>;

  constructor() {
    super('ActuarialFlowStudioDB');
    this.version(1).stores({
      diagrams: 'id, name, domain, updatedAt',
    });
  }
}

export const db = new ActuarialFlowStudioDB();

export async function loadAllDiagrams(): Promise<FlowDiagram[]> {
  try {
    const existing = await db.diagrams.orderBy('updatedAt').reverse().toArray();
    if (existing.length > 0) return existing;
    const seeded = ACTUARIAL_TEMPLATES.map((tpl) => structuredClone(tpl));
    await db.diagrams.bulkPut(seeded);
    return seeded;
  } catch {
    return ACTUARIAL_TEMPLATES.map((tpl) => structuredClone(tpl));
  }
}

export async function saveDiagramToDb(diagram: FlowDiagram): Promise<void> {
  try {
    await db.diagrams.put(structuredClone(diagram));
  } catch {
    // Ignore IndexedDB quota/privacy-mode errors gracefully
  }
}

export async function deleteDiagramFromDb(id: string): Promise<void> {
  try {
    await db.diagrams.delete(id);
  } catch {
    // Ignore
  }
}
