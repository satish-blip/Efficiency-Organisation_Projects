import { pomodoroLengthChanged } from '@/store/timer';
import { useDropTarget } from '@/lib/drag';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Bell, Check, Info, NotebookPen, Cloud, Database, FolderOpen, CalendarClock, HeartPulse, KeyRound, Network, RefreshCw, ShieldCheck, SlidersHorizontal, Download, HardDrive, History, Laptop, Monitor, Moon, Palette, PiggyBank, RotateCcw, Settings, Smartphone, Sparkles, Sun, Timer, Trash2, Upload, User } from 'lucide-react';
import { financeVault } from '@/lib/finance/vault';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect } from '@/components/ui/input';
import { DurationPicker } from '@/components/common/DurationPicker';
import { Switch } from '@/components/ui/checkbox';
import { Segmented } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toggleFavorite, updateSettings, useSettings, type OrbitDialStyle, type LineHighlight, type NoteListDetail, type OrbitLabelMode, type ThemePreference } from '@/store/settings';
import { OptionDropdown, Swatches } from '@/components/common/OptionDropdown';
import { LAYOUTS, type LayoutId } from '@/lib/layouts';
import { openStartFresh, openWelcomeQuote } from '@/store/ui';
import { DESIGN_THEMES } from '@/lib/designThemes';
import { cn } from '@/lib/utils';
import { usingMemoryFallback } from '@/db/database';
import {
  startFresh,
  downloadJSONBackup,
  exportBackup,
  downloadProjectsCSV,
  downloadTasksCSV,
  importBackup,
  importCSV,
  isBackupFile,
  lastBackupTime,
  listSnapshots,
  readSnapshot,
  writeSnapshot,
} from '@/db/backup';
import { seedSampleData } from '@/db/seed';
import { notificationPermission, notificationsSupported, requestNotificationPermission, testNotification } from '@/lib/notifications';
import { useInstallPrompt } from '@/hooks/useInstallPrompt';
import { formatDate, modKey, readFileAsText, timeAgo } from '@/lib/utils';
import { toast } from '@/store/toast';
import { openHandoverFile } from '@/components/forms/HandoverImportDialog';
import { useWorkspace } from '@/hooks/useData';
import type { BackupFile } from '@/types/models';
import { useMinimalisticMode } from '@/lib/minimalMode';
import { clearNativeBackups, desktopOS, fileManager, isDesktop, thisDevice, loginItem, listNativeBackups, nativeBackupSavedAt, openBackupFolder, openReleasePage, readNativeBackup, removeLegacyApp, STANDALONE_DOWNLOAD_URL, writeNativeBackup, type NativeBackupFile } from '@/lib/desktop';
import { checkUpdatesNow, openUpdateDialog, runBackupAndInstallUpdate, updaterStore, useUpdater } from '@/store/updater';
import { chooseBackupFolder, listFolderFiles, readFolderFile, resumeFolderBackup, stopFolderBackup, useFolderBackup, writeFolderBackup, type FolderFile } from '@/lib/folderBackup';
import { checkNow, openBackupJson, openSync, removePassphrase, renameDevice, shareSampleData, syncedLabel, syncFolderReady, syncSupported, turnOffSync, turnOnSync, useSync } from '@/lib/syncFolder';
import { cryptoAvailable, WrongPassphrase } from '@/lib/cryptoBox';
import { loginsVault } from '@/lib/vault/logins';
import { lockMinutes } from '@/lib/vault';
import { restoreTeamOSLocal, undoTeamOSRestore } from '@/lib/teamos';

declare const __APP_VERSION__: string;
declare const __STANDALONE__: boolean;

function Section({ icon, title, description, children }: { icon: ReactNode; title: string; description: string; children: ReactNode }) {
  const guiding = useSettings((s) => s.guidingText);
  return (
    <Card className={cn('grid grid-cols-[minmax(0,1fr)] gap-3 p-4', guiding ? 'md:grid-cols-[220px_minmax(0,1fr)] lg:grid-cols-[260px_minmax(0,1fr)]' : 'md:grid-cols-[170px_minmax(0,1fr)]')}>
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-sm font-semibold [&_svg]:size-4 [&_svg]:text-primary">
          {icon}
          {title}
        </div>
        <p data-guide className="mt-1 text-xs leading-relaxed text-muted-foreground">{description}</p>
      </div>
      <div className="min-w-0 space-y-3">{children}</div>
    </Card>
  );
}

/** Calm, readable themes shown to everyone; the rest appear with Advanced planning (or while in use). */
const CORE_THEMES = new Set(['classic', 'bauhaus', 'prism', 'moss', 'travertine']);

function DesignPicker({ value, onChange, all }: { value: string; onChange: (id: string) => void; all: boolean }) {
  const favorites = useSettings((x) => x.favoriteDesigns);
  const themes = DESIGN_THEMES.filter((t) => all || CORE_THEMES.has(t.id) || t.id === value || favorites.includes(t.id));
  return (
    <OptionDropdown
      label="Design theme"
      value={value}
      onChange={onChange}
      favorites={favorites}
      onToggleFavorite={(id) => toggleFavorite('favoriteDesigns', id)}
      options={themes.map((t) => ({ id: t.id, name: t.name, tagline: t.tagline, preview: <Swatches colors={t.swatches} /> }))}
      footer={!all ? 'Turn on Advanced planning below to see every theme.' : undefined}
    />
  );
}

/** A small picture of each layout, drawn in the current theme's colours. */
function LayoutPicture({ id }: { id: LayoutId }) {
  const line = 'var(--border)';
  const fill = 'var(--muted)';
  const acc = 'var(--primary)';
  return (
    <svg width="58" height="40" viewBox="0 0 58 40" aria-hidden className="rounded-md bg-background ring-1 ring-border">
      {id === 'classic' && (
        <>
          <rect x="0" y="0" width="14" height="40" fill={fill} />
          <rect x="3" y="5" width="8" height="2" rx="1" fill={acc} />
          <rect x="3" y="10" width="8" height="2" rx="1" fill={line} />
          <rect x="3" y="15" width="8" height="2" rx="1" fill={line} />
          <rect x="18" y="6" width="22" height="28" rx="2" fill="none" stroke={line} />
          <rect x="43" y="6" width="12" height="13" rx="2" fill="none" stroke={line} />
          <rect x="43" y="21" width="12" height="13" rx="2" fill="none" stroke={line} />
        </>
      )}
      {id === 'bento' && (
        <>
          <rect x="4" y="3" width="50" height="4" rx="2" fill={fill} />
          <rect x="4" y="10" width="24" height="12" rx="3" fill="var(--foreground)" />
          <rect x="30" y="10" width="11" height="12" rx="3" fill="none" stroke={line} />
          <rect x="43" y="10" width="11" height="12" rx="3" fill="none" stroke={line} />
          <rect x="4" y="25" width="24" height="12" rx="3" fill="none" stroke={line} />
          <rect x="30" y="25" width="24" height="12" rx="3" fill="none" stroke={line} />
          <circle cx="36" cy="31" r="3" fill="none" stroke={acc} strokeWidth="1.5" />
          <circle cx="45" cy="31" r="3" fill="none" stroke={acc} strokeWidth="1.5" />
        </>
      )}
      {id === 'orbits' && (
        <>
          <rect x="0" y="0" width="12" height="40" fill={fill} />
          <circle cx="30" cy="20" r="15" fill="none" stroke={line} />
          <circle cx="30" cy="20" r="9" fill="none" stroke={line} />
          <circle cx="30" cy="20" r="4" fill={acc} />
          <circle cx="39" cy="20" r="1.8" fill="var(--destructive)" />
          <circle cx="22" cy="11" r="1.6" fill="var(--foreground)" />
          <circle cx="40" cy="30" r="1.6" fill="var(--foreground)" />
          <rect x="48" y="6" width="8" height="28" rx="2" fill="none" stroke={line} />
        </>
      )}
      {id === 'dock' && (
        <>
          <rect x="17" y="3" width="24" height="4" rx="2" fill={fill} />
          <rect x="6" y="10" width="22" height="18" rx="3" fill="none" stroke={line} />
          <rect x="30" y="10" width="22" height="18" rx="3" fill="none" stroke={line} />
          <rect x="11" y="31" width="36" height="6" rx="3" fill="var(--card)" stroke={line} />
          <circle cx="42" cy="34" r="1.8" fill={acc} />
        </>
      )}
    </svg>
  );
}

