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
let replaying = false;

export function isReplayingHistory(): boolean {
  return replaying;
}

export function recordHistory(entry: HistoryEntry): void {
  if (replaying) return;
  past.push(entry);
  if (past.length > MAX_HISTORY) past.shift();
  future.length = 0;
}

export function canUndo(): boolean {
  return past.length > 0;
}

export function canRedo(): boolean {
  return future.length > 0;
}

export async function undoLast(): Promise<string | null> {
  const entry = past.pop();
  if (!entry) return null;
  replaying = true;
  try {
    await entry.undo();
    future.push(entry);
    return entry.label;
  } finally {
    replaying = false;
  }
}

export async function redoLast(): Promise<string | null> {
  const entry = future.pop();
  if (!entry) return null;
  replaying = true;
  try {
    await entry.redo();
    past.push(entry);
    return entry.label;
  } finally {
    replaying = false;
  }
}
