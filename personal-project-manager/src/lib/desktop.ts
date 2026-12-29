/**
 * SS as a Mac app (the Tauri shell in `desktop/`).
 *
 * The same web build runs inside the app. When it does, these helpers talk to the small Rust side
 * (desktop/src-tauri/src/lib.rs) so that:
 *  - a backup file is written to the Mac's disk after every change (one a day, 30 kept), outside
 *    the app's web storage, so no update, reinstall or storage reset can lose the data;
 *  - a "before update" backup is written the first time a new version starts;
 *  - exports (JSON, CSV) are saved to the Downloads folder, since the app has no browser download bar;
 *  - the app can say when a newer version is on GitHub.
 *
 * In a normal browser every helper here does nothing, so the web and standalone builds are unchanged.
 */
import { format } from 'date-fns';
import type { BackupFile } from '@/types/models';

declare const __APP_VERSION__: string;
export const APP_VERSION = __APP_VERSION__;

type Invoke = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
const internals = () => (window as unknown as { __TAURI_INTERNALS__?: { invoke: Invoke } }).__TAURI_INTERNALS__;

/** True inside the desktop app (Mac or Windows). */
export const isDesktop = typeof window !== 'undefined' && !!internals();

/** Which desktop: wording such as "this Mac" / "this PC", Finder / File Explorer, ⌘Q. */
export const desktopOS: 'mac' | 'windows' | 'other' =
  typeof navigator === 'undefined' ? 'other' : /Mac/.test(navigator.platform) ? 'mac' : /Win/.test(navigator.platform) ? 'windows' : 'other';
export const thisDevice = desktopOS === 'mac' ? 'this Mac' : desktopOS === 'windows' ? 'this PC' : 'this computer';
export const fileManager = desktopOS === 'mac' ? 'Finder' : desktopOS === 'windows' ? 'File Explorer' : 'your files';

function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const t = internals();
  if (!t) return Promise.reject(new Error('Not running in the desktop app'));
  return t.invoke<T>(cmd, args);
}

const VERSION_KEY = 'orbit:app-version';
const PRE_UPDATE_KEY = 'orbit:backup:pre-update';
const NATIVE_SAVED_KEY = 'orbit:native-backup:savedAt';

/**
 * Run once at start, before the database opens. If this is a new version, keep a copy of the
 * last snapshot the previous version wrote: in LocalStorage (web and app) and, in the app, as a file
 * on disk. Returns the previous version when it changed.
 */
export async function keepPreUpdateCopy(latestSnapshotJSON: string | null): Promise<string | null> {
  let previous: string | null = null;
  try {
    previous = localStorage.getItem(VERSION_KEY);
  } catch {
    return null;
  }
  if (previous === APP_VERSION) return null;
  if (previous && latestSnapshotJSON) {
    try {
      localStorage.setItem(PRE_UPDATE_KEY, latestSnapshotJSON);
    } catch {
      /* quota: the file copy below still runs */
    }
    if (isDesktop) {
      await invoke('save_backup', { kind: 'pre-update', label: `from-${previous}-to-${APP_VERSION}`, json: latestSnapshotJSON }).catch(() => undefined);
    }
  }
  return previous;
}

/** Record that this version has started cleanly (call after the database opened). */
export function markVersionStarted(): void {
  try {
    localStorage.setItem(VERSION_KEY, APP_VERSION);
  } catch {
    /* ignore */
  }
}

/** The daily backup file on the device's disk. Accepts a backup factory or pre-serialised JSON. No-op in a browser. */
export async function writeNativeBackup(backup: (() => Promise<unknown>) | string): Promise<boolean> {
  if (!isDesktop) return false;
  try {
    const json = typeof backup === 'string' ? backup : JSON.stringify(await backup());
    await invoke('save_backup', { kind: 'daily', label: format(new Date(), 'yyyy-MM-dd'), json });
    localStorage.setItem(NATIVE_SAVED_KEY, new Date().toISOString());
    return true;
  } catch {
    return false;
  }
}

/** Delete all on-disk backup files and shown-reminder state. No-op in a browser. */
export function clearNativeBackups(): Promise<number> {
  return isDesktop ? invoke<number>('clear_backups') : Promise.resolve(0);
}

