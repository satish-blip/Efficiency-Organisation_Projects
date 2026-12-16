import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { DataProvider } from '@/hooks/useData';
import { db, initDatabase } from '@/db/database';
import { downloadJSONBackup, exportBackup, importBackup, readLatestSnapshot, startAutoBackup, writeSnapshot } from '@/db/backup';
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

  await initDatabase();

  // First run (or the in-memory fallback): restore the LocalStorage backup, else seed samples.
  const empty = (await db.projects.count()) === 0 && (await db.tasks.count()) === 0;
  if (empty) {
    const snapshot = readLatestSnapshot();
    if (snapshot && (snapshot.projects.length || snapshot.tasks.length)) {
      await importBackup(snapshot, 'replace');
    } else if (!getSettings().seeded) {
      await seedSampleData();
      updateSettings({ seeded: true, sampleData: true });
      await writeSnapshot(true);
    }
  }
  startAutoBackup();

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
        description: `Allow Orbit to keep saving to “${f.folder}”.`,
        duration: 0,
        action: { label: 'Allow', onClick: () => void resumeFolderBackup(exportBackup).then((ok) => ok && toast('Backing up to your folder again', { tone: 'success' })) },
      });
    } else if (backupNudgeDue()) {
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

  if (!__STANDALONE__ && 'serviceWorker' in navigator && location.protocol.startsWith('http') && import.meta.env.PROD) {
    const { registerSW } = await import('virtual:pwa-register');
    // A new deploy waits (it never reloads under someone mid-edit); Orbit says so and offers Reload.
    // It also checks for one every hour and whenever the tab comes back into view.
    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        toast('New version of Orbit available', {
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
