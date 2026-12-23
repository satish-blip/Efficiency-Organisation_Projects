/**
 * Deletes that can be undone exactly.
 *
 * A delete rarely touches one row: a project's tasks, goals, notes and logged time point at it. A
 * removal notes each row it drops and each field it changes elsewhere. Undo puts the rows back and
 * sets only those fields, so other edits made in the meantime are kept.
 */
import type { Table } from 'dexie';
import { db } from './database';
import { recordHistory, type HistoryEntry } from '@/store/history';
import { nowISO } from '@/lib/utils';
import type { ID } from '@/types/models';

type Row = { id: ID; updatedAt?: string };

export interface Removal {
  /** Delete these rows. */
  drop: <T extends Row>(table: Table<T, ID>, rows: T[]) => Promise<void>;
  /** Change fields of these rows (`change` returns the new values). */
  edit: <T extends Row>(table: Table<T, ID>, rows: T[], change: (row: T) => Partial<T>) => Promise<void>;
}

interface Dropped {
  table: string;
  rows: Row[];
}
interface Edited {
  table: string;
  id: ID;
  before: Record<string, unknown>;
}

/** A row put back counts as edited now, so a synced device takes it over the delete. */
const fresh = (row: Row): Row => ('updatedAt' in row ? { ...row, updatedAt: nowISO() } : row);

const byTableName = (list: Edited[]): Map<string, Edited[]> => {
  const out = new Map<string, Edited[]>();
  for (const e of list) {
    const group = out.get(e.table);
    if (group) group.push(e);
    else out.set(e.table, [e]);
  }
  return out;
};

/**
 * Run a delete in one transaction and record it for Ctrl+Z. `work` returns false when there was
 * nothing to delete. It runs again on Redo, so it must look its rows up itself.
 */
export async function removeWithUndo(label: string | (() => string), tables: Table[], work: (r: Removal) => Promise<boolean | void>): Promise<HistoryEntry | null> {
  let dropped: Dropped[] = [];
  let edited: Edited[] = [];
  const names = tables.map((t) => t.name);
  const run = () =>
    db.transaction('rw', names, async () => {
      dropped = [];
      edited = [];
      return work({
        drop: async (table, rows) => {
          if (!rows.length) return;
          dropped.push({ table: table.name, rows });
          await table.bulkDelete(rows.map((r) => r.id));
        },
        edit: async (table, rows, change) => {
          if (!rows.length) return;
          const next = rows.map((row) => {
            const patch = change(row) as Record<string, unknown>;
            const old = row as unknown as Record<string, unknown>;
            edited.push({ table: table.name, id: row.id, before: Object.fromEntries(Object.keys(patch).map((k) => [k, old[k]])) });
            return { ...row, ...patch };
          });
          await table.bulkPut(next as typeof rows);
        },
      });
    });
  if ((await run()) === false) return null;
  return recordHistory({
    label: typeof label === 'function' ? label() : label,
    undo: () =>
      db.transaction('rw', names, async () => {
        for (const d of dropped) await db.table(d.table).bulkPut(d.rows.map(fresh));
        const byTable = byTableName(edited);
        for (const [table, list] of byTable) {
          const rows = await db.table(table).bulkGet(list.map((e) => e.id));
          // Last change first, so a row changed twice ends up as it began.
          const back = new Map<ID, Record<string, unknown>>();
          for (let i = list.length - 1; i >= 0; i--) {
            const row = back.get(list[i].id) ?? rows[i];
            if (!row) continue;
            const next = { ...row, ...list[i].before };
            for (const k of Object.keys(list[i].before)) if (list[i].before[k] === undefined) delete next[k];
            back.set(list[i].id, next);
          }
          await db.table(table).bulkPut([...back.values()]);
        }
      }),
    redo: async () => {
      await run();
    },
  });
}

/** Delete one row that nothing else points at. */
export function deleteRow(table: Table<Row, ID>, id: ID, label: string): Promise<HistoryEntry | null> {
  return removeWithUndo(label, [table], async (r) => {
    const row = await table.get(id);
    if (!row) return false;
    await r.drop(table, [row]);
  });
}
