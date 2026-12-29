import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { DataProvider } from '@/hooks/useData';
import { db, initDatabase } from '@/db/database';
import { downloadJSONBackup, exportBackup, importBackup, readLatestSnapshot, readLatestSnapshotRaw, startAutoBackup, writeSnapshot } from '@/db/backup';
import { APP_VERSION, checkLegacyApp, isDesktop, keepPreUpdateCopy, loginItem, markVersionStarted, newestNativeBackup, newestNativeBackupRaw, removeLegacyApp, sendWebLinksToBrowser, thisDevice, writeNativeBackup } from '@/lib/desktop';
import { checkUpdatesNow, openUpdateDialog, updaterStore } from '@/store/updater';
import { backupNudgeDue, initFolderBackup, resumeFolderBackup } from '@/lib/folderBackup';
import { initSync, syncFolderReady } from '@/lib/syncFolder';
import { seedSampleData } from '@/db/seed';
import { applyDesign, applyGuidingText, applyLines, applyTheme, getSettings, readDesign, settingsStore, updateSettings } from '@/store/settings';
import { DESIGN_STORAGE_KEY } from '@/lib/designThemes';
import { runProjectRecurrences } from '@/lib/projectRecurrence';
import { toast } from '@/store/toast';
import iconSvg from '../public/icon.svg?raw';

declare const __STANDALONE__: boolean;