function LayoutPicker() {
  const value = useSettings((x) => x.layout);
  const favorites = useSettings((x) => x.favoriteLayouts);
  return (
    <OptionDropdown
      label="Layout"
      value={value}
      onChange={(id) => updateSettings({ layout: id as LayoutId })}
      favorites={favorites}
      onToggleFavorite={(id) => toggleFavorite('favoriteLayouts', id)}
      options={LAYOUTS.map((l) => ({ id: l.id, name: l.name, tagline: l.tagline, details: l.details, preview: <LayoutPicture id={l.id} /> }))}
      footer="Every layout works with every design theme, light or dark. Minimalistic Mode always uses the Classic layout."
    />
  );
}

/** Mac app: open Orbit (hidden) at login, so reminders come even before it is opened by hand. */
function LoginItemRow() {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    void loginItem.isEnabled().then(setOn, () => setOn(false));
  }, []);
  return (
    <Row label="Open Sundial when I log in" hint={
        desktopOS === 'mac'
          ? "Sundial starts quietly in the background, so reminders and the briefing arrive even if you haven't opened it. Closing the window keeps it running; ⌘Q quits."
          : "Sundial opens minimised when you sign in, so reminders and the briefing arrive even if you haven't opened it. Keep it open or minimised: closing the window quits it."
      }>
      <Switch
        aria-label="Open Sundial when I log in"
        checked={!!on}
        disabled={on === null}
        onCheckedChange={(next) =>
          void loginItem.set(next).then(
            () => setOn(next),
            () => toast('Could not change that', { tone: 'error', description: 'Add Sundial in System Settings › General › Login Items instead.' }),
          )
        }
      />
    </Row>
  );
}

/** The Mac app writes its own backup files to disk; this row only shows where and when. */
function MacBackupRow() {
  const [savedAt, setSavedAt] = useState(nativeBackupSavedAt());
  return (
    <Row
      label={`Backups on ${thisDevice}`}
      status={`Saved to a folder on ${thisDevice} after every change (one file a day, the last 30 kept), plus a copy before every update${savedAt ? ` · last saved ${Date.now() - Date.parse(savedAt) < 60_000 ? 'just now' : timeAgo(savedAt)}` : ''}. Updating or reinstalling Sundial never touches them.`}
    >
      <Button variant="outline" size="sm" onClick={() => void writeNativeBackup(exportBackup).then((ok) => (ok ? (setSavedAt(nativeBackupSavedAt()), toast('Backed up', { tone: 'success' })) : toast('Could not save the backup', { tone: 'error' })))}>
        <Cloud /> Back up now
      </Button>
      <Button variant="outline" size="sm" onClick={() => void openBackupFolder()}>
        <FolderOpen /> Show in {fileManager}
      </Button>
    </Row>
  );
}

/** Automatic daily backup file in a folder the person picks; a cloud-synced folder puts it in the cloud. */
function FolderBackupRow() {
  const f = useFolderBackup();
  const backup = () => exportBackup();
  if (isDesktop) return <MacBackupRow />;
  if (f.status === 'unsupported') {
    return (
      <Row label="Backup folder" status="This browser can't save to a folder (Chrome and Edge on a computer can). Download a JSON backup now and then: Sundial reminds you once a week.">
        <Button variant="outline" size="sm" onClick={() => void downloadJSONBackup()}>
          <Download /> Download backup
        </Button>
      </Row>
    );
  }
  const hint =
    f.status === 'off'
      ? 'Save a backup file to a folder after every change (one file a day, the last 14 kept). Pick a OneDrive, Google Drive or Dropbox folder to keep it in the cloud too.'
      : f.status === 'paused'
        ? `Paused: the browser needs your OK again to save to “${f.folder}”.`
        : f.status === 'error'
          ? `Couldn't save to “${f.folder}”: ${f.message}`
          : `Saving to “${f.folder}” after every change${f.savedAt ? ` · last saved ${Date.now() - Date.parse(f.savedAt) < 60_000 ? 'just now' : timeAgo(f.savedAt)}` : ''}.`;
  return (
    <Row label="Backup folder" {...(f.status === 'off' ? { hint } : { status: hint })}>
      {f.status === 'off' && (
        <Button size="sm" onClick={() => void chooseBackupFolder(backup).then((ok) => ok && toast('Backup folder set', { description: 'A copy is saved there after every change.', tone: 'success' }))}>
          <FolderOpen /> Choose folder
        </Button>
      )}
      {f.status === 'paused' && (
        <Button size="sm" onClick={() => void resumeFolderBackup(backup).then((ok) => (ok ? syncFolderReady() : undefined))}>
          Allow
        </Button>
      )}
      {(f.status === 'on' || f.status === 'error') && (
        <Button variant="outline" size="sm" onClick={() => void writeFolderBackup(backup).then((ok) => ok && toast('Backed up', { tone: 'success' }))}>
          <Cloud /> Back up now
        </Button>
      )}
      {f.status !== 'off' && (
        <>
          <Button variant="outline" size="sm" onClick={() => void chooseBackupFolder(backup).then((ok) => (ok ? syncFolderReady() : undefined))}>
            Change
          </Button>
          <Button variant="ghost" size="sm" onClick={() => void turnOffSync().then(stopFolderBackup).then(() => toast('Folder backups stopped', { description: 'Files already saved stay in the folder.' }))}>
            Stop
          </Button>
        </>
      )}
    </Row>
  );
}

