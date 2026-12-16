/**
 * Automatic backup to a folder the person chooses (File System Access API).
 *
 * The browser remembers the folder (its handle lives in a small IndexedDB store of its own, so
 * clearing Orbit's data in Settings never forgets it). After every change Orbit writes
 * `orbit-backup-YYYY-MM-DD.json` there (one file per day, overwritten during the day) and keeps
 * the 14 newest. Pick a OneDrive, Google Drive, Dropbox or iCloud Drive folder and the backups
 * also land in the cloud.
 *
 * Works in Chrome and Edge on a computer. Safari, Firefox and phones can't write to folders:
 * there Orbit nudges for a JSON download once a week instead (see `backupNudgeDue`).
 */
import { format } from 'date-fns';
import { useSyncExternalStore } from 'react';

/** The parts of the File System Access API Orbit uses (not in every TypeScript DOM lib yet). */
interface DirHandle {
  kind: 'directory';
  name: string;
  getFileHandle(name: string, o?: { create?: boolean }): Promise<{ createWritable(): Promise<{ write(d: string): Promise<void>; close(): Promise<void> }> }>;
  removeEntry(name: string): Promise<void>;
  values(): AsyncIterable<{ kind: string; name: string }>;
  queryPermission(o: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission(o: { mode: 'readwrite' }): Promise<PermissionState>;
}
type PickerWindow = Window & { showDirectoryPicker?: (o?: { id?: string; mode?: 'readwrite'; startIn?: string }) => Promise<DirHandle> };

const KEEP = 14;
const PREFIX = 'orbit-backup-';
const HANDLE_DB = 'orbit-backup-folder';
const LAST_KEY = 'orbit:folder-backup:savedAt';

export const folderBackupSupported = typeof window !== 'undefined' && typeof (window as PickerWindow).showDirectoryPicker === 'function' && window.isSecureContext !== false;

export type FolderState =
  | { status: 'unsupported' }
  | { status: 'off' }
  /** The browser forgot the permission (it does after a restart): one click on Allow resumes. */
  | { status: 'paused'; folder: string }
  | { status: 'on'; folder: string; savedAt: string | null }
  | { status: 'error'; folder: string; message: string };

let state: FolderState = folderBackupSupported ? { status: 'off' } : { status: 'unsupported' };
let handle: DirHandle | null = null;
const listeners = new Set<() => void>();
const setState = (s: FolderState) => {
  state = s;
  listeners.forEach((l) => l());
};

export function useFolderBackup(): FolderState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

/* ---------------------------------------------------------------- handle storage (IndexedDB) */

function idb<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(HANDLE_DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore('kv');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const req = run(open.result.transaction('kv', mode).objectStore('kv'));
      req.onsuccess = () => {
        resolve(req.result);
        open.result.close();
      };
      req.onerror = () => reject(req.error);
    };
  });
}

const savedAt = () => {
  try {
    return localStorage.getItem(LAST_KEY);
  } catch {
    return null;
  }
};

/** On start-up: find the remembered folder and see whether Orbit may still write to it. */
export async function initFolderBackup(): Promise<FolderState> {
  if (!folderBackupSupported) return state;
  try {
    handle = (await idb<DirHandle | undefined>('readonly', (s) => s.get('dir'))) ?? null;
  } catch {
    handle = null;
  }
  if (!handle) return state;
  const perm = await handle.queryPermission({ mode: 'readwrite' });
  setState(perm === 'granted' ? { status: 'on', folder: handle.name, savedAt: savedAt() } : { status: 'paused', folder: handle.name });
  return state;
}

/** Ask for a folder (needs a click). Writes the first backup straight away. */
export async function chooseBackupFolder(backup: () => Promise<unknown>): Promise<boolean> {
  const picker = (window as PickerWindow).showDirectoryPicker;
  if (!picker) return false;
  try {
    handle = await picker({ id: 'orbit-backup', mode: 'readwrite', startIn: 'documents' });
  } catch {
    return false; // cancelled
  }
  await idb('readwrite', (s) => s.put(handle, 'dir'));
  setState({ status: 'on', folder: handle.name, savedAt: savedAt() });
  await writeFolderBackup(backup);
  return true;
}

/** Give permission again after a browser restart (needs a click). */
export async function resumeFolderBackup(backup: () => Promise<unknown>): Promise<boolean> {
  if (!handle) return false;
  const perm = await handle.requestPermission({ mode: 'readwrite' });
  if (perm !== 'granted') return false;
  setState({ status: 'on', folder: handle.name, savedAt: savedAt() });
  await writeFolderBackup(backup);
  return true;
}

export async function stopFolderBackup(): Promise<void> {
  handle = null;
  await idb('readwrite', (s) => s.delete('dir')).catch(() => undefined);
  setState({ status: 'off' });
}

/** Write today's file and prune old ones. Does nothing unless a folder is set and allowed. */
export async function writeFolderBackup(backup: () => Promise<unknown>): Promise<boolean> {
  if (!handle || (state.status !== 'on' && state.status !== 'error')) return false;
  try {
    if ((await handle.queryPermission({ mode: 'readwrite' })) !== 'granted') {
      setState({ status: 'paused', folder: handle.name });
      return false;
    }
    const json = JSON.stringify(await backup(), null, 2);
    const file = await handle.getFileHandle(`${PREFIX}${format(new Date(), 'yyyy-MM-dd')}.json`, { create: true });
    const w = await file.createWritable();
    await w.write(json);
    await w.close();
    const now = new Date().toISOString();
    try {
      localStorage.setItem(LAST_KEY, now);
    } catch {
      /* the file is written; only the "last saved" label is lost */
    }
    setState({ status: 'on', folder: handle.name, savedAt: now });
    await prune(handle);
    return true;
  } catch (e) {
    setState({ status: 'error', folder: handle.name, message: e instanceof Error ? e.message : 'The folder could not be written.' });
    return false;
  }
}

async function prune(dir: DirHandle) {
  const names: string[] = [];
  for await (const entry of dir.values()) if (entry.kind === 'file' && /^orbit-backup-\d{4}-\d{2}-\d{2}\.json$/.test(entry.name)) names.push(entry.name);
  // Dated names sort by date; only Orbit's own daily files are ever removed.
  for (const name of names.sort().reverse().slice(KEEP)) await dir.removeEntry(name).catch(() => undefined);
}

/* ------------------------------------------------------------ weekly nudge for other browsers */

const DOWNLOAD_KEY = 'orbit:backup:downloadedAt';
const NUDGE_KEY = 'orbit:backup:nudgedAt';
const WEEK = 7 * 86400_000;

/** Call when a JSON backup is downloaded. */
export function noteBackupDownloaded() {
  try {
    localStorage.setItem(DOWNLOAD_KEY, new Date().toISOString());
  } catch {
    /* ignore */
  }
}

/**
 * True when there is no folder backup and no download for a week, and Orbit hasn't asked in the
 * last week. Marks the nudge as shown.
 */
export function backupNudgeDue(): boolean {
  if (state.status === 'on' || state.status === 'paused') return false;
  try {
    const last = Math.max(Date.parse(localStorage.getItem(DOWNLOAD_KEY) ?? '') || 0, Date.parse(localStorage.getItem(NUDGE_KEY) ?? '') || 0);
    if (Date.now() - last < WEEK) return false;
    // A brand-new install: wait a week before the first nudge.
    if (!last) {
      localStorage.setItem(NUDGE_KEY, new Date().toISOString());
      return false;
    }
    localStorage.setItem(NUDGE_KEY, new Date().toISOString());
    return true;
  } catch {
    return false;
  }
}