async function bootstrap() {
  applyTheme(getSettings().theme);
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(getSettings().theme));
  settingsStore.subscribe(() => applyTheme(getSettings().theme));
  applyDesign(getSettings().design);
  settingsStore.subscribe(() => applyDesign(getSettings().design));
  applyLines(getSettings().blackLines);
  applyGuidingText(getSettings().guidingText);
  settingsStore.subscribe(() => applyLines(getSettings().blackLines));
  settingsStore.subscribe(() => applyGuidingText(getSettings().guidingText));
  // Another tab (or another tool on this site) changed the design theme.
  window.addEventListener('storage', (e) => {
    if (e.key === DESIGN_STORAGE_KEY && readDesign() !== getSettings().design) updateSettings({ design: readDesign() });
  });

  sendWebLinksToBrowser();

  if (__STANDALONE__) {
    // The single-file build has no separate icon file: inline the favicon.
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (link) link.href = `data:image/svg+xml,${encodeURIComponent(iconSvg)}`;
  }

  // A new version: keep the last snapshot the previous version wrote before anything else runs.
  // On desktop, fall back to the newest disk backup when LocalStorage exceeded its 5 MB quota.
  const preUpdateSource = (isDesktop ? await newestNativeBackupRaw() : null) ?? readLatestSnapshotRaw();
  const updatedFrom = await keepPreUpdateCopy(preUpdateSource);

  await initDatabase();
  let restoredFromMac: string | null = null;

  // First run (or the in-memory fallback): restore the LocalStorage backup, else seed samples.
  const empty = (await db.projects.count()) === 0 && (await db.tasks.count()) === 0;
  // Encrypted vaults come back from a backup even when it holds no projects or tasks.
  const noVault = (await db.keyring.count()) === 0;
  if (empty) {
    const snapshot = readLatestSnapshot();
    const fromMac = !snapshot ? await newestNativeBackup() : null;
    if (snapshot && (snapshot.projects.length || snapshot.tasks.length || (noVault && snapshot.keyring?.length))) {
      await importBackup(snapshot, 'replace');
    } else if (fromMac) {
      // The Mac app's own storage was emptied (a reset, or a changed app identifier): the newest
      // backup file on disk brings everything back.
      await importBackup(fromMac.backup, 'replace');
      updateSettings({ seeded: true });
      await writeSnapshot(true);
      restoredFromMac = fromMac.name;
    } else if (!getSettings().seeded) {
      await seedSampleData();
      updateSettings({ seeded: true, sampleData: true });
      await writeSnapshot(true);
    }
  }
  startAutoBackup();
  markVersionStarted();
  // The Mac app: a file on disk as soon as it starts (never an empty one over a good one), then after every change.
  if ((await db.projects.count()) + (await db.tasks.count()) > 0) void writeNativeBackup(exportBackup);

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <DataProvider>
        <App />
      </DataProvider>
    </StrictMode>,
  );

  // Repeating projects: create any period that has come due, now and whenever the app is in use.
  const checkRecurring = async () => {
    const created = await runProjectRecurrences();
    if (created.length === 1) toast('New period started', { description: created[0].name, tone: 'success' });
    else if (created.length > 1) toast(`${created.length} repeating projects created`, { description: created.map((p) => p.name).join(', '), tone: 'success' });
  };
  void checkRecurring();

  // Backups that survive clearing the browser: the chosen folder, or a weekly nudge to download one.
  void initFolderBackup().then((f) => {
    void initSync();
    if (f.status === 'paused') {
      toast('Backups to your folder are paused', {
        description: `Allow Sundial to keep saving to “${f.folder}”.`,
        duration: 0,
        action: { label: 'Allow', onClick: () => void resumeFolderBackup(exportBackup).then((ok) => {
          if (!ok) return;
          toast('Backing up to your folder again', { tone: 'success' });
          void syncFolderReady();
        }) },
      });
    } else if (!isDesktop && backupNudgeDue()) {
      toast('Time for a backup', {
        description: 'Your tasks live only in this browser. Download a copy, or pick a backup folder in Settings.',
        duration: 0,
        action: { label: 'Download', onClick: () => void downloadJSONBackup() },
      });
    }
  });
  setInterval(() => void checkRecurring(), 60 * 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void checkRecurring();
  });

  if (isDesktop) {
    if (restoredFromMac) toast('Your data was restored', { description: `From the backup on ${thisDevice} (${restoredFromMac}).`, tone: 'success', duration: 0 });
    if (updatedFrom) {
      toast(`Sundial updated to ${APP_VERSION}`, { description: `All your data came across. A copy from before the update is in Settings › Backups on ${thisDevice}.`, tone: 'success' });
      // Re-register autostart after an upgrade (e.g., SS → Sundial) so login items point to the new bundle.
      void loginItem
        .isEnabled()
        .then((on) => (on ? loginItem.set(false).then(() => loginItem.set(true)) : undefined))
        .catch(() => undefined);
    }
    // Detect leftover old SS.app / SS install after renaming to Sundial.
    void checkLegacyApp().then((legacy) => {
      updaterStore.set({ legacyApp: legacy });
      const dismissKey = `orbit:legacy-dismissed:${APP_VERSION}`;
      if (legacy.exists && !localStorage.getItem(dismissKey)) {
        try {
          localStorage.setItem(dismissKey, '1');
        } catch {
          /* ignore */
        }
        toast('All your data is now in Sundial', {
          description: legacy.canAutoRemove
            ? 'The old SS.app is still in Applications. Move it to Trash so you do not open it by mistake.'
            : 'The old SS app is still installed. You can remove it in Settings › Updates (keep app data unchecked).',
          duration: 0,
          action: {
            label: legacy.canAutoRemove ? 'Move SS.app to Trash' : 'Open Installed Apps',
            onClick: () =>
              void removeLegacyApp().then((res) => {
                if (res === 'trashed' || res === 'already_removed') {
                  updaterStore.set({ legacyApp: { exists: false, path: null, canAutoRemove: false } });
                  toast('Old SS.app moved to Trash', { tone: 'success' });
                }
              }),
          },
        });
      }
    });
    // A newer desktop release on GitHub: check once a day at most, never install on its own (can be disabled in Settings).
    const askUpdate = async () => {
      if (!getSettings().autoCheckUpdates) return;
      const next = await checkUpdatesNow(false);
      if (!next) return;
      toast(`Sundial ${next.version} is available`, {
        description: next.canAutoInstall
          ? 'Saves a backup automatically, installs in place, and restarts. Your data stays.'
          : 'A newer installer is ready. Your data stays.',
        duration: 0,
        action: { label: 'Update now', onClick: openUpdateDialog },
      });
    };
    void askUpdate();
    setInterval(() => void askUpdate(), 24 * 60 * 60 * 1000);
  }

  if (!__STANDALONE__ && 'serviceWorker' in navigator && location.protocol.startsWith('http') && import.meta.env.PROD) {
    const { registerSW } = await import('virtual:pwa-register');
    let swReg: ServiceWorkerRegistration | undefined;
    // A new deploy waits (it never reloads under someone mid-edit); Sundial says so and offers Reload.
    // It also checks for one every hour and whenever the tab comes back into view.
    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        const apply = async () => {
          await writeSnapshot(true);
          await updateSW(true);
        };
        updaterStore.set({ pwaNeedRefresh: true, status: 'available', pwaApply: apply });
        toast('New version of Sundial available', {
          description: 'Saves a snapshot and reloads into the latest version. Your data stays as it is.',
          duration: 0,
          action: { label: 'Backup & Reload', onClick: () => void apply() },
        });
      },
      onRegisteredSW(_url, reg) {
        swReg = reg;
        if (!reg) return;
        const check = () => void reg.update().catch(() => undefined);
        setInterval(check, 60 * 60 * 1000);
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') check();
        });
      },
    });
    updaterStore.set({
      pwaCheck: async () => {
        if (!swReg) return 'unsupported';
        await swReg.update().catch(() => undefined);
        return swReg.waiting || updaterStore.get().pwaNeedRefresh ? 'available' : 'up-to-date';
      },
    });
  }
}

void bootstrap();
