/**
 * Automatic backup to a folder the person chooses (File System Access API).
 *
 * The browser remembers the folder (its handle lives in a small IndexedDB store of its own, so
 * clearing SS's data in Settings never forgets it). After every change SS writes
 * `orbit-backup-YYYY-MM-DD.json` there (one file per day, overwritten during the day) and keeps
 * the 14 newest. Restore points (taken before big changes, or with Snapshot now) are saved there too
 * as `orbit-restore-point-…json` (10 kept), and so is Team OS's data from this browser
 * (`teamos-backup-YYYY-MM-DD.json`), so every copy lives in one place. Pick a OneDrive, Google Drive, Dropbox or iCloud Drive folder and the backups
 * also land in the cloud.
 *
 * Works in Chrome and Edge on a computer. Safari, Firefox and phones can't write to folders:
 * there SS nudges for a JSON download once a week instead (see `backupNudgeDue`).
 */
import { format } from 'date-fns';
import { useSyncExternalStore } from 'react';

/** The parts of the File System Access API SS uses (not in every TypeScript DOM lib yet). */
interface DirHandle {
  kind: 'directory';
  name: string;
  getFileHandle(name: string, o?: { create?: boolean }): Promise<{ createWritable(): Promise<{ write(d: string): Promise<void>; close(): Promise<void> }>; getFile(): Promise<File> }>;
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

/* ------------------------------------------------------------------- how files are written */

/**
 * Set by the Sync Folder (lib/syncFolder). `suffix` keeps the daily files of several devices apart
 * in one folder; `seal` and `open` encrypt and decrypt when a passphrase is on. `seal` throws while
 * the passphrase is still missing, so nothing is ever written unencrypted by mistake.
 */
export interface FolderCodec {
  suffix: string;
  seal: ((text: string) => Promise<string>) | null;
  open: (parsed: unknown) => Promise<unknown>;
}
let codec: FolderCodec = { suffix: '', seal: null, open: async (x) => x };
export const setFolderCodec = (c: FolderCodec): void => {
  codec = c;
};

/** The parts of the folder the Sync Folder needs: its own small files, by name. */
export const syncFiles = {
  async list(): Promise<{ name: string; modified: number; bytes: number }[]> {
    if (!handle || (state.status !== 'on' && state.status !== 'error')) return [];
    const out: { name: string; modified: number; bytes: number }[] = [];
    for await (const entry of handle.values()) {
      if (entry.kind !== 'file' || !SYNC_NAME.test(entry.name)) continue;
      const f = await (await handle.getFileHandle(entry.name)).getFile();
      out.push({ name: entry.name, modified: f.lastModified, bytes: f.size });
    }
    return out;
  },
  async read(name: string): Promise<string> {
    if (!handle || !SYNC_NAME.test(name)) throw new Error('No folder');
    return (await (await handle.getFileHandle(name)).getFile()).text();
  },
  async write(name: string, text: string): Promise<void> {
    if (!handle || !SYNC_NAME.test(name)) throw new Error('No folder');
    await writeRaw(handle, name, text);
  },
};
const SYNC_NAME = /^orbit-sync-[a-z0-9-]{1,64}\.json$/;

/** Remember a small value beside the folder handle (used for the encryption key, which cannot be read back out). */
export const keepWithFolder = {
  get: <T,>(key: string): Promise<T | undefined> => idb<T | undefined>('readonly', (s) => s.get(key)),
  set: (key: string, value: unknown): Promise<unknown> => idb('readwrite', (s) => s.put(value, key)),
  remove: (key: string): Promise<unknown> => idb('readwrite', (s) => s.delete(key)),
};

const savedAt = () => {
  try {
    return localStorage.getItem(LAST_KEY);
  } catch {
    return null;
  }
};

/** On start-up: find the remembered folder and see whether SS may still write to it. */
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
export async function writeFolderBackup(backup: (() => Promise<unknown>) | unknown): Promise<boolean> {
  if (!handle || (state.status !== 'on' && state.status !== 'error')) return false;
  try {
    if ((await handle.queryPermission({ mode: 'readwrite' })) !== 'granted') {
      setState({ status: 'paused', folder: handle.name });
      return false;
    }
    const day = format(new Date(), 'yyyy-MM-dd');
    const data = typeof backup === 'function' ? await (backup as () => Promise<unknown>)() : backup;
    await writeFile(handle, `${PREFIX}${day}${codec.suffix}.json`, JSON.stringify(data, null, 2));
    // Team OS keeps its data in this browser too: its copy goes in the same folder.
    const teamos = readTeamOS();
    if (teamos) await writeFile(handle, `${TEAMOS_PREFIX}${day}${codec.suffix}.json`, teamos);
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

async function writeFile(dir: DirHandle, name: string, text: string) {
  await writeRaw(dir, name, codec.seal ? await codec.seal(text) : text);
}

async function writeRaw(dir: DirHandle, name: string, text: string) {
  const file = await dir.getFileHandle(name, { create: true });
  const w = await file.createWritable();
  await w.write(text);
  await w.close();
}

const TEAMOS_PREFIX = 'teamos-backup-';
const RESTORE_PREFIX = 'orbit-restore-point-';
/** This device's own files only: another device sharing the folder looks after its own. */
const patterns = (): [RegExp, number][] =>
  [...new Set(['', codec.suffix])].flatMap((suffix): [RegExp, number][] => [
    [new RegExp(`^orbit-backup-\\d{4}-\\d{2}-\\d{2}${suffix}\\.json$`), KEEP],
    [new RegExp(`^teamos-backup-\\d{4}-\\d{2}-\\d{2}${suffix}\\.json$`), KEEP],
    [new RegExp(`^orbit-restore-point-\\d{4}-\\d{2}-\\d{2}-\\d{4}${suffix}\\.json$`), 10],
  ]);

function readTeamOS(): string | null {
  try {
    const data = localStorage.getItem('teamos-lite-v1');
    return data ? JSON.stringify({ app: 'teamos-lite', savedAt: new Date().toISOString(), data: JSON.parse(data) }, null, 2) : null;
  } catch {
    return null;
  }
}

async function prune(dir: DirHandle) {
  const names: string[] = [];
  for await (const entry of dir.values()) if (entry.kind === 'file') names.push(entry.name);
  // Dated names sort by date; only SS's own files are ever removed.
  for (const [re, keep] of patterns()) for (const name of names.filter((n) => re.test(n)).sort().reverse().slice(keep)) await dir.removeEntry(name).catch(() => undefined);
}

/** A restore point also goes to the folder, so the list in Settings is the same on any computer. */
export async function writeFolderRestorePoint(backup: unknown): Promise<boolean> {
  if (!handle || state.status !== 'on') return false;
  try {
    await writeFile(handle, `${RESTORE_PREFIX}${format(new Date(), 'yyyy-MM-dd-HHmm')}${codec.suffix}.json`, JSON.stringify(backup, null, 2));
    await prune(handle);
    return true;
  } catch {
    return false;
  }
}

export interface FolderFile {
  name: string;
  kind: 'daily' | 'restore' | 'teamos';
  /** Local time the file stands for, from its name. */
  at: Date;
}

/** SS's and Team OS's files in the backup folder, newest first (empty when there is no folder). */
export async function listFolderFiles(): Promise<FolderFile[]> {
  if (!handle || state.status !== 'on') return [];
  const out: FolderFile[] = [];
  try {
    for await (const entry of handle.values()) {
      if (entry.kind !== 'file') continue;
      const m = /^(orbit-backup|teamos-backup|orbit-restore-point)-(\d{4})-(\d{2})-(\d{2})(?:-(\d{2})(\d{2}))?(?:-[a-z0-9]{8})?\.json$/.exec(entry.name);
      if (!m) continue;
      const at = new Date(+m[2], +m[3] - 1, +m[4], m[5] ? +m[5] : 23, m[6] ? +m[6] : 59);
      out.push({ name: entry.name, kind: m[1] === 'orbit-backup' ? 'daily' : m[1] === 'teamos-backup' ? 'teamos' : 'restore', at });
    }
  } catch {
    return [];
  }
  return out.sort((a, b) => b.at.getTime() - a.at.getTime());
}

export async function readFolderFile(name: string): Promise<unknown> {
  if (!handle) return null;
  const file = await (await handle.getFileHandle(name)).getFile();
  return codec.open(JSON.parse(await file.text()));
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
 * True when there is no folder backup and no download for a week, and SS hasn't asked in the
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
