import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { DataProvider } from '@/hooks/useData';
import { db, initDatabase, usingMemoryFallback } from '@/db/database';
import { importBackup, readLatestSnapshot, startAutoBackup, writeSnapshot } from '@/db/backup';
import { seedSampleData } from '@/db/seed';
import { applyTheme, getSettings, settingsStore, updateSettings } from '@/store/settings';
import iconSvg from '../public/icon.svg?raw';

declare const __STANDALONE__: boolean;

async function bootstrap() {
  applyTheme(getSettings().theme);
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(getSettings().theme));
  settingsStore.subscribe(() => applyTheme(getSettings().theme));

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
    } else if (!getSettings().seeded || usingMemoryFallback) {
      await seedSampleData();
      updateSettings({ seeded: true });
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

  if (!__STANDALONE__ && 'serviceWorker' in navigator && location.protocol.startsWith('http') && import.meta.env.PROD) {
    const { registerSW } = await import('virtual:pwa-register');
    registerSW({ immediate: true });
  }
}

void bootstrap();