export function nativeBackupSavedAt(): string | null {
  try {
    return localStorage.getItem(NATIVE_SAVED_KEY);
  } catch {
    return null;
  }
}

export interface NativeBackupFile {
  name: string;
  kind: 'daily' | 'pre-update' | 'before-sync';
  modified: string;
  bytes: number;
}

export function listNativeBackups(): Promise<NativeBackupFile[]> {
  return isDesktop ? invoke<NativeBackupFile[]>('list_backups') : Promise.resolve([]);
}

export function readNativeBackup(name: string): Promise<string> {
  return invoke<string>('read_backup', { name });
}

/** Raw JSON string of the newest backup file on disk, for pre-update copies when LocalStorage is full. */
export async function newestNativeBackupRaw(): Promise<string | null> {
  if (!isDesktop) return null;
  try {
    const files = await listNativeBackups();
    if (!files.length) return null;
    return await readNativeBackup(files[0].name);
  } catch {
    return null;
  }
}

/** The newest backup file on disk that holds data (daily or pre-update), parsed; null outside the app. */
export async function newestNativeBackup(): Promise<{ name: string; backup: BackupFile } | null> {
  if (!isDesktop) return null;
  try {
    for (const f of await listNativeBackups()) {
      const parsed = JSON.parse(await readNativeBackup(f.name)) as BackupFile;
      if (parsed?.app === 'orbit' && (parsed.projects?.length || parsed.tasks?.length || parsed.keyring?.length)) return { name: f.name, backup: parsed };
    }
  } catch {
    /* fall through: nothing usable */
  }
  return null;
}

/* ------------------------------------------------------------- notifications and reminders */

export interface ScheduledReminder {
  /** Unique per reminder and time: a reminder shows once per key. */
  key: string;
  /** Milliseconds since 1970. */
  at: number;
  title: string;
  body: string;
}

/** Hand the app the full list of upcoming reminders; it shows them even with the window closed. */
export function scheduleReminders(items: ScheduledReminder[]): Promise<void> {
  return isDesktop ? invoke<void>('schedule_reminders', { items }).catch(() => undefined) : Promise.resolve();
}

/** A Mac notification right now. */
export function notifyNow(title: string, body: string): Promise<void> {
  return invoke('notify_now', { title, body });
}

/** "Open Orbit when I log in" (it opens hidden, just to keep reminders coming). */
export const loginItem = {
  isEnabled: () => invoke<boolean>('plugin:autostart|is_enabled'),
  set: (on: boolean) => invoke<void>(on ? 'plugin:autostart|enable' : 'plugin:autostart|disable'),
};

/** Show the backups folder in Finder. */
export function openBackupFolder(): Promise<void> {
  return invoke('open_backup_folder');
}

/** Bytes as base64, in steps, since a large file does not fit in one call. */
export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** Save an export to ~/Downloads and show it in Finder. Returns the saved path. Excel, Word and picture files travel as base64. */
export async function saveToDownloads(filename: string, content: string | Blob): Promise<string> {
  const text = typeof content === 'string' ? content : /\.(?:xlsx|docx|png)$/i.test(filename) ? toBase64(new Uint8Array(await content.arrayBuffer())) : await content.text();
  return invoke<string>('save_download', { filename, content: text });
}

/** Save a file attached to a task to the Downloads folder. */
export async function saveAttachment(filename: string, content: Blob): Promise<string> {
  return invoke<string>('save_attachment', { filename, content: toBase64(new Uint8Array(await content.arrayBuffer())) });
}

/** Put a password on the clipboard: kept out of clipboard histories, and cleared after `seconds` if it is still there. */
export function copySecretNative(text: string, seconds: number): Promise<void> {
  return invoke<void>('copy_secret', { text, seconds });
}

/** Open a web or email link in the person's own browser or mail app. The caller checks it is a safe link. */
export function openWebLink(href: string): void {
  if (isDesktop) {
    void invoke('open_web_link', { url: href }).catch(() => import('@/store/toast').then(({ toast }) => toast('Could not open the link', { description: href, tone: 'error' })));
    return;
  }
  const a = document.createElement('a');
  a.href = href;
  a.target = '_blank';
  a.rel = 'noreferrer noopener';
  a.click();
}