/** Keep several devices in step through a folder they share. Off until set up. */
function SyncRow() {
  const s = useSync((x) => x);
  const folder = useFolderBackup();
  const sampleData = useSettings((x) => x.sampleData);
  const [busy, setBusy] = useState(false);
  const run = (work: () => Promise<unknown>) => {
    setBusy(true);
    void work()
      .catch((e: unknown) => toast('Sync folder', { description: e instanceof Error ? e.message : String(e), tone: 'error' }))
      .finally(() => setBusy(false));
  };
  if (!syncSupported || usingMemoryFallback) {
    return <Row label="Sync between devices" status="Works in Chrome and Edge on a computer, and in the Mac and Windows apps. This browser can't save to a folder.">{null}</Row>;
  }
  const ready = folder.status === 'on' || folder.status === 'error';
  if (!s.on) {
    return (
      <Row label="Sync between devices" hint={`Optional, with no account. Pick a folder in iCloud Drive, Google Drive or OneDrive on each device${ready && !isDesktop && 'folder' in folder ? ` (here, your backup folder “${folder.folder}” is used)` : ''}. Sundial shows what is new before it merges anything.`}>
        <Button variant="outline" size="sm" disabled={busy} onClick={() => run(() => turnOnSync(ready))}>
          <RefreshCw /> {ready && !isDesktop ? 'Turn on' : 'Choose folder'}
        </Button>
      </Row>
    );
  }
  const where = isDesktop ? s.folder : 'folder' in folder ? folder.folder : null;
  const hint = s.error
    ? s.error
    : !isDesktop && folder.status === 'paused'
      ? 'Paused until you allow the backup folder above.'
      : s.locked
        ? 'Waiting for your passphrase.'
        : sampleData
          ? 'This device still holds sample data, so it is not shared yet. Changes from your other devices still arrive.'
          : `Through “${where ?? 'your folder'}”${s.savedAt ? ` · saved ${syncedLabel(s.savedAt)}` : ''}. Checks for changes when Sundial opens and when you come back to it.`;
  return (
    <div className="space-y-3 rounded-lg border p-3">
      <Row label="Sync between devices" status={hint}>
        {s.locked && (
          <Button size="sm" onClick={() => openSync('passphrase')}>
            Enter passphrase
          </Button>
        )}
        {sampleData && !s.locked && (
          <Button variant="outline" size="sm" disabled={busy} onClick={() => run(shareSampleData)}>
            Share it anyway
          </Button>
        )}
        {s.pending ? (
          <Button size="sm" onClick={() => openSync()}>
            Review changes
          </Button>
        ) : (
          <Button variant="outline" size="sm" disabled={busy} onClick={() => run(checkNow)}>
            <RefreshCw /> Check now
          </Button>
        )}
        <Button variant="ghost" size="sm" disabled={busy} onClick={() => run(() => turnOffSync().then(() => toast('Sync is off', { description: 'Your data and the files in the folder stay as they are.' })))}>
          Turn off
        </Button>
      </Row>
      <Row label="Name of this device" hint="Shown on your other devices.">
        <Input value={s.deviceName} maxLength={40} onChange={(e) => renameDevice(e.target.value)} className="h-8 w-52 text-xs" aria-label="Name of this device" />
      </Row>
      <Row
        label="Encrypt with a passphrase"
        status={
          !cryptoAvailable()
            ? 'This browser cannot encrypt files here.'
            : s.encrypted
              ? 'New files in the folder are encrypted (AES-256). Files saved before you turned this on stay readable until they are replaced or you delete them.'
              : 'So the cloud service can’t read the files. Use the same passphrase on every device. It can’t be recovered if you forget it.'
        }
      >
        <Switch checked={s.encrypted} disabled={busy || !cryptoAvailable()} onCheckedChange={(on) => (on ? openSync('passphrase') : run(removePassphrase))} aria-label="Encrypt with a passphrase" />
      </Row>
    </div>
  );
}

/**
 * One setting. `hint` explains it: with Guiding text off it waits behind the small "i", so no setting
 * is left without its explanation. `status` says how things stand (last saved, blocked) and always shows.
 */
function Row({ label, hint, status, children }: { label: string; hint?: string; status?: string; children: ReactNode }) {
  const guiding = useSettings((s) => s.guidingText);
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
      <div className="min-w-0 flex-1 basis-52">
        <div className="flex items-center gap-1">
          <p className="text-[0.82rem] font-medium">{label}</p>
          {hint && !guiding && (
            <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`About ${label}`} title={hint} className="rounded-full p-0.5 text-muted-foreground/70 hover:text-foreground cursor-pointer">
              <Info className="size-3.5" />
            </button>
          )}
        </div>
        {status && <p className="text-[0.72rem] text-muted-foreground">{status}</p>}
        {hint && (guiding || open) && <p className="text-[0.72rem] text-muted-foreground">{hint}</p>}
      </div>
      {/* ml-auto keeps every control on the right, also when it wraps under a long hint. */}
      <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-2">{children}</div>
    </div>
  );
}

const NOTE_DETAILS: { id: NoteListDetail; label: string }[] = [
  { id: 'date', label: 'Last edited' },
  { id: 'preview', label: 'First lines' },
  { id: 'links', label: 'Project or goal' },
  { id: 'progress', label: 'Checklist and input needed' },
];
const LINE_COLORS: { value: LineHighlight; label: string }[] = [
  { value: 'grey', label: 'Light grey' },
  { value: 'blue', label: 'Light blue' },
  { value: 'green', label: 'Light green' },
  { value: 'yellow', label: 'Light yellow' },
  { value: 'pink', label: 'Light pink' },
  { value: 'off', label: 'Off' },
];

