/**
 * In-memory Undo / Redo history stack (Ctrl/⌘ Z and Ctrl/⌘ Y / ⇧⌘Z).
 *
 * Records lightweight before/after callbacks per mutation so undo/redo stays fast even
 * with 20,000+ tasks.
 */
export interface HistoryEntry {
  label: string;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
}

const MAX_HISTORY = 30;
const past: HistoryEntry[] = [];
const future: HistoryEntry[] = [];
/** Entries undone at the moment, so a message's Undo button and Ctrl+Z never undo the same change twice. */
const undone = new WeakSet<HistoryEntry>();
let replaying = false;
/** Changes made inside `groupHistory`, waiting to become one entry. */
let group: HistoryEntry[] | null = null;

export function isReplayingHistory(): boolean {
  return replaying;
}

export function recordHistory(entry: HistoryEntry): HistoryEntry {
  if (replaying) return entry;
  if (group) {
    group.push(entry);
    return entry;
  }
  past.push(entry);
  if (past.length > MAX_HISTORY) past.shift();
  future.length = 0;
  return entry;
}

/** Make every change `work` records into one step: one Ctrl+Z puts all of it back. */
export async function groupHistory(label: string, work: () => Promise<unknown>): Promise<HistoryEntry | null> {
  // Already inside a group: this is part of that step.
  if (group || replaying) {
    await work();
    return null;
  }
  const parts: HistoryEntry[] = [];
  group = parts;
  try {
    await work();
  } finally {
    group = null;
    if (parts.length === 1) recordHistory(parts[0]);
    else if (parts.length)
      recordHistory({
        label,
        undo: async () => {
          for (const p of [...parts].reverse()) await p.undo();
        },
        redo: async () => {
          for (const p of parts) await p.redo();
        },
      });
  }
  return parts.length ? past.at(-1)! : null;
}

export function canUndo(): boolean {
  return past.length > 0;
}

export function canRedo(): boolean {
  return future.length > 0;
}

/** Undo or redo one entry and move it to the other list. If that fails, it goes back where it was. */
async function replay(from: HistoryEntry[], entry: HistoryEntry, dir: 'undo' | 'redo'): Promise<void> {
  const at = from.indexOf(entry);
  if (at >= 0) from.splice(at, 1);
  replaying = true;
  try {
    await entry[dir]();
    if (dir === 'undo') undone.add(entry);
    else undone.delete(entry);
    (dir === 'undo' ? future : past).push(entry);
  } catch (err) {
    if (at >= 0) from.splice(at, 0, entry);
    throw err;
  } finally {
    replaying = false;
  }
}

export async function undoLast(): Promise<string | null> {
  const entry = past.at(-1);
  if (!entry || replaying) return null;
  await replay(past, entry, 'undo');
  return entry.label;
}

export async function redoLast(): Promise<string | null> {
  const entry = future.at(-1);
  if (!entry || replaying) return null;
  await replay(future, entry, 'redo');
  return entry.label;
}

/** Undo one change, whatever came after it (the Undo button of its message). False when it was undone already. */
export async function undoEntry(entry: HistoryEntry): Promise<boolean> {
  if (undone.has(entry) || replaying) return false;
  await replay(past, entry, 'undo');
  return true;
}

/** Drop entries that can no longer be replayed, such as edits in a form that has closed. */
export function forgetHistory(entries: Iterable<HistoryEntry>): void {
  for (const entry of entries) {
    undone.add(entry);
    for (const list of [past, future]) {
      const at = list.indexOf(entry);
      if (at >= 0) list.splice(at, 1);
    }
  }
}

/** Forget every step. After a restore or a fresh start, undoing an old change would put back rows that no longer belong. */
export function clearHistory(): void {
  forgetHistory([...past, ...future]);
}