/**
 * The desktop app opens no second window, so a link that asks for a new tab would do nothing there:
 * send every one to the person's browser instead. Call once at start.
 */
export function sendWebLinksToBrowser(): void {
  if (!isDesktop) return;
  document.addEventListener('click', (e) => {
    const a = (e.target as Element | null)?.closest?.<HTMLAnchorElement>('a[target="_blank"]');
    if (!a || e.defaultPrevented || a.isContentEditable || !/^(https?|mailto):/i.test(a.href)) return;
    e.preventDefault();
    openWebLink(a.href);
  });
}

/** Print the page, or save it as a PDF. `title` is the suggested file name. */
export async function printPage(title?: string): Promise<void> {
  const before = document.title;
  if (title) document.title = title;
  try {
    // In a browser this waits for the print window; the desktop app answers with a promise.
    await (window.print() as void | Promise<void>);
  } catch {
    const { toast } = await import('@/store/toast');
    toast('Could not print', { tone: 'error' });
  } finally {
    document.title = before;
  }
}

/** Open a GitHub page in the default browser (the Rust side only allows this repository's pages). */
export function openReleasePage(url: string): Promise<void> {
  return invoke('open_release_page', { url });
}

export const STANDALONE_DOWNLOAD_URL =
  'https://satish-blip.github.io/Efficiency-Organisation_Projects/personal-project-manager/download/orbit-standalone.html';

export function directInstallerUrl(): string {
  const base = 'https://github.com/satish-blip/Efficiency-Organisation_Projects/releases/latest/download';
  if (desktopOS === 'mac') return `${base}/Sundial-mac.dmg`;
  if (desktopOS === 'windows') return `${base}/Sundial-windows-setup.exe`;
  return 'https://github.com/satish-blip/Efficiency-Organisation_Projects/releases/latest';
}

/** The file a person needs from a release on this computer; null when any release will do (web). */
const installerName = desktopOS === 'mac' ? 'Sundial-mac.dmg' : desktopOS === 'windows' ? 'Sundial-windows-setup.exe' : null;

export interface GitHubRelease {
  tag_name: string;
  html_url: string;
  body?: string;
  published_at?: string;
  draft: boolean;
  prerelease: boolean;
  assets?: { name: string; browser_download_url: string }[];
}

/**
 * The newest release above `current`. With an installer name, only releases that already hold that
 * file count: a release still being built must not be offered, since its download does not exist yet.
 */
export function newestRelease(releases: readonly GitHubRelease[], current: string, installer: string | null): { version: string; url: string; release: GitHubRelease } | null {
  let best: { version: string; url: string; release: GitHubRelease } | null = null;
  for (const r of releases) {
    if (r.draft || r.prerelease || !/^(Sundial|SS|orbit)-v\d/.test(r.tag_name)) continue;
    const version = r.tag_name.replace(/^(Sundial|SS|orbit)-v/, '');
    const url = installer ? r.assets?.find((a) => a.name === installer)?.browser_download_url : r.html_url;
    if (url && compareVersions(version, best?.version ?? current) > 0) best = { version, url, release: r };
  }
  return best;
}

export interface DesktopUpdateInfo {
  version: string;
  currentVersion: string;
  notes: string;
  pubDate: string | null;
  url: string;
  canAutoInstall: boolean;
  /** Why the signed updater could not be reached, when the version came from the releases list instead. */
  checkError?: string;
}

export interface UpdateProgress {
  stage: 'idle' | 'checking' | 'downloading' | 'installing' | 'restarting' | 'cancelled' | 'error';
  downloaded: number;
  total: number | null;
  error: string | null;
}

export interface LegacyAppInfo {
  exists: boolean;
  path: string | null;
  canAutoRemove: boolean;
}

interface NativeUpdateInfo {
  version: string;
  currentVersion: string;
  notes: string | null;
  pubDate: string | null;
}

export function checkNativeUpdater(): Promise<NativeUpdateInfo | null> {
  return isDesktop ? invoke<NativeUpdateInfo | null>('check_app_update') : Promise.resolve(null);
}

