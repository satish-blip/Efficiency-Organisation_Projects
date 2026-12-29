/**
 * Sync Folder: keep Sundial in step on several devices through a folder they already share
 * (iCloud Drive, Google Drive, OneDrive, Dropbox). No account and no server.
 *
 * Every device writes one file of its own, `orbit-sync-<device>.json`, and only reads the others',
 * so two devices never write the same file and a cloud app never has a conflict to solve. When
 * another device's file is newer (checked on start and whenever the window comes back), the
 * differences are shown first; Smart Merge (lib/merge) applies them after saving a restore point.
 *
 * In Chrome and Edge the folder is the backup folder (lib/folderBackup). In the Mac and Windows app
 * it is a folder of its own, reached through the Rust side. With a passphrase, every file written
 * to the folder is encrypted (lib/cryptoBox).
 */
import { format } from 'date-fns';
import { afterBackup, exportBackup, importBackup, writeSnapshot } from '@/db/backup';
import { db, getMeta, setMeta, usingMemoryFallback } from '@/db/database';
import { newTask } from '@/db/repository';
import { createStore, useStore } from '@/store/createStore';
import { getSettings, updateSettings } from '@/store/settings';
import { toast } from '@/store/toast';
import type { BackupFile, StoredBlob, Task } from '@/types/models';
import type { ExternalEvent } from '@/types/external';
import { sanitizeTaskAttachments } from './attachments';
import { cryptoAvailable, isSealedFile, MIN_PASSPHRASE, openSealed, passphraseKey, sealText, WrongPassphrase } from './cryptoBox';
import { MAX_CUSTOM_ROUTINES, sanitizeCustomRoutine } from './customRoutines';
import { desktopOS, isDesktop, nativeSync, writeBeforeSyncBackup } from './desktop';
import { chooseBackupFolder, folderBackupSupported, keepWithFolder, resumeFolderBackup, setFolderCodec, syncFiles, writeFolderBackup, writeFolderRestorePoint } from './folderBackup';
import { emptySyncState, fingerprint, isSyncFile, planMerge, planSize, planSummary, stampsOf, stateAfterMerge, trackChanges, type MergePlan, type SyncFile, type SyncState } from './merge';
import { mergeCheckins } from './preferences';
import type { CustomRoutine } from './routines';
import { nowISO, pluralize } from './utils';

const CONFIG_KEY = 'orbit:sync';
const STATE_KEY = 'sync-state';
const SECRET_KEY = 'sync-key';

interface Config {
  on: boolean;
  encrypted: boolean;
  deviceId: string;
  deviceName: string;
  /** Per other device: the newest file already dealt with. */
  seen: Record<string, string>;
}

export interface PendingMerge {
  file: SyncFile;
  plan: MergePlan;
  /** This device still holds the sample workspace: offer to take the other device's data instead. */
  sampleHere: boolean;
  records: number;
}

export interface SyncView extends Config {
  /** Set on desktop: the folder's path. */
  folder: string | null;
  /** A passphrase is needed before files can be read or written. */
  locked: boolean;
  error: string | null;
  savedAt: string | null;
  pending: PendingMerge | null;
  dialog: 'review' | 'passphrase' | null;
}

/** Chrome, Edge and the desktop apps. Elsewhere a page cannot reach a folder. */
export const syncSupported = isDesktop || folderBackupSupported;

function defaultName(): string {
  if (isDesktop) return desktopOS === 'mac' ? 'Mac app' : desktopOS === 'windows' ? 'Windows app' : 'Desktop app';
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const browser = /Edg\//.test(ua) ? 'Edge' : 'Chrome';
  const os = /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /CrOS/.test(ua) ? 'Chromebook' : /Linux/.test(ua) ? 'Linux' : '';
  return os ? `${browser} on ${os}` : browser;
}

const newDeviceId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');

function loadConfig(): Config {
  const fresh: Config = { on: false, encrypted: false, deviceId: newDeviceId(), deviceName: defaultName(), seen: {} };
  try {
    const saved = JSON.parse(localStorage.getItem(CONFIG_KEY) ?? 'null') as Partial<Config> | null;
    return saved && /^[a-z0-9]{8}$/.test(saved.deviceId ?? '') ? { ...fresh, ...saved } : fresh;
  } catch {
    return fresh;
  }
}