export function SettingsPage() {
  const s = useSettings((x) => x);
  /** Test button: always says what happened, since a computer can hide notifications without telling the page. */
  const runTest = async () => {
    const result = await testNotification();
    const osHint = 'If nothing popped up, check that Do Not Disturb or Focus is off, and that your browser may show notifications in your computer\'s settings (Mac: System Settings → Notifications; Windows: Settings → System → Notifications).';
    if (result === 'shown') toast('Test notification sent', { tone: 'success', description: osHint });
    else if (result === 'sent') toast('Test notification sent', { description: osHint });
    else if (result === 'blocked') toast('Notifications are blocked', { tone: 'error', description: 'Allow notifications for this site in your browser settings (the icon left of the address bar), then try again.' });
    else if (result === 'unsupported') toast('This browser cannot show notifications', { tone: 'error' });
    else toast('The browser could not show the notification', { tone: 'error', description: osHint });
  };
  const [minimal, setMinimal] = useMinimalisticMode();
  const { projects, tasks, notes, goals, timeEntries } = useWorkspace();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<BackupFile | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [alsoClearDiskBackups, setAlsoClearDiskBackups] = useState(false);
  const [snapshots, setSnapshots] = useState(listSnapshots());
  const [storage, setStorage] = useState<{ usage: number; quota: number; persisted: boolean } | null>(null);
  const install = useInstallPrompt();

  useEffect(() => {
    void (async () => {
      if (!navigator.storage?.estimate) return;
      const e = await navigator.storage.estimate();
      const persisted = (await navigator.storage.persisted?.()) ?? false;
      setStorage({ usage: e.usage ?? 0, quota: e.quota ?? 0, persisted });
    })();
  }, [tasks.length]);

  const importDrop = useDropTarget({ accept: [], files: (f) => onFile(f[0]) });

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      if (/\.xlsx$/i.test(file.name)) {
        await openHandoverFile(file);
        return;
      }
      const text = await readFileAsText(file);
      if (file.name.toLowerCase().endsWith('.csv')) {
        const r = await importCSV(text);
        toast(`Imported ${r.count} ${r.kind}`, { tone: 'success' });
      } else {
        const parsed = await openBackupJson(JSON.parse(text));
        if (!isBackupFile(parsed)) throw new Error('This JSON file is not a Sundial backup.');
        setPending(parsed);
      }
    } catch (e) {
      toast('Import failed', { tone: 'error', description: e instanceof Error ? e.message : String(e) });
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const mb = (b: number) => `${(b / 1024 / 1024).toFixed(1)} MB`;

  return (
    <div className="space-y-3">
      <PageHeader icon={<Settings />} title="Settings" guide="Preferences, data, backups and app installation" />

      <Section icon={<User />} title="Profile" description="Used in the greeting on Home and the morning briefing.">
        <Row label="Your name">
          <Input value={s.ownerName} onChange={(e) => updateSettings({ ownerName: e.target.value })} className="w-56 max-w-full" aria-label="Your name" />
        </Row>
      </Section>

      <Section icon={<Palette />} title="Appearance" description="Layout, design theme and light or dark. Saved in this browser.">
        <div>
          <p className="text-[0.82rem] font-medium">Layout</p>
          <p data-guide className="mb-2 text-[0.72rem] text-muted-foreground">How pages are arranged: where the menu sits and how Home looks. Star your favourites to keep them at the top.</p>
          <LayoutPicker />
        </div>
        <div>
          <p className="text-[0.82rem] font-medium">Design theme</p>
          <p data-guide className="mb-2 text-[0.72rem] text-muted-foreground">Colours and type. Classic is Sundial's original look. Your choice is shared with the other tools on this site in this browser.</p>
          <DesignPicker value={s.design} onChange={(design) => updateSettings({ design })} all={s.advanced} />
        </div>
        <Row label="Load theme web fonts" hint="Non-Classic themes can fetch fonts from Google Fonts. Off by default in the desktop and standalone apps so nothing leaves your device.">
          <Switch checked={s.remoteFonts} onCheckedChange={(remoteFonts) => updateSettings({ remoteFonts })} aria-label="Load theme web fonts" />
        </Row>
        <Row label="Light or dark">
          <Segmented<ThemePreference>
            value={s.theme}
            onChange={(theme) => updateSettings({ theme })}
            options={[
              { value: 'light', label: 'Light', icon: <Sun /> },
              { value: 'dark', label: 'Dark', icon: <Moon /> },
              { value: 'system', label: 'System', icon: <Monitor /> },
            ]}
          />
        </Row>
        <Row label="Guiding text" hint="The short explanations under headings, fields and settings. Off gives that space to the page. Help! keeps every explanation.">
          <Switch checked={s.guidingText} onCheckedChange={(guidingText) => updateSettings({ guidingText })} aria-label="Guiding text" />
        </Row>
        <Row label="Black lines and boxes" hint="Draws the lines, boxes and tables on every page in black instead of light grey. In dark mode they turn white.">
          <Switch checked={s.blackLines} onCheckedChange={(blackLines) => updateSettings({ blackLines })} aria-label="Black lines and boxes" />
        </Row>
        <Row label="Minimalistic Mode" hint="Even fewer distractions: the few next steps only, calm colours, no motion, extra options tucked away, and drafts kept while you type. Shared with the other tools. Shortcut: Alt+M">
          {/* The shared tools' toggle (same markup and On/Off label as Team OS and Learn SAS). */}
          <button type="button" className="eo-mm-toggle" data-eo-minimal-toggle aria-pressed={minimal} aria-label="Minimalistic Mode" onClick={() => setMinimal(!minimal)}>
            <span className="eo-mm-l">Minimalistic Mode</span>
            <span className="eo-mm-s">{minimal ? 'On' : 'Off'}</span>
          </button>
        </Row>
        <Row label="Collapsed sidebar" hint="Shortcut: [">
          <Switch checked={s.sidebarCollapsed} onCheckedChange={(sidebarCollapsed) => updateSettings({ sidebarCollapsed })} aria-label="Collapsed sidebar" />
        </Row>
        <Row label="Shortcut notifications" hint="Show a brief confirmation in the bottom right whenever you use a keyboard shortcut.">
          <Switch checked={s.shortcutToasts} onCheckedChange={(shortcutToasts) => updateSettings({ shortcutToasts })} aria-label="Shortcut notifications" />
        </Row>
        <Row label="Shortcuts on screen" hint={`Press or hold ${modKey} and everything in sight shows its shortcut. Let go and type the letters.`}>
          <Switch checked={s.shortcutHints} onCheckedChange={(shortcutHints) => updateSettings({ shortcutHints })} aria-label="Shortcuts on screen" />
        </Row>
        <Row label="Week starts on">
          <NativeSelect
            className="w-36"
            aria-label="Week starts on"
            value={String(s.weekStartsOn) as '0' | '1'}
            onChange={(v) => updateSettings({ weekStartsOn: Number(v) as 0 | 1 })}
            options={[
              { value: '1', label: 'Monday' },
              { value: '0', label: 'Sunday' },
            ]}
          />
        </Row>
        <Row label="Timeline range" hint="Minimum future horizon always shown on the Timeline view (even when scheduled work ends sooner).">
          <NativeSelect
            className="w-36"
            aria-label="Timeline range"
            value={String(s.timelineHorizonYears) as '1' | '2' | '3' | '5'}
            onChange={(v) => updateSettings({ timelineHorizonYears: Number(v) })}
            options={[
              { value: '1', label: '1 year' },
              { value: '2', label: '2 years' },
              { value: '3', label: '3 years' },
              { value: '5', label: '5 years' },
            ]}
          />
        </Row>
        <Row label="Orbit dial style" hint="Visual design for the Home Orbits dial. Thermal Radar Bands (A) is the default.">
          <NativeSelect
            className="w-56 max-w-full"
            aria-label="Orbit dial style"
            value={s.orbitDialStyle}
            onChange={(v: OrbitDialStyle) => updateSettings({ orbitDialStyle: v })}
            options={[
              { value: 'thermal', label: 'A · Thermal Radar Bands (default)' },
              { value: 'quadrant', label: 'B · Sundial Quadrant' },
              { value: 'risograph', label: 'C · Studio Risograph' },
              { value: 'cockpit', label: 'D · Mission Control Cockpit' },
            ]}
          />
        </Row>
        <Row label="Orbit label density" hint="Auto shows due date & hours when spacious, and switches to compact labels when crowded.">
          <Segmented<OrbitLabelMode>
            value={s.orbitLabelMode}
            onChange={(orbitLabelMode) => updateSettings({ orbitLabelMode })}
            options={[
              { value: 'auto', label: 'Auto' },
              { value: 'full', label: 'Full' },
              { value: 'sparse', label: 'Sparse' },
            ]}
          />
        </Row>
        <Row label="Welcome quote on launch" hint="Show a random quote, poem, or short story from 1,500 curated entries each time you open Sundial. Save the ones you like, filter by kind, or pin one quietly to Today or Focus.">
          <Button variant="outline" size="sm" onClick={() => openWelcomeQuote()}>
            Preview
          </Button>
          <Switch checked={s.welcomeQuote} onCheckedChange={(welcomeQuote) => updateSettings({ welcomeQuote })} />
        </Row>
        <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[0.82rem] font-medium">Orbit dot sizing (time + criticality)</p>
              <p data-guide className="text-[0.72rem] text-muted-foreground">
                Controls how strongly task duration (f1) vs criticality (f2) scales dot sizes in the Orbits layout.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {[
                { label: 'Balanced', f1: 50, f2: 50 },
                { label: 'Time-heavy', f1: 75, f2: 25 },
                { label: 'Criticality-heavy', f1: 25, f2: 75 },
              ].map((p) => (
                <Button
                  key={p.label}
                  variant={s.orbitTimeWeight === p.f1 && s.orbitCriticalityWeight === p.f2 ? 'secondary' : 'outline'}
                  size="sm"
                  className="h-6 px-2 text-[0.68rem]"
                  onClick={() => updateSettings({ orbitTimeWeight: p.f1, orbitCriticalityWeight: p.f2 })}
                >
                  {p.label}
                </Button>
              ))}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Time required (f1)</span>
                <span className="font-mono tabular-nums">{s.orbitTimeWeight}</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={s.orbitTimeWeight}
                onChange={(e) => updateSettings({ orbitTimeWeight: Number(e.target.value) })}
                className="w-full accent-[var(--primary)] cursor-pointer"
                aria-label="Orbit time weight f1"
              />
            </label>
            <label className="space-y-1 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Criticality (f2)</span>
                <span className="font-mono tabular-nums">{s.orbitCriticalityWeight}</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={s.orbitCriticalityWeight}
                onChange={(e) => updateSettings({ orbitCriticalityWeight: Number(e.target.value) })}
                className="w-full accent-[var(--primary)] cursor-pointer"
                aria-label="Orbit criticality weight f2"
              />
            </label>
          </div>
          {(() => {
            const total = s.orbitTimeWeight + s.orbitCriticalityWeight;
            const tPct = total > 0 ? Math.round((s.orbitTimeWeight / total) * 100) : 50;
            const cPct = 100 - tPct;
            return (
              <p className="text-[0.7rem] text-muted-foreground">
                Current balance: <span className="font-medium text-foreground">{tPct}% time</span> · <span className="font-medium text-foreground">{cPct}% criticality</span>
              </p>
            );
          })()}
        </div>
      </Section>

      <Section icon={<NotebookPen />} title="Notes" description="What the notes list shows, and the light band behind the line you are writing.">
        <Row label="Also show in the notes list" hint="With none chosen, the list shows only the name of each note.">
          {NOTE_DETAILS.map(({ id, label }) => {
            const on = s.notesList.includes(id);
            return (
              <Button key={id} size="sm" variant={on ? 'secondary' : 'outline'} aria-pressed={on} onClick={() => updateSettings({ notesList: on ? s.notesList.filter((x) => x !== id) : [...s.notesList, id] })}>
                {on && <Check />} {label}
              </Button>
            );
          })}
        </Row>
        <Row label="Highlight the current line" hint="Marks the line your cursor is on, across the page.">
          <NativeSelect className="w-36" aria-label="Highlight the current line" value={s.lineHighlight} onChange={(lineHighlight: LineHighlight) => updateSettings({ lineHighlight })} options={LINE_COLORS} />
        </Row>
      </Section>

      <Section icon={<Timer />} title="Focus & time" description="Pomodoro lengths and the weekly focus target used by the productivity score.">
        <Row label="Focus session">
          <DurationPicker label="Focus session" hours={false} minuteStep={5} min={5} max={120} presets={[25, 45, 50, 90]} minutes={s.pomodoroWork} onChange={(m) => { updateSettings({ pomodoroWork: m }); pomodoroLengthChanged('work', s.pomodoroWork); }} className="w-32" />
        </Row>
        <Row label="Short break / long break">
          <DurationPicker label="Short break" hours={false} minuteStep={1} min={1} max={60} presets={[5, 10, 15]} minutes={s.pomodoroBreak} onChange={(m) => { updateSettings({ pomodoroBreak: m }); pomodoroLengthChanged('break', s.pomodoroBreak); }} className="w-28" />
          <DurationPicker label="Long break" hours={false} minuteStep={1} min={1} max={60} presets={[15, 20, 30]} minutes={s.pomodoroLongBreak} onChange={(m) => { updateSettings({ pomodoroLongBreak: m }); pomodoroLengthChanged('longBreak', s.pomodoroLongBreak); }} className="w-28" />
        </Row>
        <Row label="Weekly focus target (hours)">
          <Input type="number" min={1} max={80} value={s.weeklyFocusTargetHours} onChange={(e) => updateSettings({ weeklyFocusTargetHours: Math.max(1, Number(e.target.value)) })} className="w-24" aria-label="Weekly focus target in hours" />
        </Row>
        <Row label="Celebrate finished tasks" hint="A short burst of confetti when you complete a task. Never shown in Minimalistic Mode or when your device asks for reduced motion.">
          <Switch checked={s.celebrate} onCheckedChange={(c) => updateSettings({ celebrate: c })} aria-label="Celebrate finished tasks" />
        </Row>
      </Section>

      <Section
        icon={<SlidersHorizontal />}
        title="Advanced planning"
        description="Tools for bigger, scheduled projects. Off by default to keep Sundial calm; anything you set up with them keeps working either way."
      >
        <Row label="Use advanced planning" hint="Shows the critical path on the Timeline, lets dependent work move together, adds repeating projects and “starts after” links to the project form, and lists every design theme.">
          <Switch checked={s.advanced} onCheckedChange={(advanced) => updateSettings({ advanced })} aria-label="Use advanced planning" />
        </Row>
        {s.advanced && (
          <Row label="Move dependent work together" hint="When a task or project moves, the tasks and projects that come after it move by the same number of days. Undo is offered each time.">
            <Switch checked={s.moveDependents} onCheckedChange={(c) => updateSettings({ moveDependents: c })} aria-label="Move dependent work together" />
          </Row>
        )}
      </Section>

      <Section
        icon={<CalendarClock />}
        title="Routines"
        description="A daily shape for your day: ready-made routines, or your own, shown behind your tasks."
      >
        <Row label="Use routines" hint="Yes adds the Routines page (G U) and shows your routine on Today, Calendar and Evening shutdown. No hides all of it; your routines and check-ins are kept for when you switch back.">
          <Switch checked={s.routines} onCheckedChange={(routines) => updateSettings({ routines })} aria-label="Use routines" />
        </Row>
      </Section>

      <Section
        icon={<Network />}
        title="Team mode"
        description="For managers: bring in your org chart from Team OS (or start a new team), assign tasks to people, set who is accountable, log feedback and see people reports. Off by default. Personal mode stays exactly as it is, and your team data is kept when you switch it off."
      >
        <Row label="Use Team mode" hint="Adds a Team page (G M), an Assignee field on tasks (type +name in quick add), team projects with accountability, and a My team line on Today.">
          <Switch checked={s.teamMode} onCheckedChange={(teamMode) => updateSettings({ teamMode })} aria-label="Use Team mode" />
        </Row>
      </Section>

      <Section
        icon={<HeartPulse />}
        title="Wellness"
        description="A private page for meals with approximate macros and your activity. Works offline with a built-in food table. Never part of team views, reports or exports."
      >
        <Row label="Show Wellness" hint="Adds a Wellness page (G W) and a small wellness line on Today.">
          <Switch checked={s.wellness} onCheckedChange={(wellness) => updateSettings({ wellness })} aria-label="Show Wellness" />
        </Row>
      </Section>

      <Section
        icon={<KeyRound />}
        title="Passwords"
        description="Saved logins and a password generator. Everything in it is encrypted on this device with a master password only you know, also in backups and the Sync Folder."
      >
        <Row label="Show Passwords" hint="Adds a Passwords page (G V). Switching it off locks it and keeps your saved logins.">
          <Switch
            checked={s.passwords}
            onCheckedChange={(passwords) => {
              if (!passwords) loginsVault.lock();
              updateSettings({ passwords });
            }}
            aria-label="Show Passwords"
          />
        </Row>
        <Row label="Lock after" hint="Minutes without a key or click. It also locks when Sundial closes and when the computer sleeps.">
          <NativeSelect
            value={String(lockMinutes())}
            onChange={(v) => updateSettings({ vaultLockMinutes: Number(v) })}
            options={['1', '2', '5', '10', '15', '30', '60'].map((value) => ({ value, label: value === '1' ? '1 minute' : `${value} minutes` }))}
            className="w-32"
            aria-label="Lock after"
          />
        </Row>
      </Section>

      <Section
        icon={<PiggyBank />}
        title="Finances"
        description="Your money in one place: import statements, sort payments, see what you own and owe, and plan ahead. Encrypted on this device with a master password of its own. Never part of Team mode."
      >
        <Row label="Show Finances" hint="Adds a Finances page (G J). Switching it off locks it and keeps your records.">
          <Switch
            checked={s.finances}
            onCheckedChange={(finances) => {
              if (!finances) financeVault.lock();
              updateSettings({ finances });
            }}
            aria-label="Show Finances"
          />
        </Row>
        {s.finances && (
          <Row label="Lock Finances after" hint="Minutes without a key or click. Passwords uses the same time.">
            <NativeSelect
              value={String(lockMinutes())}
              onChange={(v) => updateSettings({ vaultLockMinutes: Number(v) })}
              options={['1', '2', '5', '10', '15', '30', '60'].map((value) => ({ value, label: value === '1' ? '1 minute' : `${value} minutes` }))}
              className="w-32"
              aria-label="Lock Finances after"
            />
          </Row>
        )}
      </Section>

      <Section icon={<Bell />} title="Notifications" description={
          isDesktop
            ? desktopOS === 'mac' ? 'Mac notifications for task and project reminders, the morning briefing and focus sessions. They come even with the window closed, while Sundial is running. Nothing leaves your device.' : 'Notifications on this PC for task and project reminders, the morning briefing and focus sessions. They come while Sundial is open, also minimised. Nothing leaves your device.'
            : 'Notifications on this computer for task and project reminders, the morning briefing and focus sessions. They show while Sundial is open in a tab or installed as an app (it can sit minimised). Nothing leaves your device.'
        }>
        <Row
          label="Enable notifications"
          status={
            isDesktop
              ? desktopOS === 'mac' ? 'Mac notifications. If none appear, allow Sundial in System Settings › Notifications.' : 'If none appear, check Settings › System › Notifications on this PC.'
              : notificationsSupported()
                ? `Browser permission: ${notificationPermission()}`
                : 'Not supported in this browser'
          }
        >
          <Switch
            aria-label="Enable notifications"
            checked={s.notifications}
            disabled={!notificationsSupported()}
            onCheckedChange={async (on) => {
              if (on) {
                const p = await requestNotificationPermission();
                if (p !== 'granted') {
                  toast('Notifications are blocked', { tone: 'error', description: 'Allow notifications for this site in your browser settings.' });
                  return;
                }
              }
              updateSettings({ notifications: on });
            }}
          />
          <Button variant="outline" size="sm" disabled={!s.notifications} onClick={() => void runTest()}>
            Test
          </Button>
        </Row>
        {isDesktop && <LoginItemRow />}
        <Row label="Morning briefing" hint="A notification with today's plan at this time. Click it to open the Briefing.">
          <Switch checked={s.briefingNotify} onCheckedChange={(c) => updateSettings({ briefingNotify: c })} aria-label="Morning briefing notification" />
          <Input type="time" value={s.briefingTime} onChange={(e) => e.target.value && updateSettings({ briefingTime: e.target.value })} className="w-28" aria-label="Briefing time" />
        </Row>
        <Row label="Hours to plan each day" hint="How much task work the Briefing fits into today's plan.">
          <DurationPicker label="Hours to plan each day" minuteStep={30} min={60} max={16 * 60} presets={[240, 360, 420, 480]} minutes={Math.round(s.dailyHours * 60)} onChange={(m) => updateSettings({ dailyHours: m / 60 })} className="w-32" />
        </Row>
      </Section>

      <Section icon={<Database />} title="Data & backups" description={
          isDesktop
            ? 'Every backup and restore point is here: planner, Team mode, Wellness and Team OS. The desktop app also saves a backup file to disk after every change and before every update.'
            : 'Every backup and restore point is here: planner, Team mode, Wellness and Team OS on this device. Your data lives only in this browser, so keep a copy outside it: a backup folder, or a JSON backup now and then.'
        }>
        <FolderBackupRow />
        <SyncRow />
        <div className="grid grid-cols-2 gap-2 rounded-lg border bg-muted/30 p-3 text-xs sm:grid-cols-5">
          {[
            ['Projects', projects.length],
            ['Tasks', tasks.length],
            ['Goals', goals.length],
            ['Notes', notes.length],
            ['Time entries', timeEntries.length],
          ].map(([l, v]) => (
            <div key={l}>
              <p className="text-muted-foreground">{l}</p>
              <p className="text-base font-semibold tabular-nums">{v}</p>
            </div>
          ))}
        </div>
        <Row label="Export" hint="JSON is a complete backup; CSV opens in Excel or Sheets.">
          <Button variant="outline" size="sm" onClick={() => void downloadJSONBackup()}>
            <Download /> JSON backup
          </Button>
          <Button variant="outline" size="sm" onClick={() => void downloadTasksCSV()}>
            Tasks CSV
          </Button>
          <Button variant="outline" size="sm" onClick={() => void downloadProjectsCSV()}>
            Projects CSV
          </Button>
        </Row>
        <div {...importDrop.props} data-drop-files className={cn('rounded-lg transition-colors', importDrop.over && 'bg-primary/5 outline-2 outline-dashed outline-primary')}>
        <Row label="Import" hint="A handover (.xlsx) someone sent you, a Sundial JSON backup, or a CSV with a title column (tasks) or name column (projects). You can also drop the file here.">
          <input ref={fileRef} type="file" accept=".xlsx,.json,.csv,application/json,text/csv" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
          <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
            <Upload /> Import file
          </Button>
        </Row>
        </div>
        <Row label="Restore points" status={lastBackupTime() ? `Last saved ${timeAgo(lastBackupTime()!)}` : undefined} hint="Saved in this browser after every change (one an hour, 5 kept) and before big changes, and copied to the backup folder when there is one.">
          <Switch checked={s.autoBackup || usingMemoryFallback} disabled={usingMemoryFallback} onCheckedChange={(autoBackup) => updateSettings({ autoBackup })} aria-label="Automatic backup" />
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              await writeSnapshot(true);
              setSnapshots(listSnapshots());
              toast('Snapshot saved', { tone: 'success' });
            }}
          >
            <History /> Snapshot now
          </Button>
        </Row>
        <RestorePoints snapshots={snapshots} onRestore={setPending} />
        {storage && (
          <Row label="Browser storage" status={`${mb(storage.usage)} used of ${mb(storage.quota)} available${storage.persisted ? ' · persistent' : ''}`}>
            {!storage.persisted && navigator.storage?.persist && (
              <Button
                variant="outline"
                size="sm"
                onClick={async () => {
                  const ok = await navigator.storage.persist();
                  setStorage((x) => x && { ...x, persisted: ok });
                  toast(ok ? 'Storage marked persistent' : 'The browser declined persistent storage', { tone: ok ? 'success' : 'error' });
                }}
              >
                <HardDrive /> Make persistent
              </Button>
            )}
          </Row>
        )}
        <Row label="Start fresh" status="Clear everything, including the sample data, and set up your own goal and projects. A restore point is kept.">
          <Button size="sm" onClick={openStartFresh}>
            <Sparkles /> Start fresh
          </Button>
        </Row>
        <Row label="Sample data" hint="Adds the AI/ML roadmap, pricing software, certification and career examples.">
          <Button variant="outline" size="sm" onClick={() => void seedSampleData().then(() => { updateSettings({ sampleData: true }); toast('Sample data added', { tone: 'success' }); })}>
            <Sparkles /> Load sample data
          </Button>
        </Row>
        <Row label="Delete all data" status="Removes every project, task, goal, note, time entry and saved login from this browser.">
          <Button variant="destructive" size="sm" onClick={() => setConfirmClear(true)}>
            <Trash2 /> Delete everything
          </Button>
        </Row>
      </Section>

      <UpdatesSection />

      {!isDesktop && (
        <Section icon={<Smartphone />} title="Install app" description="Install Sundial as an app for offline use, its own window and a home-screen icon.">
          {__STANDALONE__ ? (
            <p className="text-xs text-muted-foreground">You are using the standalone offline file. To install as an app, open the hosted version and use Install.</p>
          ) : install.installed ? (
            <p className="text-xs text-emerald-600 dark:text-emerald-400">Sundial is running as an installed app.</p>
          ) : (
            <Row label="Install Sundial" status={install.available ? 'Your browser supports one-click install.' : 'Use your browser menu: Install app (Chrome/Edge) or Share → Add to Home Screen (Safari).'}>
              <Button size="sm" disabled={!install.available} onClick={() => void install.install()}>
                <Laptop /> Install
              </Button>
            </Row>
          )}
          <p className="text-[0.7rem] text-muted-foreground">
            Sundial {__APP_VERSION__} · {__STANDALONE__ ? 'standalone build' : 'web build'} · storage: {usingMemoryFallback ? 'LocalStorage compatibility mode' : 'IndexedDB'}
          </p>
        </Section>
      )}

      <Dialog open={!!pending} onOpenChange={(o) => !o && setPending(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Restore backup</DialogTitle>
            <DialogDescription>
              {pending && `${pending.projects.length} projects, ${pending.tasks.length} tasks, ${pending.notes?.length ?? 0} notes · exported ${formatDate(pending.exportedAt, 'd MMM yyyy, HH:mm')}`}
            </DialogDescription>
          </DialogHeader>
          <p className="px-4 pb-4 text-xs text-muted-foreground">Merge keeps your current data and adds or updates records from the file. Replace deletes current data first.</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPending(null)}>
              Cancel
            </Button>
            <Button variant="secondary" onClick={() => void importBackup(pending!, 'merge').then(() => { setPending(null); toast('Backup merged', { tone: 'success' }); })}>
              Merge
            </Button>
            <Button variant="destructive" onClick={() => void importBackup(pending!, 'replace').then(() => { setPending(null); toast('Backup restored', { tone: 'success' }); })}>
              Replace all
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmClear} onOpenChange={(o) => { setConfirmClear(o); if (!o) setAlsoClearDiskBackups(false); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete all data?</DialogTitle>
            <DialogDescription>A snapshot is saved first, so you can restore it from Data & backups.</DialogDescription>
          </DialogHeader>
          {isDesktop && (
            <label className="flex items-start gap-2.5 px-4 pb-3 text-xs text-muted-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={alsoClearDiskBackups}
                onChange={(e) => setAlsoClearDiskBackups(e.target.checked)}
                className="mt-0.5 accent-[var(--destructive)]"
              />
              <span>Also delete all backup files saved on {thisDevice} (cannot be undone; prevents deleted data from being restored later).</span>
            </label>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmClear(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={async () => {
                loginsVault.lock();
                await startFresh(true);
                if (isDesktop && alsoClearDiskBackups) await clearNativeBackups();
                updateSettings({ sampleData: false });
                setSnapshots(listSnapshots());
                setConfirmClear(false);
                setAlsoClearDiskBackups(false);
                toast('All data deleted', { description: alsoClearDiskBackups ? `Local data and backup files on ${thisDevice} were removed.` : 'A snapshot was kept in backups.' });
              }}
            >
              Delete everything
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Dedicated Updates section for Desktop, Web/PWA, and Standalone HTML with zero-data-loss guarantees. */
function UpdatesSection() {
  const s = useSettings((x) => x);
  const status = useUpdater((x) => x.status);
  const update = useUpdater((x) => x.update);
  const updateError = useUpdater((x) => x.error);
  const legacyApp = useUpdater((x) => x.legacyApp);
  const pwaNeedRefresh = useUpdater((x) => x.pwaNeedRefresh);
  const pwaApply = useUpdater((x) => x.pwaApply);
  const [removingLegacy, setRemovingLegacy] = useState(false);

  const checking = status === 'checking';
  const busy = status === 'backing-up' || status === 'downloading' || status === 'installing';
  const runtimeLabel = isDesktop
    ? desktopOS === 'mac'
      ? 'Mac desktop app'
      : desktopOS === 'windows'
        ? 'Windows desktop app'
        : 'Desktop app'
    : __STANDALONE__
      ? 'Standalone offline HTML'
      : 'Web / PWA app';

  const statusText =
    checking
      ? 'Checking for updates…'
      : status === 'available' && update
        ? `Version ${update.version} is available.`
        : pwaNeedRefresh
          ? 'A newer web version is ready to reload.'
          : status === 'error' && !update
            ? `Could not check for updates (${updateError}).`
          : status === 'up-to-date'
            ? `You are on the latest version (v${__APP_VERSION__}).`
            : `Current version: v${__APP_VERSION__} (${runtimeLabel}).`;

  return (
    <Section
      icon={<RefreshCw />}
      title="Updates"
      description="Update Sundial without losing any data. A safety backup is always saved before updating."
    >
      <Row label={`Sundial v${__APP_VERSION__}`} status={statusText}>
        <Button
          variant="outline"
          size="sm"
          disabled={checking || busy}
          onClick={() =>
            void checkUpdatesNow(true).then((next) => {
              if (next) toast(`Version ${next.version} is available`, { tone: 'success' });
              else if (updaterStore.get().status === 'error') toast('Could not check for updates', { tone: 'error', description: updaterStore.get().error ?? undefined });
              else if (updaterStore.get().pwaNeedRefresh) toast('A newer version is ready to reload', { tone: 'success' });
              else toast(`You are up to date (v${__APP_VERSION__})`, { tone: 'success' });
            })
          }
        >
          <RefreshCw className={checking ? 'animate-spin' : undefined} />
          {checking ? 'Checking…' : 'Check for updates'}
        </Button>
      </Row>

      {isDesktop && (
        <Row
          label="Check for updates automatically"
          hint="Checks once a day and notifies you when a newer version is ready. Turn off for a strictly offline desktop app."
        >
          <Switch
            checked={s.autoCheckUpdates}
            onCheckedChange={(autoCheckUpdates) => updateSettings({ autoCheckUpdates })}
            aria-label="Check for updates automatically"
          />
        </Row>
      )}

      {isDesktop && update && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-primary/30 bg-primary/5 p-3 text-xs">
          <ShieldCheck className="size-4 shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <p className="font-medium">Version {update.version} is ready</p>
            <p className="text-[0.72rem] text-muted-foreground">
              {update.checkError && update.canAutoInstall
                ? `The update server did not answer the first time (${update.checkError}). Update now tries again. Your data stays.`
                : update.canAutoInstall
                ? 'Saves a pre-update backup to disk, installs the signed update in place, and restarts automatically.'
                : 'This version has no in-app update. Download the installer. Your data stays.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => void openReleasePage(update.url)}>
              <Download /> Installer
            </Button>
            {update.canAutoInstall ? (
              <Button size="sm" disabled={busy} onClick={() => { openUpdateDialog(); void runBackupAndInstallUpdate(); }}>
                <RefreshCw className={busy ? 'animate-spin' : undefined} /> Backup &amp; Update now
              </Button>
            ) : (
              <Button size="sm" onClick={openUpdateDialog}>
                Update details
              </Button>
            )}
          </div>
        </div>
      )}

      {!isDesktop && !__STANDALONE__ && pwaNeedRefresh && pwaApply && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-primary/30 bg-primary/5 p-3 text-xs">
          <ShieldCheck className="size-4 shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <p className="font-medium">New version ready</p>
            <p className="text-[0.72rem] text-muted-foreground">Saves a snapshot and reloads into the latest version. Your data stays untouched.</p>
          </div>
          <Button size="sm" onClick={() => void pwaApply()}>
            <RefreshCw /> Backup &amp; Reload
          </Button>
        </div>
      )}

      {!isDesktop && __STANDALONE__ && update && (
        <div className="space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-xs">
          <div className="flex items-center gap-2 font-medium">
            <ShieldCheck className="size-4 text-primary" />
            <span>Safe update to v{update.version} (Standalone HTML)</span>
          </div>
          <p className="text-[0.72rem] text-muted-foreground">
            1. Save a safety JSON backup. 2. Download the latest HTML file and replace your old file in the same folder (or drop the backup JSON into Import above if the new file opens empty).
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => void downloadJSONBackup()}>
              <Download /> 1. Save backup JSON
            </Button>
            <Button size="sm" onClick={() => window.open(STANDALONE_DOWNLOAD_URL, '_blank', 'noopener,noreferrer')}>
              <Download /> 2. Download latest HTML
            </Button>
          </div>
        </div>
      )}

      {isDesktop && legacyApp?.exists && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-muted/40 p-3 text-xs">
          <div className="min-w-0 flex-1">
            <p className="font-medium">Old SS app detected</p>
            <p className="text-[0.72rem] text-muted-foreground">
              {legacyApp.canAutoRemove
                ? 'All your data is already safely in Sundial. You can move the old SS.app to Trash so you do not open it by mistake.'
                : 'All your data is already safely in Sundial. You can uninstall the old SS entry in Windows Settings › Installed Apps (leave app data unchecked).'}
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            disabled={removingLegacy}
            onClick={async () => {
              setRemovingLegacy(true);
              try {
                const res = await removeLegacyApp();
                if (res === 'trashed' || res === 'already_removed') {
                  updaterStore.set({ legacyApp: { exists: false, path: null, canAutoRemove: false } });
                  toast('Old SS.app moved to Trash', { tone: 'success' });
                } else if (res === 'opened_finder') {
                  toast('Opened Applications in Finder', { description: 'Drag SS.app to Trash to finish cleanup.' });
                } else if (res === 'opened_settings') {
                  toast('Opened Installed Apps', { description: 'Uninstall old SS and leave app data unchecked.' });
                }
              } catch (e) {
                toast('Could not remove old SS app', { tone: 'error', description: e instanceof Error ? e.message : String(e) });
              } finally {
                setRemovingLegacy(false);
              }
            }}
          >
            {legacyApp.canAutoRemove ? 'Move old SS.app to Trash' : 'Open Installed Apps'}
          </Button>
        </div>
      )}
      {isDesktop && (
        <p className="text-[0.7rem] text-muted-foreground">
          Sundial {__APP_VERSION__} · {desktopOS === 'mac' ? 'Mac app' : desktopOS === 'windows' ? 'Windows app' : 'desktop app'} · storage: {usingMemoryFallback ? 'LocalStorage compatibility mode' : 'IndexedDB'}
        </p>
      )}
    </Section>
  );
}

/** One list of every copy: restore points in this browser, and the files in the backup folder. */
function RestorePoints({ snapshots, onRestore }: { snapshots: ReturnType<typeof listSnapshots>; onRestore: (b: BackupFile) => void }) {
  const folder = useFolderBackup();
  const [files, setFiles] = useState<FolderFile[]>([]);
  const [macFiles, setMacFiles] = useState<NativeBackupFile[]>([]);
  const [all, setAll] = useState(false);
  useEffect(() => {
    if (isDesktop) void listNativeBackups().then(setMacFiles, () => setMacFiles([]));
  }, [snapshots.length]);
  const savedAt = folder.status === 'on' ? folder.savedAt : null;
  useEffect(() => {
    if (folder.status === 'on') void listFolderFiles().then(setFiles);
    else setFiles([]);
  }, [folder.status, savedAt, snapshots.length]);
  type Item = { key: string; at: Date; where: string; what: string; restore: () => Promise<void> };
  const items: Item[] = [
    ...snapshots.map((snap) => ({
      key: snap.key,
      at: new Date(snap.savedAt),
      where: 'This browser',
      what: `${snap.projects} projects · ${snap.tasks} tasks`,
      restore: async () => {
        const b = readSnapshot(snap.key);
        if (b) onRestore(b);
      },
    })),
    ...files.map((f) => ({
      key: f.name,
      at: f.at,
      where: 'Backup folder',
      what: f.kind === 'teamos' ? 'Team OS' : f.kind === 'restore' ? 'Restore point' : 'Daily backup',
      restore: async () => {
        const data = (await readFolderFile(f.name).catch((e: unknown) => {
          if (e instanceof WrongPassphrase) toast('This file is encrypted', { description: 'Enter its passphrase under Sync between devices first.', tone: 'error' });
          return undefined;
        })) as { app?: string; data?: unknown } | null | undefined;
        if (data === undefined) return;
        if (f.kind === 'teamos') {
          if (!data?.data) return void toast('That file could not be read', { tone: 'error' });
          const prev = restoreTeamOSLocal(data.data);
          toast('Team OS restored on this device', { description: 'Its previous data is kept as a Team OS snapshot.', action: { label: 'Undo', onClick: () => undoTeamOSRestore(prev) } });
        } else if (isBackupFile(data)) onRestore(data);
        else toast('That file is not a Sundial backup', { tone: 'error' });
      },
    })),
    ...macFiles.map((f) => ({
      key: `mac:${f.name}`,
      at: new Date(f.modified),
      where: thisDevice[0].toUpperCase() + thisDevice.slice(1),
      what: f.kind === 'pre-update' ? 'Before an update' : f.kind === 'before-sync' ? 'Before a merge' : 'Daily backup',
      restore: async () => {
        const data: unknown = await readNativeBackup(f.name).then((t) => JSON.parse(t) as unknown, () => null);
        if (isBackupFile(data)) onRestore(data);
        else toast('That file is not a Sundial backup', { tone: 'error' });
      },
    })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());
  if (!items.length) return null;
  const shown = all ? items : items.slice(0, 6);
  return (
    <div className="divide-y rounded-lg border">
      {shown.map((it) => (
        <div key={it.key} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-2 text-xs">
          <History className="size-3.5 text-muted-foreground" />
          <span className="min-w-36 flex-1">{formatDate(it.at.toISOString(), 'EEE d MMM, HH:mm')}</span>
          <span className="text-muted-foreground">
            {it.what} · {it.where}
          </span>
          <Button variant="ghost" size="sm" onClick={() => void it.restore()}>
            <RotateCcw /> Restore
          </Button>
        </div>
      ))}
      {items.length > 6 && (
        <button className="w-full px-3 py-1.5 text-left text-xs text-primary hover:underline cursor-pointer" onClick={() => setAll((a) => !a)}>
          {all ? 'Show fewer' : `Show all ${items.length}`}
        </button>
      )}
    </div>
  );
}
