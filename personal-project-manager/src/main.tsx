import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { DataProvider } from '@/hooks/useData';
import { db, initDatabase } from '@/db/database';
import { downloadJSONBackup, exportBackup, importBackup, readLatestSnapshot, readLatestSnapshotRaw, startAutoBackup, writeSnapshot } from '@/db/backup';
import { APP_VERSION, checkForUpdate, isDesktop, keepPreUpdateCopy, markVersionStarted, newestNativeBackup, newestNativeBackupRaw, thisDevice, desktopOS, openReleasePage, writeNativeBackup } from '@/lib/desktop';
import { backupNudgeDue, initFolderBackup, resumeFolderBackup } from '@/lib/folderBackup';
import { seedSampleData } from '@/db/seed';
import { applyDesign, applyTheme, getSettings, readDesign, settingsStore, updateSettings } from '@/store/settings';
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
  // Another tab (or another tool on this site) changed the design theme.
  window.addEventListener('storage', (e) => {
    if (e.key === DESIGN_STORAGE_KEY && readDesign() !== getSettings().design) updateSettings({ design: readDesign() });
  });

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
  if (empty) {
    const snapshot = readLatestSnapshot();
    const fromMac = !snapshot ? await newestNativeBackup() : null;
    if (snapshot && (snapshot.projects.length || snapshot.tasks.length)) {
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
    if (f.status === 'paused') {
      toast('Backups to your folder are paused', {
        description: `Allow SS to keep saving to “${f.folder}”.`,
        duration: 0,
        action: { label: 'Allow', onClick: () => void resumeFolderBackup(exportBackup).then((ok) => ok && toast('Backing up to your folder again', { tone: 'success' })) },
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
      toast(`SS updated to ${APP_VERSION}`, { description: `All your data came across. A copy from before the update is in Settings › Backups on ${thisDevice}.`, tone: 'success' });
    }
    // A newer desktop release on GitHub: say so once a day at most, never install on its own (can be disabled in Settings).
    const askUpdate = async () => {
      if (!getSettings().autoCheckUpdates) return;
      const next = await checkForUpdate();
      if (!next) return;
      toast(`SS ${next.version} is available`, {
        description: desktopOS === 'mac' ? 'Download it, then drag it into Applications to replace this one. Your data stays.' : 'Download the installer and run it: it updates this one in place. Your data stays.',
        duration: 0,
        action: { label: 'Download', onClick: () => void openReleasePage(next.url) },
      });
    };
    void askUpdate();
    setInterval(() => void askUpdate(), 24 * 60 * 60 * 1000);
  }

  if (!__STANDALONE__ && 'serviceWorker' in navigator && location.protocol.startsWith('http') && import.meta.env.PROD) {
    const { registerSW } = await import('virtual:pwa-register');
    // A new deploy waits (it never reloads under someone mid-edit); SS says so and offers Reload.
    // It also checks for one every hour and whenever the tab comes back into view.
    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        toast('New version of SS available', {
          description: 'Reload to start using it. Your data stays as it is.',
          duration: 0,
          action: { label: 'Reload', onClick: () => void updateSW(true) },
        });
      },
      onRegisteredSW(_url, reg) {
        if (!reg) return;
        const check = () => void reg.update().catch(() => undefined);
        setInterval(check, 60 * 60 * 1000);
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') check();
        });
      },
    });
  }
}

void bootstrap();