export const syncStore = createStore<SyncView>({ ...loadConfig(), folder: null, locked: false, error: null, savedAt: null, pending: null, dialog: null }, ({ on, encrypted, deviceId, deviceName, seen }) => {
  try {
    localStorage.setItem(CONFIG_KEY, JSON.stringify({ on, encrypted, deviceId, deviceName, seen } satisfies Config));
  } catch {
    /* storage blocked: sync works for this session */
  }
});
export const useSync = <S,>(selector: (s: SyncView) => S): S => useStore(syncStore, selector);

const files = isDesktop ? nativeSync : syncFiles;
let secret: CryptoKey | null = null;

const seal = async (text: string, savedAt: string): Promise<string> => {
  if (!syncStore.get().encrypted) return text;
  if (!secret) throw new Error('Enter the sync passphrase in Settings first.');
  return JSON.stringify(await sealText(text, secret, savedAt));
};

/** Backups and restore points in the same folder follow the same rules as the sync file. */
function applyCodec(): void {
  const { on, encrypted, deviceId } = syncStore.get();
  setFolderCodec({
    suffix: on ? `-${deviceId}` : '',
    seal: on && encrypted ? (text) => seal(text, nowISO()) : null,
    open: async (x) => {
      if (!isSealedFile(x)) return x;
      if (!secret) throw new WrongPassphrase();
      return JSON.parse(await openSealed(x, secret)) as unknown;
    },
  });
}

/** Read a file the person chose by hand: a plain backup, a sync file, or an encrypted one of either. */
export async function openBackupJson(x: unknown): Promise<unknown> {
  let parsed = x;
  if (isSealedFile(parsed)) {
    if (!secret) throw new Error('This file is encrypted. Turn on the Sync Folder with its passphrase in Settings, then try again.');
    parsed = JSON.parse(await openSealed(parsed, secret)) as unknown;
  }
  return isSyncFile(parsed) ? parsed.backup : parsed;
}

/* One thing at a time: tracking, writing and merging all read and write the same remembered state.
   Across tabs too, where the browser can do that. */
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(run: () => Promise<T>): Promise<T> {
  const alone = (): Promise<T> => (navigator.locks ? (navigator.locks.request('orbit-sync', run) as Promise<T>) : run());
  const next = queue.then(alone, alone);
  queue = next.catch(() => undefined);
  return next;
}

const loadState = async (): Promise<SyncState> => (await getMeta<SyncState>(STATE_KEY)) ?? emptySyncState();
const say = (e: unknown): string => (e instanceof Error ? e.message : typeof e === 'string' ? e : 'The sync folder could not be used.');

/** Bring the remembered state up to date with the workspace. */
async function track(backup: BackupFile): Promise<SyncState> {
  const state = trackChanges(await loadState(), backup, nowISO());
  await setMeta(STATE_KEY, state);
  return state;
}

/* ------------------------------------------------------------------------------- Writing */

let lastWritten = '';

async function publishNow(backup: BackupFile, force: boolean): Promise<void> {
  const s = syncStore.get();
  // Sample data is never shared, and never remembered: clearing it must not look like deleting work.
  if (!s.on || getSettings().sampleData) return;
  const state = await track(backup);
  const content = { ...backup, exportedAt: '' };
  const mark = fingerprint(JSON.stringify([content, state.tombstones, s.deviceName, s.encrypted]));
  if (!force && mark === lastWritten) return;
  if (s.encrypted && !secret) return;
  const savedAt = nowISO();
  const file: SyncFile = { app: 'orbit', kind: 'sync', format: 1, deviceId: s.deviceId, deviceName: s.deviceName, savedAt, sampleData: false, stamps: stampsOf(state), tombstones: state.tombstones, backup };
  try {
    await files.write(`orbit-sync-${s.deviceId}.json`, await seal(JSON.stringify(file), savedAt));
    lastWritten = mark;
    syncStore.set({ savedAt, error: null });
  } catch (e) {
    syncStore.set({ error: say(e) });
  }
}