export function installNativeUpdate(): Promise<void> {
  return invoke<void>('install_app_update');
}

export function getUpdateProgress(): Promise<UpdateProgress> {
  return invoke<UpdateProgress>('get_update_progress');
}

export function cancelNativeUpdate(): Promise<boolean> {
  return isDesktop ? invoke<boolean>('cancel_app_update').catch(() => false) : Promise.resolve(false);
}

export function checkLegacyApp(): Promise<LegacyAppInfo> {
  return isDesktop
    ? invoke<LegacyAppInfo>('check_legacy_app').catch(() => ({ exists: false, path: null, canAutoRemove: false }))
    : Promise.resolve({ exists: false, path: null, canAutoRemove: false });
}

export function removeLegacyApp(): Promise<string> {
  return invoke<string>('remove_legacy_app');
}

export function writePreUpdateBackup(targetVersion: string, json: string): Promise<string> {
  return invoke<string>('save_backup', {
    kind: 'pre-update',
    label: `from-${APP_VERSION}-to-${targetVersion}`,
    json,
  });
}

/** The restore point kept on disk before a Smart Merge. */
export async function writeBeforeSyncBackup(json: string): Promise<boolean> {
  if (!isDesktop) return false;
  return invoke<string>('save_backup', { kind: 'before-sync', label: format(new Date(), 'yyyy-MM-dd-HHmmss'), json }).then(
    () => true,
    () => false,
  );
}

/** The Sync Folder on disk. The Rust side only opens the folder picked in the system's own picker. */
export const nativeSync = {
  choose: () => invoke<string | null>('sync_choose_folder'),
  folder: () => invoke<string | null>('sync_folder'),
  forget: () => invoke<void>('sync_forget_folder'),
  list: async () => (await invoke<{ name: string; modified: string; bytes: number }[]>('sync_list')).map((f) => ({ ...f, modified: Date.parse(f.modified) })),
  read: (name: string) => invoke<string>('sync_read', { name }),
  write: (name: string, json: string) => invoke<void>('sync_write', { name, json }),
};

const RELEASES_API = 'https://api.github.com/repos/satish-blip/Efficiency-Organisation_Projects/releases?per_page=20';

/** Compare dotted versions: 1 when a is newer than b. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

/**
 * Check for a newer release.
 * On desktop: asks the signed updater, twice if need be, then the GitHub releases list. A version
 * found in the list can still be installed in place when it has an update file, because installing
 * asks the signed updater again; `checkError` says why the first two tries failed.
 * Throws when nothing could be reached, so that is never shown as "up to date".
 * On standalone HTML: pass `{ includeWeb: true }` from an explicit user click.
 */
export async function checkForUpdate(opts?: { includeWeb?: boolean }): Promise<DesktopUpdateInfo | null> {
  if (!isDesktop && !opts?.includeWeb) return null;
  let checkError: string | undefined;
  if (isDesktop) {
    try {
      const native = await checkNativeUpdater().catch(async () => {
        await new Promise((done) => setTimeout(done, 1500));
        return checkNativeUpdater();
      });
      if (native && compareVersions(native.version, APP_VERSION) > 0) {
        return {
          version: native.version,
          currentVersion: native.currentVersion || APP_VERSION,
          notes: native.notes ?? '',
          pubDate: native.pubDate ?? null,
          url: directInstallerUrl(),
          canAutoInstall: true,
        };
      }
      // Native updater succeeded and confirmed we are up to date — skip redundant API call.
      return null;
    } catch (e) {
      checkError = e instanceof Error ? e.message : String(e);
    }
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12_000);
  try {
    const res = await fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' }, signal: ctrl.signal });
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
    const found = newestRelease((await res.json()) as GitHubRelease[], APP_VERSION, isDesktop ? installerName : null);
    return found && { version: found.version, currentVersion: APP_VERSION, notes: found.release.body ?? '', pubDate: found.release.published_at ?? null, url: found.url, canAutoInstall: isDesktop && !!found.release.assets?.some((a) => a.name === 'latest.json'), checkError };
  } catch (e) {
    throw new Error(checkError ?? (e instanceof Error ? e.message : String(e)));
  } finally {
    clearTimeout(timer);
  }
}
