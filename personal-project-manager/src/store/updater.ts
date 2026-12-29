/** Shared state for seamless app updates (Desktop signed updater, Web/PWA SW, Standalone HTML). */
import { createStore, useStore } from './createStore';
import {
  cancelNativeUpdate,
  checkForUpdate,
  getUpdateProgress,
  installNativeUpdate,
  isDesktop,
  writePreUpdateBackup,
  type DesktopUpdateInfo,
  type LegacyAppInfo,
  type UpdateProgress,
} from '@/lib/desktop';
import { exportBackup, writeSnapshot } from '@/db/backup';

declare const __STANDALONE__: boolean;

export type UpdaterStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'up-to-date'
  | 'backing-up'
  | 'downloading'
  | 'installing'
  | 'error';

export interface UpdaterState {
  status: UpdaterStatus;
  update: DesktopUpdateInfo | null;
  progress: UpdateProgress | null;
  downloadStartedAt: number | null;
  error: string | null;
  dialogOpen: boolean;
  checkedAt: string | null;
  legacyApp: LegacyAppInfo | null;
  pwaNeedRefresh: boolean;
  pwaApply: (() => Promise<void>) | null;
  pwaCheck: (() => Promise<'up-to-date' | 'available' | 'unsupported'>) | null;
}

export const updaterStore = createStore<UpdaterState>({
  status: 'idle',
  update: null,
  progress: null,
  downloadStartedAt: null,
  error: null,
  dialogOpen: false,
  checkedAt: null,
  legacyApp: null,
  pwaNeedRefresh: false,
  pwaApply: null,
  pwaCheck: null,
});

export function useUpdater<S>(selector: (s: UpdaterState) => S): S {
  return useStore(updaterStore, selector);
}

let activePoll: ReturnType<typeof setInterval> | null = null;

function stopPoll(): void {
  if (activePoll) {
    clearInterval(activePoll);
    activePoll = null;
  }
}

export function openUpdateDialog(): void {
  updaterStore.set({ dialogOpen: true });
}

export async function cancelUpdate(): Promise<void> {
  const s = updaterStore.get();
  if (s.status === 'installing') return;
  stopPoll();
  if (isDesktop && s.status === 'downloading') {
    await cancelNativeUpdate().catch(() => false);
  }
  updaterStore.set({
    status: s.update ? 'available' : 'idle',
    progress: null,
    downloadStartedAt: null,
    error: null,
    dialogOpen: false,
  });
}

export function closeUpdateDialog(): void {
  const s = updaterStore.get();
  if (s.status === 'installing') return;
  if (s.status === 'backing-up' || s.status === 'downloading') {
    void cancelUpdate();
    return;
  }
  updaterStore.set({ dialogOpen: false });
}

/** Nothing could be reached. A check in the background stays quiet; one the user asked for says why. */
function checkFailed(e: unknown, interactive: boolean): undefined {
  if (interactive) updaterStore.set({ status: 'error', error: e instanceof Error ? e.message : String(e) });
  return undefined;
}

export async function checkUpdatesNow(interactive = true): Promise<DesktopUpdateInfo | null> {
  const cur = updaterStore.get();
  if (cur.status === 'backing-up' || cur.status === 'downloading' || cur.status === 'installing') {
    return cur.update;
  }
  if (interactive) updaterStore.set({ status: 'checking', error: null });

  if (isDesktop) {
    const next = await checkForUpdate().catch((e: unknown) => checkFailed(e, interactive));
    if (next === undefined) return null;
    updaterStore.set({
      status: next ? 'available' : 'up-to-date',
      update: next,
      error: null,
      checkedAt: new Date().toISOString(),
    });
    return next;
  }

  if (!__STANDALONE__ && cur.pwaCheck) {
    const res = await cur.pwaCheck();
    updaterStore.set({
      status: res === 'available' ? 'available' : 'up-to-date',
      pwaNeedRefresh: res === 'available' || cur.pwaNeedRefresh,
      error: null,
      checkedAt: new Date().toISOString(),
    });
    return null;
  }

  // Standalone HTML or non-SW web build: check GitHub Releases on explicit request
  const next = await checkForUpdate({ includeWeb: true }).catch((e: unknown) => checkFailed(e, interactive));
  if (next === undefined) return null;
  updaterStore.set({
    status: next ? 'available' : 'up-to-date',
    update: next,
    error: null,
    checkedAt: new Date().toISOString(),
  });
  return next;
}

export async function runBackupAndInstallUpdate(): Promise<void> {
  const cur = updaterStore.get();
  if (!isDesktop || !cur.update) return;
  if (cur.status === 'backing-up' || cur.status === 'downloading' || cur.status === 'installing') return;

  updaterStore.set({
    dialogOpen: true,
    status: 'backing-up',
    error: null,
    progress: { stage: 'checking', downloaded: 0, total: null, error: null },
  });

  // 1. Always write a verified pre-update backup to disk before touching the app binary.
  try {
    const backup = await exportBackup();
    const json = JSON.stringify(backup);
    await writeSnapshot(true, { backup, json });
    await writePreUpdateBackup(cur.update.version, json);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    updaterStore.set({
      status: 'error',
      error: `Could not save the safety backup before updating (${msg}). Your data was not touched — save a JSON backup in Settings first or download the installer manually.`,
    });
    return;
  }

  // 2. Download, verify signature, install in place, and restart.
  if (updaterStore.get().status !== 'backing-up') return;
  updaterStore.set({ status: 'downloading', downloadStartedAt: Date.now() });
  stopPoll();
  activePoll = setInterval(() => {
    void getUpdateProgress()
      .then((p) => {
        if (updaterStore.get().status !== 'downloading' && updaterStore.get().status !== 'installing') return;
        updaterStore.set({
          progress: p,
          status: p.stage === 'installing' || p.stage === 'restarting' ? 'installing' : p.stage === 'error' ? 'error' : 'downloading',
        });
      })
      .catch(() => undefined);
  }, 250);

  try {
    await installNativeUpdate();
  } catch (e) {
    stopPoll();
    const msg = e instanceof Error ? e.message : String(e);
    if (msg === 'cancelled' || updaterStore.get().status === 'available' || updaterStore.get().status === 'idle') {
      return;
    }
    updaterStore.set({
      status: 'error',
      downloadStartedAt: null,
      error: `Automatic install could not finish (${msg}). Your safety backup is saved — you can retry or download the installer manually below.`,
    });
  } finally {
    stopPoll();
  }
}