/** Always from a fresh copy: one taken before a merge would make the merged records look deleted. */
const publish = (force = false) => inTurn(async () => publishNow(await exportBackup(), force));

/* ------------------------------------------------------------------------------- Reading */

/** Files already read, by name, so an unchanged one is not opened again. */
const readBefore = new Map<string, string>();
/** "Not now": not offered again until the window is opened anew or the other device saves again. */
const putOff = new Set<string>();

async function readPeer(name: string): Promise<SyncFile | 'locked' | null> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(await files.read(name));
  } catch {
    return null; // still being downloaded by the cloud app: tried again next time
  }
  if (isSealedFile(parsed)) {
    if (!secret) return 'locked';
    try {
      parsed = JSON.parse(await openSealed(parsed, secret)) as unknown;
    } catch {
      return 'locked';
    }
  }
  return isSyncFile(parsed) && !parsed.sampleData ? parsed : null;
}

/** Look for newer files from other devices. Returns what a click on "Check now" should say. */
export function checkSync(byHand = false): Promise<'found' | 'none' | 'locked' | 'error' | 'off'> {
  return inTurn(async () => {
    const s = syncStore.get();
    if (!s.on) return 'off';
    if (s.pending && !byHand) return 'found';
    if (byHand) putOff.clear();
    let locked = s.encrypted && !secret;
    const found: SyncFile[] = [];
    try {
      for (const f of await files.list()) {
        if (f.name === `orbit-sync-${s.deviceId}.json`) continue;
        const version = `${f.modified}:${f.bytes}`;
        if (!byHand && readBefore.get(f.name) === version) continue;
        const peer = await readPeer(f.name);
        if (peer === 'locked') locked = true;
        if (!peer || peer === 'locked') continue;
        if (peer.deviceId === s.deviceId || putOff.has(`${peer.deviceId}:${peer.savedAt}`)) continue;
        if (!byHand && peer.savedAt <= (s.seen[peer.deviceId] ?? '')) {
          readBefore.set(f.name, version);
          continue;
        }
        found.push(peer);
      }
      syncStore.set({ error: null });
    } catch (e) {
      syncStore.set({ error: say(e) });
      return 'error';
    }
    syncStore.set({ locked });
    if (!found.length) return locked ? 'locked' : 'none';

    const backup = await exportBackup();
    const sampleHere = getSettings().sampleData;
    const state = sampleHere ? emptySyncState() : await track(backup);
    for (const file of found.sort((a, b) => b.savedAt.localeCompare(a.savedAt))) {
      const plan = planMerge(backup, state, file);
      if (!planSize(plan)) {
        markSeen(file);
        continue;
      }
      syncStore.set({ pending: { file, plan, sampleHere, records: Object.keys(state.rows).length } });
      return 'found';
    }
    syncStore.set({ pending: null });
    return locked ? 'locked' : 'none';
  });
}

const markSeen = (file: SyncFile) => syncStore.set((s) => ({ seen: { ...s.seen, [file.deviceId]: file.savedAt } }));

export const openSync = (dialog: SyncView['dialog'] = 'review') => syncStore.set({ dialog });

let announced = '';
/** Check quietly, and say so once when there is something to look at. */
async function checkAndAnnounce(): Promise<void> {
  const result = await checkSync();
  const { pending, dialog } = syncStore.get();
  if (result === 'locked' && announced !== 'locked') {
    announced = 'locked';
    toast('Sync is waiting for your passphrase', { duration: 0, action: { label: 'Enter it', onClick: () => openSync('passphrase') } });
  } else if (result === 'found' && pending && !dialog && announced !== pending.file.savedAt) {
    announced = pending.file.savedAt;
    toast(`Newer changes from ${pending.file.deviceName}`, { description: planSummary(pending.plan), duration: 0, action: { label: 'Review', onClick: () => openSync() } });
  }
}

export function postponeMerge(): void {
  const { pending } = syncStore.get();
  if (pending) putOff.add(`${pending.file.deviceId}:${pending.file.savedAt}`);
  syncStore.set({ pending: null, dialog: null });
}

/* ------------------------------------------------------------------------------- Merging */

/** Nothing is merged unless a copy of the current data was saved somewhere first. */
async function restorePoint(backup: BackupFile): Promise<void> {
  const json = JSON.stringify(backup);
  const saved = [await writeBeforeSyncBackup(json), (await writeSnapshot(true, { backup, json })) !== null];
  if (!saved.some(Boolean) && !(await writeFolderRestorePoint(backup))) throw new Error('A restore point could not be saved, so nothing was changed.');
}

const blobIds = (row: unknown): string[] => Array.from(JSON.stringify(row).matchAll(/orbit-blob:\/\/([a-z0-9-]+)/gi), (m) => m[1]);

/** Apply the reviewed changes. Returns a function that puts everything back. */
export function applyMerge(withDeletions: boolean): Promise<void> {
  return inTurn(async () => {
    const { pending } = syncStore.get();
    if (!pending) return;
    const { file } = pending;
    const backup = await exportBackup();
    const state = await track(backup);
    // Planned again from what is here now: an edit made while the preview was open is newer, and stays.
    const plan = planMerge(backup, state, file);
    await restorePoint(backup);

    const changes = [...plan.added, ...plan.updated];
    const deleted = withDeletions ? plan.deleted : [];
    const settings = getSettings();
    const projects = new Set(backup.projects.map((p) => p.id));
    for (const x of plan.added) if (x.collection === 'projects') projects.add(x.row.id);
    for (const x of deleted) if (x.collection === 'projects') projects.delete(x.row.id);

    const undo: { table: string; put: unknown[]; remove: string[] }[] = [];
    const record = (table: string, put: unknown[], remove: string[] = []) => undo.push({ table, put, remove });
    const routines = new Map<string, CustomRoutine>(settings.customRoutines.map((r) => [r.id, r]));
    const favorites = new Set(settings.wisdomFavorites);
    const tables = ['projects', 'tasks', 'goals', 'notes', 'timeEntries', 'savedViews', 'people', 'teamUnits', 'reportingLines', 'feedback', 'meetings', 'meals', 'activities', 'foods', 'externalCalendars', 'externalEvents', 'flows', 'keyring', 'logins', 'finance', 'blobs'];
    await db.transaction('rw', tables.map((t) => db.table(t)), async () => {
      for (const x of changes) {
        if (x.collection === 'customRoutines') {
          const r = sanitizeCustomRoutine(x.row);
          if (r && (routines.has(r.id) || routines.size < MAX_CUSTOM_ROUTINES)) routines.set(r.id, r);
          continue;
        }
        if (x.collection === 'wisdomFavorites') {
          favorites.add(x.row.id);
          continue;
        }
        let row: unknown = x.row;
        if (x.collection === 'tasks') {
          const t = sanitizeTaskAttachments(newTask(x.row as unknown as Task));
          // Its project was deleted on this device: keep the task, without a project.
          row = t.projectId && !projects.has(t.projectId) ? { ...t, projectId: null } : t;
        }
        await db.table(x.collection).put(row);
        record(x.collection, x.local ? [x.local] : [], x.local ? [] : [x.row.id]);
        if (x.collection === 'externalCalendars') {
          // A calendar's events have no history of their own: they come with the calendar.
          const before = await db.externalEvents.where('calendarId').equals(x.row.id).toArray();
          const after = (file.backup.externalEvents ?? []).filter((e): e is ExternalEvent => e?.calendarId === x.row.id && typeof e.id === 'string');
          await db.externalEvents.bulkDelete(before.map((e) => e.id));
          await db.externalEvents.bulkPut(after);
          record('externalEvents', before, after.map((e) => e.id));
        }
      }
      for (const x of deleted) {
        if (x.collection === 'customRoutines') routines.delete(x.row.id);
        else if (x.collection === 'wisdomFavorites') favorites.delete(x.row.id);
        else {
          await db.table(x.collection).delete(x.row.id);
          record(x.collection, [x.row]);
          if (x.collection === 'externalCalendars') {
            const before = await db.externalEvents.where('calendarId').equals(x.row.id).toArray();
            await db.externalEvents.bulkDelete(before.map((e) => e.id));
            record('externalEvents', before);
          }
        }
      }
      // Pictures and attachments the merged records point to.
      const wanted = new Set(changes.flatMap((x) => blobIds(x.row)));
      if (wanted.size) {
        const have = new Set(await db.blobs.toCollection().primaryKeys());
        const missing = (file.backup.blobs ?? []).filter((b): b is StoredBlob => wanted.has(b?.id) && !have.has(b.id));
        await db.blobs.bulkPut(missing);
      }
    });

    const before = { customRoutines: settings.customRoutines, wisdomFavorites: settings.wisdomFavorites, routineCheckins: settings.routineCheckins };
    updateSettings({ customRoutines: [...routines.values()], wisdomFavorites: [...favorites], routineCheckins: mergeCheckins(settings.routineCheckins, plan.checkins) });
    await setMeta(STATE_KEY, stateAfterMerge(state, plan, withDeletions));
    markSeen(file);
    syncStore.set({ pending: null, dialog: null });
    await publishNow(await exportBackup(), true);

    toast(`Merged changes from ${file.deviceName}`, {
      description: `${pluralize(changes.length + deleted.length, 'record')} updated. A restore point from before is in Settings.`,
      tone: 'success',
      duration: 12_000,
      action: {
        label: 'Undo',
        onClick: () =>
          void inTurn(async () => {
            await db.transaction('rw', [...new Set(undo.map((u) => u.table))].map((t) => db.table(t)), async () => {
              for (const u of undo) {
                if (u.remove.length) await db.table(u.table).bulkDelete(u.remove);
                if (u.put.length) await db.table(u.table).bulkPut(u.put);
              }
            });
            updateSettings(before);
            // The earlier state too, so records that came and went are not taken for deletions.
            await setMeta(STATE_KEY, state);
            await publishNow(await exportBackup(), true);
            toast('Merge undone', { tone: 'success' });
          }).catch((e: unknown) => toast('Could not undo the merge', { description: say(e), tone: 'error' })),
      },
    });
  }).then(() => checkAndAnnounce());
}

/** Take the other device's workspace as it is, in place of the sample data here. */
export function takeOtherDevice(): Promise<void> {
  return inTurn(async () => {
    const { pending } = syncStore.get();
    if (!pending) return;
    const { file } = pending;
    const before = await exportBackup();
    await restorePoint(before);
    await importBackup(file.backup, 'replace');
    updateSettings({ sampleData: false, seeded: true });
    const state = trackChanges(emptySyncState(), await exportBackup(), nowISO());
    for (const [key, at] of Object.entries(file.stamps)) if (state.rows[key]?.hash) state.rows[key].at = at;
    await setMeta(STATE_KEY, { ...state, tombstones: file.tombstones });
    markSeen(file);
    syncStore.set({ pending: null, dialog: null });
    await publishNow(await exportBackup(), true);
    toast(`This device now has the data from ${file.deviceName}`, {
      tone: 'success',
      duration: 12_000,
      action: {
        label: 'Undo',
        onClick: () =>
          void inTurn(async () => {
            await importBackup(before, 'replace');
            await setMeta(STATE_KEY, emptySyncState());
            updateSettings({ sampleData: true });
          }),
      },
    });
  });
}

/* ------------------------------------------------------------------------- Turning it on */

/** Turn sync on (needs a click: it may open a folder picker). False when cancelled. */
export async function turnOnSync(folderReady: boolean): Promise<boolean> {
  if (isDesktop) {
    const picked = await nativeSync.choose();
    if (!picked) return false;
    syncStore.set({ folder: picked });
  } else if (!folderReady && !(await resumeFolderBackup(exportBackup)) && !(await chooseBackupFolder(exportBackup))) return false;
  syncStore.set({ on: true, error: null });
  applyCodec();
  readBefore.clear();
  lastWritten = '';
  const result = await checkSync(true);
  if (result === 'found') openSync();
  else if (result === 'locked') openSync('passphrase');
  await publish(true);
  return true;
}

/** The backup folder was changed, or allowed again after a browser restart. */
export async function syncFolderReady(): Promise<void> {
  if (!syncStore.get().on) return;
  readBefore.clear();
  lastWritten = '';
  await checkAndAnnounce();
  await publish(true);
}

/** Check because the person asked to. */
export async function checkNow(): Promise<void> {
  const result = await checkSync(true);
  await publish();
  if (result === 'found') openSync();
  else if (result === 'locked') openSync('passphrase');
  else if (result === 'none') toast('Everything is in step', { tone: 'success' });
  else if (result === 'error') toast('The sync folder could not be read', { description: syncStore.get().error ?? undefined, tone: 'error' });
}

export async function turnOffSync(): Promise<void> {
  if (isDesktop) await nativeSync.forget().catch(() => undefined);
  await keepWithFolder.remove(SECRET_KEY).catch(() => undefined);
  secret = null;
  syncStore.set({ on: false, encrypted: false, locked: false, error: null, pending: null, dialog: null, folder: null, savedAt: null, seen: {} });
  await setMeta(STATE_KEY, emptySyncState());
  readBefore.clear();
  applyCodec();
}

export function renameDevice(name: string): void {
  syncStore.set({ deviceName: name.replace(/\s+/g, ' ').trimStart().slice(0, 40) });
}

/** Treat the sample workspace as real data and share it. */
export async function shareSampleData(): Promise<void> {
  updateSettings({ sampleData: false });
  await publish(true);
}

/** Set or enter the passphrase. Checked against encrypted files already in the folder. */
export async function setPassphrase(text: string): Promise<void> {
  if (!cryptoAvailable()) throw new Error('This browser cannot encrypt files here.');
  if (text.length < MIN_PASSPHRASE) throw new Error(`Use at least ${MIN_PASSPHRASE} characters.`);
  const key = await passphraseKey(text);
  const own = `orbit-sync-${syncStore.get().deviceId}.json`;
  // Other devices' files first: this device's own may still be sealed with an older passphrase.
  for (const f of (await files.list()).sort((a, b) => Number(a.name === own) - Number(b.name === own))) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(await files.read(f.name));
    } catch {
      continue;
    }
    if (!isSealedFile(parsed)) continue;
    try {
      await openSealed(parsed, key);
    } catch (e) {
      throw e instanceof WrongPassphrase ? new Error('That is not the passphrase used for the files already in this folder.') : e;
    }
    break;
  }
  secret = key;
  // Browsers can keep the key itself, locked so it can only be used. The desktop app asks once per
  // start instead, because its web view would ask for the login keychain.
  if (!isDesktop) await keepWithFolder.set(SECRET_KEY, key).catch(() => undefined);
  syncStore.set({ encrypted: true, locked: false, dialog: null });
  announced = '';
  applyCodec();
  readBefore.clear();
  if (!isDesktop) await writeFolderBackup(exportBackup);
  await publish(true);
  await checkAndAnnounce();
}

export async function removePassphrase(): Promise<void> {
  // The key stays in memory until Sundial closes: other devices may still write encrypted files.
  await keepWithFolder.remove(SECRET_KEY).catch(() => undefined);
  syncStore.set({ encrypted: false, locked: false });
  applyCodec();
  if (!isDesktop) await writeFolderBackup(exportBackup);
  await publish(true);
}

/** On start, once the backup folder is known: remember the key, look for changes, and keep looking. */
export async function initSync(): Promise<void> {
  if (!syncSupported || usingMemoryFallback) return;
  if (!isDesktop && syncStore.get().encrypted) secret = (await keepWithFolder.get<CryptoKey>(SECRET_KEY).catch(() => undefined)) ?? null;
  if (isDesktop) syncStore.set({ folder: await nativeSync.folder().catch(() => null) });
  applyCodec();
  afterBackup.add(() => publish());
  if (syncStore.get().on) {
    await checkAndAnnounce();
    await publish();
  }
  let last = Date.now();
  const onFocus = () => {
    if (document.visibilityState !== 'visible' || !syncStore.get().on || Date.now() - last < 15_000) return;
    last = Date.now();
    void checkAndAnnounce();
  };
  window.addEventListener('focus', onFocus);
  document.addEventListener('visibilitychange', onFocus);
}

export const syncedLabel = (iso: string): string => format(new Date(iso), 'd MMM, HH:mm');
