//! Orbit's Mac app.
//!
//! The window runs Orbit's single-file web build. Orbit keeps its data in the window's own
//! storage (IndexedDB), which macOS keeps under this app's identifier, so replacing the app with a
//! newer version leaves it in place. As a second line of defence, the commands below let Orbit
//! write plain JSON backup files to disk:
//!
//!   ~/Library/Application Support/io.github.satishblip.orbit/Backups/
//!     orbit-backup-YYYY-MM-DD.json            one a day, rewritten during the day, last 30 kept
//!     orbit-before-update-from-A-to-B.json    written the first time a new version starts, last 20 kept
//!     orbit-before-sync-YYYY-MM-DD-HHmmss.json  written before a Smart Merge from the sync folder, last 10 kept
//!
//! NEVER change `identifier` in tauri.conf.json: it names both folders above, so a new identifier
//! would start an empty Orbit (the old data would still be on disk, but the app would not see it).

mod clipboard;
mod reminders;
mod sync;

use base64::Engine;
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Write;
use std::path::PathBuf;
use std::process::Command;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::SystemTime;
use tauri::{AppHandle, Manager};
use tauri_plugin_updater::UpdaterExt;

#[cfg(unix)]
use std::os::unix::fs::PermissionsExt;

static TMP_COUNTER: AtomicU64 = AtomicU64::new(0);
static HIDE_GEN: AtomicU64 = AtomicU64::new(0);

fn should_complete_deferred_hide(expected_gen: u64, current_gen: u64) -> bool {
    expected_gen == current_gen
}

#[derive(Deserialize)]
struct BackupHeader {
    app: String,
}

const DAILY_PREFIX: &str = "orbit-backup-";
const PRE_UPDATE_PREFIX: &str = "orbit-before-update-";
const PRE_SYNC_PREFIX: &str = "orbit-before-sync-";
const KEEP_DAILY: usize = 30;
const KEEP_PRE_UPDATE: usize = 20;
const KEEP_PRE_SYNC: usize = 10;
/// Only this repository's pages may be opened from the app (used for "a new version is out").
const RELEASES_PREFIX: &str = "https://github.com/satish-blip/Efficiency-Organisation_Projects/releases";

fn backup_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("Backups");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

/// A label becomes part of a file name: keep only safe characters.
fn clean(label: &str) -> String {
    label
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '.' | '_'))
        .take(80)
        .collect()
}

/// Write to a unique temporary file first and then rename it, so a crash or concurrent write
/// never leaves a half-written backup in place of a good one.
fn write_atomic(path: &PathBuf, text: &str) -> Result<(), String> {
    let seq = TMP_COUNTER.fetch_add(1, Ordering::Relaxed);
    let pid = std::process::id();
    let file_name = path.file_name().and_then(|n| n.to_str()).unwrap_or("backup");
    let tmp = path.with_file_name(format!("{file_name}.{pid}.{seq}.tmp"));
    {
        let mut f = fs::File::create(&tmp).map_err(|e| e.to_string())?;
        #[cfg(unix)]
        {
            let _ = f.set_permissions(fs::Permissions::from_mode(0o600));
        }
        f.write_all(text.as_bytes()).map_err(|e| e.to_string())?;
        f.sync_all().map_err(|e| e.to_string())?;
    }
    fs::rename(&tmp, path).map_err(|e| e.to_string())
}

fn is_valid_backup_json(json: &str) -> Result<(), String> {
    let header: BackupHeader = serde_json::from_str(json).map_err(|e| format!("Not valid JSON: {e}"))?;
    if header.app != "orbit" {
        return Err("Not an Orbit backup".into());
    }
    Ok(())
}

fn is_valid_backup_name(name: &str) -> bool {
    clean(name) == name
        && name.ends_with(".json")
        && (name.starts_with(DAILY_PREFIX) || name.starts_with(PRE_UPDATE_PREFIX) || name.starts_with(PRE_SYNC_PREFIX))
}

fn has_allowed_export_ext(name: &str) -> bool {
    let Some((stem, ext)) = name.rsplit_once('.') else {
        return false;
    };
    if stem.is_empty() || stem.chars().all(|c| c == '.') {
        return false;
    }
    matches!(ext.to_ascii_lowercase().as_str(), "json" | "csv" | "md" | "txt" | "ics" | "xlsx" | "docx" | "png" | "svg" | "mmd")
}

/// The bytes of an export. Excel, Word and picture files arrive as base64 and must start the way
/// those files do: .xlsx and .docx are zip files inside.
fn export_bytes(name: &str, content: String) -> Result<Vec<u8>, String> {
    let ext = name.rsplit_once('.').map(|(_, e)| e.to_ascii_lowercase()).unwrap_or_default();
    let magic: &[u8] = match ext.as_str() {
        "xlsx" | "docx" => b"PK\x03\x04",
        "png" => b"\x89PNG\r\n\x1a\n",
        _ => return Ok(content.into_bytes()),
    };
    let bytes = base64::engine::general_purpose::STANDARD.decode(content).map_err(|e| e.to_string())?;
    if !bytes.starts_with(magic) {
        return Err(format!("Not a .{ext} file"));
    }
    Ok(bytes)
}

/// The kinds of file a task attachment may be saved as: documents, pictures, sound, video and
/// archives. Never something that runs when it is opened.
const ATTACHMENT_EXTS: &[&str] = &[
    "pdf", "txt", "md", "rtf", "csv", "tsv", "json", "ics", "eml", "msg", "doc", "docx", "xls", "xlsx", "ppt", "pptx",
    "odt", "ods", "odp", "pages", "numbers", "key", "png", "jpg", "jpeg", "gif", "webp", "heic", "bmp", "tif", "tiff",
    "mp3", "m4a", "wav", "mp4", "mov", "zip",
];

/// A file name that keeps its spaces and accents, without anything that could change the folder.
/// None when the file is not one of the kinds above.
fn attachment_name(name: &str) -> Option<String> {
    let safe: String = name
        .chars()
        .map(|c| if c.is_control() || matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') { '-' } else { c })
        .collect();
    let (stem, ext) = safe.rsplit_once('.')?;
    let ext = ext.to_ascii_lowercase();
    if !ATTACHMENT_EXTS.contains(&ext.as_str()) {
        return None;
    }
    let stem: String = stem.trim_matches(|c: char| c == '.' || c.is_whitespace()).chars().take(80).collect();
    Some(format!("{}.{ext}", if stem.is_empty() { "attachment" } else { &stem }))
}

/// A web or email address in the form it is handed to the computer; None for anything else.
fn web_link(url: &str) -> Option<String> {
    let parsed = tauri::Url::parse(url.trim()).ok()?;
    match parsed.scheme() {
        "http" | "https" if parsed.has_host() => Some(parsed.into()),
        "mailto" => Some(parsed.into()),
        _ => None,
    }
}

fn is_safe_release_url(url: &str) -> bool {
    let Some(rest) = url.strip_prefix(RELEASES_PREFIX) else {
        return false;
    };
    if !rest.is_empty() && !matches!(rest.as_bytes()[0], b'/' | b'?' | b'#') {
        return false;
    }
    if url.contains("..") || url.contains('\\') || url.contains('@') {
        return false;
    }
    url.chars().all(|c| {
        c.is_ascii_alphanumeric()
            || matches!(c, '-' | '.' | '_' | '~' | ':' | '/' | '?' | '#' | '=' | '&' | '%' | '+')
    })
}

/// Keep the newest `keep` files that start with `prefix` (names sort by date).
fn prune(dir: &PathBuf, prefix: &str, keep: usize) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    let mut names: Vec<String> = entries
        .filter_map(|e| e.ok())
        .map(|e| e.file_name().to_string_lossy().into_owned())
        .filter(|n| n.starts_with(prefix) && n.ends_with(".json"))
        .collect();
    if names.len() <= keep {
        return;
    }
    // Daily names sort by date; pre-update names by modification time.
    names.sort_by_key(|n| {
        fs::metadata(dir.join(n))
            .and_then(|m| m.modified())
            .unwrap_or(SystemTime::UNIX_EPOCH)
    });
    for n in &names[..names.len() - keep] {
        let _ = fs::remove_file(dir.join(n));
    }
}

#[tauri::command]
async fn save_backup(app: AppHandle, kind: String, label: String, json: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        // Never write something that is not an Orbit backup over a good file.
        is_valid_backup_json(&json)?;
        let dir = backup_dir(&app)?;
        let (prefix, keep) = if kind == "pre-update" {
            (PRE_UPDATE_PREFIX, KEEP_PRE_UPDATE)
        } else if kind == "before-sync" {
            (PRE_SYNC_PREFIX, KEEP_PRE_SYNC)
        } else {
            (DAILY_PREFIX, KEEP_DAILY)
        };
        let path = dir.join(format!("{prefix}{}.json", clean(&label)));
        write_atomic(&path, &json)?;
        prune(&dir, prefix, keep);
        Ok(path.to_string_lossy().into_owned())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[derive(Serialize)]
struct BackupInfo {
    name: String,
    kind: &'static str,
    /// ISO time the file was last written.
    modified: String,
    bytes: u64,
}

fn iso(t: SystemTime) -> String {
    let secs = t.duration_since(SystemTime::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0) as i64;
    // Civil-from-days (Howard Hinnant), so no date crate is needed.
    let days = secs.div_euclid(86_400);
    let rem = secs.rem_euclid(86_400);
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + if m <= 2 { 1 } else { 0 };
    format!("{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}Z", rem / 3600, (rem % 3600) / 60, rem % 60)
}

#[tauri::command]
async fn list_backups(app: AppHandle) -> Result<Vec<BackupInfo>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dir = backup_dir(&app)?;
        let mut out = Vec::new();
        for e in fs::read_dir(&dir).map_err(|e| e.to_string())?.flatten() {
            let name = e.file_name().to_string_lossy().into_owned();
            let kind = if name.starts_with(DAILY_PREFIX) {
                "daily"
            } else if name.starts_with(PRE_UPDATE_PREFIX) {
                "pre-update"
            } else if name.starts_with(PRE_SYNC_PREFIX) {
                "before-sync"
            } else {
                continue;
            };
            if !name.ends_with(".json") {
                continue;
            }
            let meta = e.metadata().map_err(|e| e.to_string())?;
            out.push(BackupInfo {
                name,
                kind,
                modified: iso(meta.modified().unwrap_or(SystemTime::UNIX_EPOCH)),
                bytes: meta.len(),
            });
        }
        out.sort_by(|a, b| b.modified.cmp(&a.modified));
        Ok(out)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn read_backup(app: AppHandle, name: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if !is_valid_backup_name(&name) {
            return Err("Bad file name".into());
        }
        fs::read_to_string(backup_dir(&app)?.join(name)).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn clear_backups(app: AppHandle) -> Result<usize, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut removed = 0usize;
        if let Ok(dir) = backup_dir(&app) {
            if let Ok(entries) = fs::read_dir(&dir) {
                for e in entries.flatten() {
                    let name = e.file_name().to_string_lossy().into_owned();
                    if is_valid_backup_name(&name) && fs::remove_file(e.path()).is_ok() {
                        removed += 1;
                    }
                }
            }
        }
        if let Ok(app_dir) = app.path().app_data_dir() {
            let shown = app_dir.join("reminders-shown.json");
            if shown.exists() {
                let _ = fs::remove_file(shown);
            }
        }
        Ok(removed)
    })
    .await
    .map_err(|e| e.to_string())?
}

fn reveal(path: &PathBuf) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    let r = Command::new("open").arg("-R").arg(path).spawn();
    #[cfg(target_os = "windows")]
    let r = Command::new("explorer").arg(format!("/select,{}", path.display())).spawn();
    #[cfg(all(not(target_os = "macos"), not(target_os = "windows")))]
    let r = Command::new("xdg-open").arg(path.parent().unwrap_or(path)).spawn();
    r.map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command]
fn open_backup_folder(app: AppHandle) -> Result<(), String> {
    let dir = backup_dir(&app)?;
    #[cfg(target_os = "macos")]
    let r = Command::new("open").arg(&dir).spawn();
    #[cfg(not(target_os = "macos"))]
    let r = Command::new(if cfg!(windows) { "explorer" } else { "xdg-open" }).arg(&dir).spawn();
    r.map(|_| ()).map_err(|e| e.to_string())
}

/// `name` in `dir`, or "name (2)", "name (3)"… when it is taken: a file is never replaced.
fn free_path(dir: &std::path::Path, name: &str) -> PathBuf {
    let (stem, ext) = match name.rsplit_once('.') {
        Some((s, e)) => (s.to_string(), format!(".{e}")),
        None => (name.to_string(), String::new()),
    };
    let mut path = dir.join(name);
    let mut n = 2;
    while path.exists() {
        path = dir.join(format!("{stem} ({n}){ext}"));
        n += 1;
    }
    path
}

/// A file attached to a task (base64) goes to ~/Downloads too.
#[tauri::command]
async fn save_attachment(app: AppHandle, filename: String, content: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let name = attachment_name(&filename).ok_or("This kind of file can't be saved from the app")?;
        let bytes = base64::engine::general_purpose::STANDARD.decode(content).map_err(|e| e.to_string())?;
        let path = free_path(&app.path().download_dir().map_err(|e| e.to_string())?, &name);
        fs::write(&path, bytes).map_err(|e| e.to_string())?;
        let _ = reveal(&path);
        Ok(path.to_string_lossy().into_owned())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// A link in a note or on a task, opened in the person's own browser or mail app. The app's window
/// opens no other windows, so without this a click on a link does nothing.
#[tauri::command]
fn open_web_link(url: String) -> Result<(), String> {
    let url = web_link(&url).ok_or("Only web and email links can be opened")?;
    #[cfg(target_os = "macos")]
    let r = Command::new("open").arg(&url).spawn();
    // Not explorer.exe (it mishandles addresses with a ?) and not cmd (it would read & as a command).
    #[cfg(target_os = "windows")]
    let r = Command::new("rundll32").arg("url.dll,FileProtocolHandler").arg(&url).spawn();
    #[cfg(all(not(target_os = "macos"), not(target_os = "windows")))]
    let r = Command::new("xdg-open").arg(&url).spawn();
    r.map(|_| ()).map_err(|e| e.to_string())
}

/// Exports (JSON, CSV, Markdown, text, calendar, Excel, Word, pictures) go to ~/Downloads, never over an existing file.
#[tauri::command]
async fn save_download(app: AppHandle, filename: String, content: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let name = clean(&filename);
        if name.is_empty() || !has_allowed_export_ext(&name) {
            return Err("Only .json, .csv, .md, .txt, .ics, .xlsx, .docx and .png exports can be saved".into());
        }
        let bytes = export_bytes(&name, content)?;
        let dir = app.path().download_dir().map_err(|e| e.to_string())?;
        let path = free_path(&dir, &name);
        fs::write(&path, bytes).map_err(|e| e.to_string())?;
        let _ = reveal(&path);
        Ok(path.to_string_lossy().into_owned())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn open_release_page(url: String) -> Result<(), String> {
    if !is_safe_release_url(&url) {
        return Err("Only Orbit's release page can be opened".into());
    }
    #[cfg(target_os = "macos")]
    let r = Command::new("open").arg(&url).spawn();
    #[cfg(not(target_os = "macos"))]
    let r = Command::new(if cfg!(windows) { "explorer" } else { "xdg-open" }).arg(&url).spawn();
    r.map(|_| ()).map_err(|e| e.to_string())
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct AppUpdateInfo {
    version: String,
    current_version: String,
    notes: Option<String>,
    pub_date: Option<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateProgress {
    stage: String,
    downloaded: u64,
    total: Option<u64>,
    error: Option<String>,
}

impl Default for UpdateProgress {
    fn default() -> Self {
        Self {
            stage: "idle".into(),
            downloaded: 0,
            total: None,
            error: None,
        }
    }
}

#[derive(Default)]
struct UpdateState(Mutex<UpdateProgress>);

#[derive(Default)]
struct PendingUpdate(tokio::sync::Mutex<Option<tauri_plugin_updater::Update>>);

#[derive(Default)]
struct UpdateCancel(Mutex<Option<std::sync::Arc<tokio::sync::Notify>>>);

impl UpdateState {
    fn set(&self, next: UpdateProgress) {
        if let Ok(mut guard) = self.0.lock() {
            *guard = next;
        }
    }
}

#[tauri::command]
async fn check_app_update(
    app: AppHandle,
    pending: tauri::State<'_, PendingUpdate>,
) -> Result<Option<AppUpdateInfo>, String> {
    let updater = app
        .updater_builder()
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| e.to_string())?;
    let maybe = updater.check().await.map_err(|e| e.to_string())?;
    match maybe {
        Some(u) => {
            let info = AppUpdateInfo {
                version: u.version.clone(),
                current_version: u.current_version.clone(),
                notes: u.body.clone(),
                pub_date: u.date.map(|d| d.to_string()),
            };
            *pending.0.lock().await = Some(u);
            Ok(Some(info))
        }
        None => {
            *pending.0.lock().await = None;
            Ok(None)
        }
    }
}

#[tauri::command]
fn get_update_progress(state: tauri::State<'_, UpdateState>) -> UpdateProgress {
    state.0.lock().map(|g| g.clone()).unwrap_or_default()
}

#[tauri::command]
fn cancel_app_update(
    state: tauri::State<'_, UpdateState>,
    cancel: tauri::State<'_, UpdateCancel>,
) -> bool {
    if let Ok(guard) = state.0.lock() {
        if guard.stage == "installing" || guard.stage == "restarting" {
            return false;
        }
    }
    if let Ok(mut guard) = cancel.0.lock() {
        if let Some(notify) = guard.take() {
            notify.notify_waiters();
            state.set(UpdateProgress {
                stage: "cancelled".into(),
                downloaded: 0,
                total: None,
                error: None,
            });
            return true;
        }
    }
    false
}

#[tauri::command]
async fn install_app_update(
    app: AppHandle,
    state: tauri::State<'_, UpdateState>,
    pending: tauri::State<'_, PendingUpdate>,
    cancel_state: tauri::State<'_, UpdateCancel>,
) -> Result<(), String> {
    let cancel_notify = std::sync::Arc::new(tokio::sync::Notify::new());
    if let Ok(mut guard) = cancel_state.0.lock() {
        *guard = Some(cancel_notify.clone());
    }

    let cached = pending.0.lock().await.take();
    let update = match cached {
        Some(u) => {
            state.set(UpdateProgress {
                stage: "downloading".into(),
                downloaded: 0,
                total: None,
                error: None,
            });
            u
        }
        None => {
            state.set(UpdateProgress {
                stage: "checking".into(),
                downloaded: 0,
                total: None,
                error: None,
            });
            let updater = match app
                .updater_builder()
                .timeout(std::time::Duration::from_secs(20))
                .build()
            {
                Ok(u) => u,
                Err(e) => {
                    if let Ok(mut g) = cancel_state.0.lock() {
                        *g = None;
                    }
                    let msg = e.to_string();
                    state.set(UpdateProgress { stage: "error".into(), downloaded: 0, total: None, error: Some(msg.clone()) });
                    return Err(msg);
                }
            };
            let check_res = tokio::select! {
                _ = cancel_notify.notified() => {
                    if let Ok(mut g) = cancel_state.0.lock() { *g = None; }
                    state.set(UpdateProgress::default());
                    return Err("cancelled".into());
                }
                res = updater.check() => res,
            };
            match check_res {
                Ok(Some(u)) => u,
                Ok(None) => {
                    if let Ok(mut g) = cancel_state.0.lock() { *g = None; }
                    state.set(UpdateProgress::default());
                    return Err("Already up to date".into());
                }
                Err(e) => {
                    if let Ok(mut g) = cancel_state.0.lock() { *g = None; }
                    let msg = e.to_string();
                    state.set(UpdateProgress { stage: "error".into(), downloaded: 0, total: None, error: Some(msg.clone()) });
                    return Err(msg);
                }
            }
        }
    };

    let progress_app = app.clone();
    let finish_app = app.clone();
    let mut downloaded: u64 = 0;

    let download_res = tokio::select! {
        _ = cancel_notify.notified() => {
            *pending.0.lock().await = Some(update);
            if let Ok(mut g) = cancel_state.0.lock() { *g = None; }
            state.set(UpdateProgress::default());
            return Err("cancelled".into());
        }
        res = update.download(
            move |chunk_len, content_len| {
                downloaded = downloaded.saturating_add(chunk_len as u64);
                let st = progress_app.state::<UpdateState>();
                st.set(UpdateProgress {
                    stage: "downloading".into(),
                    downloaded,
                    total: content_len,
                    error: None,
                });
            },
            move || {
                let st = finish_app.state::<UpdateState>();
                if let Ok(mut guard) = st.0.lock() {
                    guard.stage = "installing".into();
                };
            },
        ) => res,
    };

    if let Ok(mut g) = cancel_state.0.lock() {
        *g = None;
    }

    let bytes = match download_res {
        Ok(b) => b,
        Err(e) => {
            *pending.0.lock().await = Some(update);
            let msg = e.to_string();
            state.set(UpdateProgress {
                stage: "error".into(),
                downloaded: 0,
                total: None,
                error: Some(msg.clone()),
            });
            return Err(msg);
        }
    };

    state.set(UpdateProgress {
        stage: "installing".into(),
        downloaded,
        total: Some(downloaded),
        error: None,
    });

    match update.install(&bytes) {
        Ok(()) => {
            state.set(UpdateProgress {
                stage: "restarting".into(),
                downloaded: 0,
                total: None,
                error: None,
            });
            app.restart();
        }
        Err(e) => {
            *pending.0.lock().await = Some(update);
            let msg = e.to_string();
            state.set(UpdateProgress {
                stage: "error".into(),
                downloaded: 0,
                total: None,
                error: Some(msg.clone()),
            });
            Err(msg)
        }
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct LegacyAppInfo {
    exists: bool,
    path: Option<String>,
    can_auto_remove: bool,
}

fn is_legacy_mac_bundle_distinct(current_exe: &std::path::Path, legacy_bundle: &std::path::Path) -> bool {
    !current_exe.starts_with(legacy_bundle)
}

#[tauri::command]
fn check_legacy_app() -> LegacyAppInfo {
    #[cfg(target_os = "macos")]
    {
        let cur = std::env::current_exe().unwrap_or_default();
        for candidate in ["/Applications/Sundials and Sticks.app", "/Applications/SS.app"] {
            let legacy = PathBuf::from(candidate);
            if legacy.exists() && is_legacy_mac_bundle_distinct(&cur, &legacy) {
                return LegacyAppInfo {
                    exists: true,
                    path: Some(legacy.to_string_lossy().into_owned()),
                    can_auto_remove: true,
                };
            }
        }
    }
    #[cfg(target_os = "windows")]
    {
        if let Ok(local) = std::env::var("LOCALAPPDATA") {
            let cur = std::env::current_exe().unwrap_or_default();
            for (dir, exe) in [("Sundials and Sticks", "Sundials and Sticks.exe"), ("SS", "SS.exe")] {
                let legacy = PathBuf::from(&local).join(dir).join(exe);
                if legacy.exists() && cur != legacy {
                    return LegacyAppInfo {
                        exists: true,
                        path: Some(legacy.to_string_lossy().into_owned()),
                        can_auto_remove: false,
                    };
                }
            }
        }
    }
    LegacyAppInfo {
        exists: false,
        path: None,
        can_auto_remove: false,
    }
}

#[tauri::command]
fn remove_legacy_app() -> Result<String, String> {
    #[cfg(target_os = "macos")]
    {
        let cur = std::env::current_exe().unwrap_or_default();
        let found = ["/Applications/Sundials and Sticks.app", "/Applications/SS.app"]
            .into_iter()
            .map(PathBuf::from)
            .find(|p| p.exists() && is_legacy_mac_bundle_distinct(&cur, p));
        let Some(legacy) = found else {
            return Ok("already_removed".into());
        };
        let file_name = legacy.file_name().and_then(|n| n.to_str()).unwrap_or("SS.app");
        if let Ok(home) = std::env::var("HOME") {
            let trash = PathBuf::from(home).join(".Trash");
            let mut dest = trash.join(file_name);
            if dest.exists() {
                let ts = SystemTime::now()
                    .duration_since(SystemTime::UNIX_EPOCH)
                    .map(|d| d.as_secs())
                    .unwrap_or(0);
                dest = trash.join(format!("old-{ts}-{file_name}"));
            }
            if fs::rename(&legacy, &dest).is_ok() {
                return Ok("trashed".into());
            }
        }
        let _ = reveal(&legacy);
        return Ok("opened_finder".into());
    }
    #[cfg(target_os = "windows")]
    {
        let _ = Command::new("cmd")
            .args(["/C", "start", "ms-settings:appsfeatures"])
            .spawn();
        return Ok("opened_settings".into());
    }
    #[cfg(all(not(target_os = "macos"), not(target_os = "windows")))]
    {
        Ok("unsupported".into())
    }
}

/// Passed when Orbit opens at login: start with the window hidden, so it only runs reminders.
const HIDDEN_ARG: &str = "--hidden";

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec![HIDDEN_ARG]),
        ))
        .plugin(tauri_plugin_updater::Builder::new().build())
        // Used only from Rust, for the sync folder picker: the window gets no dialog permissions.
        .plugin(tauri_plugin_dialog::init())
        .manage(reminders::Reminders::default())
        .manage(clipboard::Secret::default())
        .manage(UpdateState::default())
        .manage(PendingUpdate::default())
        .manage(UpdateCancel::default())
        .setup(|app| {
            reminders::start(app.handle());
            if std::env::args().any(|a| a == HIDDEN_ARG) {
                if let Some(w) = app.get_webview_window("main") {
                    // On a Mac it hides (the Dock icon brings it back). Windows has no Dock to
                    // reopen a hidden window from, so there it starts minimised in the taskbar.
                    #[cfg(target_os = "macos")]
                    {
                        let _ = w.hide();
                        let _ = app.handle().hide();
                    }
                    #[cfg(not(target_os = "macos"))]
                    let _ = w.minimize();
                }
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            // On a Mac, the red close button hides Orbit instead of quitting, like Mail or Calendar,
            // so reminders keep coming. ⌘Q (Orbit › Quit) quits.
            #[cfg(target_os = "macos")]
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let gen = HIDE_GEN.fetch_add(1, Ordering::SeqCst).wrapping_add(1);
                if window.is_fullscreen().unwrap_or(false) {
                    // Exit macOS native fullscreen Space first; hiding while still in a fullscreen
                    // Space leaves the user on a black/dark screen.
                    let _ = window.set_fullscreen(false);
                    let win = window.clone();
                    let app = window.app_handle().clone();
                    std::thread::spawn(move || {
                        for _ in 0..30 {
                            if !should_complete_deferred_hide(gen, HIDE_GEN.load(Ordering::SeqCst)) {
                                return;
                            }
                            if !win.is_fullscreen().unwrap_or(false) {
                                break;
                            }
                            std::thread::sleep(std::time::Duration::from_millis(40));
                        }
                        // Allow Cocoa's Space slide-out transition to finish cleanly before hiding.
                        std::thread::sleep(std::time::Duration::from_millis(180));
                        if !should_complete_deferred_hide(gen, HIDE_GEN.load(Ordering::SeqCst)) {
                            return;
                        }
                        let _ = win.hide();
                        // NSApplication::hide hands focus smoothly back to the previous open app.
                        let _ = app.hide();
                    });
                } else {
                    let _ = window.hide();
                    let _ = window.app_handle().hide();
                }
            }
            #[cfg(not(target_os = "macos"))]
            if let tauri::WindowEvent::CloseRequested { .. } = event {
                // Exit fullscreen cleanly before closing so Windows restores the previous open app.
                if window.is_fullscreen().unwrap_or(false) {
                    let _ = window.set_fullscreen(false);
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            clipboard::copy_secret,
            save_backup,
            list_backups,
            read_backup,
            clear_backups,
            open_backup_folder,
            save_download,
            save_attachment,
            open_web_link,
            open_release_page,
            check_app_update,
            get_update_progress,
            cancel_app_update,
            install_app_update,
            check_legacy_app,
            remove_legacy_app,
            sync::sync_choose_folder,
            sync::sync_folder,
            sync::sync_forget_folder,
            sync::sync_list,
            sync::sync_read,
            sync::sync_write,
            reminders::schedule_reminders,
            reminders::notify_now
        ])
        .build(tauri::generate_context!())
        .expect("error while starting Orbit");

    app.run(|handle, event| {
        // A copied password does not outlive the app.
        if let tauri::RunEvent::Exit = event {
            clipboard::clear_now(handle);
        }
        // Clicking Orbit in the Dock (or a notification) brings the hidden window back.
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Reopen { .. } = event {
            // Cancel any in-flight deferred fullscreen hide if the user clicks the Dock icon.
            HIDE_GEN.fetch_add(1, Ordering::SeqCst);
            let _ = handle.show();
            if let Some(w) = handle.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }
        #[cfg(not(target_os = "macos"))]
        let _ = (handle, event);
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clean_strips_paths() {
        assert_eq!(clean("../../etc/passwd"), "....etcpasswd");
        assert_eq!(clean("orbit-backup-2026-12-21.json"), "orbit-backup-2026-12-21.json");
    }

    #[test]
    fn iso_formats_epoch_and_a_known_day() {
        assert_eq!(iso(SystemTime::UNIX_EPOCH), "1970-01-01T00:00:00Z");
        let t = SystemTime::UNIX_EPOCH + std::time::Duration::from_secs(1_798_243_200); // 2026-12-26
        assert_eq!(&iso(t)[..10], "2026-12-26");
    }

    #[test]
    fn export_extension_allowlist() {
        assert!(has_allowed_export_ext("orbit-backup-2026-12-21.json"));
        assert!(has_allowed_export_ext("tasks.CSV"));
        assert!(has_allowed_export_ext("report.md"));
        assert!(has_allowed_export_ext("notes.txt"));
        assert!(has_allowed_export_ext("Claims process.svg"));
        assert!(has_allowed_export_ext("Claims process.mmd"));
        assert!(has_allowed_export_ext("sundial-2026-12-23.ics"));
        assert!(has_allowed_export_ext("sundial-handover-website-2026-12-23.xlsx"));
        assert!(has_allowed_export_ext("prompt-designing-2026-12-24.docx"));
        assert!(has_allowed_export_ext("sundial-picture.png"));
        assert!(!has_allowed_export_ext("macro.docm"));
        assert!(!has_allowed_export_ext("macro.xlsm"));
        assert!(!has_allowed_export_ext("payload.command"));
        assert!(!has_allowed_export_ext("run.bat"));
        assert!(!has_allowed_export_ext("install.exe"));
        assert!(!has_allowed_export_ext("..json"));
        assert!(!has_allowed_export_ext("noext"));
    }

    #[test]
    fn binary_exports_are_decoded_and_checked() {
        assert_eq!(export_bytes("a.txt", "UEsDBA==".into()).unwrap(), b"UEsDBA==");
        assert_eq!(export_bytes("a.xlsx", "UEsDBA==".into()).unwrap(), b"PK\x03\x04");
        assert!(export_bytes("a.XLSX", "aGVsbG8=".into()).is_err());
        assert!(export_bytes("a.xlsx", "not base64!".into()).is_err());
        assert_eq!(export_bytes("a.docx", "UEsDBA==".into()).unwrap(), b"PK\x03\x04");
        assert!(export_bytes("a.docx", "iVBORw0KGgo=".into()).is_err());
        assert_eq!(export_bytes("a.png", "iVBORw0KGgo=".into()).unwrap(), b"\x89PNG\r\n\x1a\n");
        assert!(export_bytes("a.png", "UEsDBA==".into()).is_err());
    }

    #[test]
    fn attachment_names_are_safe_and_readable() {
        assert_eq!(attachment_name("Q4 report.pdf").unwrap(), "Q4 report.pdf");
        assert_eq!(attachment_name("報告.PDF").unwrap(), "報告.pdf");
        assert_eq!(attachment_name("../../.ssh/x.txt").unwrap(), "-..-.ssh-x.txt");
        assert_eq!(attachment_name(".pdf").unwrap(), "attachment.pdf");
        assert!(attachment_name("run.command").is_none());
        assert!(attachment_name("setup.exe").is_none());
        assert!(attachment_name("report.pdf.app").is_none());
        assert!(attachment_name("page.html").is_none());
        assert!(attachment_name("noext").is_none());
    }

    #[test]
    fn only_web_and_email_links_open() {
        assert_eq!(web_link("https://example.com/a?b=1&c=2").unwrap(), "https://example.com/a?b=1&c=2");
        assert_eq!(web_link(" http://example.com/a b\"c ").unwrap(), "http://example.com/a%20b%22c");
        assert!(web_link("mailto:a@example.com").is_some());
        assert!(web_link("file:///Applications/Calculator.app").is_none());
        assert!(web_link("javascript:alert(1)").is_none());
        assert!(web_link("-a Calculator").is_none());
        assert!(web_link("x-apple.systempreferences:").is_none());
    }

    #[test]
    fn backup_name_prefix_validation() {
        assert!(is_valid_backup_name("orbit-backup-2026-12-21.json"));
        assert!(is_valid_backup_name("orbit-before-update-from-1.0.0-to-1.1.0.json"));
        assert!(is_valid_backup_name("orbit-before-sync-2026-12-23-101500.json"));
        assert!(!is_valid_backup_name("other.json"));
        assert!(!is_valid_backup_name("../orbit-backup-2026-12-21.json"));
        assert!(!is_valid_backup_name("orbit-backup-2026-12-21.txt"));
    }

    #[test]
    fn release_url_rejects_traversal_and_injections() {
        assert!(is_safe_release_url(RELEASES_PREFIX));
        assert!(is_safe_release_url("https://github.com/satish-blip/Efficiency-Organisation_Projects/releases/tag/SS-v1.0.0"));
        assert!(!is_safe_release_url("https://github.com/satish-blip/Efficiency-Organisation_Projects/releases/../../../evil/repo"));
        assert!(!is_safe_release_url("https://github.com/satish-blip/Efficiency-Organisation_Projects/releases.evil.com/x"));
        assert!(!is_safe_release_url("https://github.com/satish-blip/Efficiency-Organisation_Projects/releases/tag/x y"));
        assert!(!is_safe_release_url("https://github.com/satish-blip/Efficiency-Organisation_Projects/releases/tag/\"calc\""));
    }

    #[test]
    fn backup_header_validation() {
        assert!(is_valid_backup_json(r#"{"app":"orbit","projects":[],"tasks":[]}"#).is_ok());
        assert!(is_valid_backup_json(r#"{"app":"other","projects":[]}"#).is_err());
        assert!(is_valid_backup_json("not json").is_err());
    }

    #[test]
    fn update_progress_defaults_and_serializes() {
        let p = UpdateProgress::default();
        assert_eq!(p.stage, "idle");
        assert_eq!(p.downloaded, 0);
        assert!(p.total.is_none());
        assert!(p.error.is_none());
        let json = serde_json::to_string(&p).unwrap();
        assert!(json.contains("\"stage\":\"idle\""));
    }

    #[test]
    fn legacy_mac_bundle_guard_never_matches_self() {
        let legacy_ss = PathBuf::from("/Applications/SS.app");
        let legacy_sas = PathBuf::from("/Applications/Sundials and Sticks.app");
        let self_ss = PathBuf::from("/Applications/SS.app/Contents/MacOS/SS");
        let new_exe = PathBuf::from("/Applications/Sundial.app/Contents/MacOS/Sundial");
        assert!(!is_legacy_mac_bundle_distinct(&self_ss, &legacy_ss));
        assert!(is_legacy_mac_bundle_distinct(&new_exe, &legacy_ss));
        assert!(is_legacy_mac_bundle_distinct(&new_exe, &legacy_sas));
    }

    #[test]
    fn deferred_hide_cancels_when_reopened() {
        assert!(should_complete_deferred_hide(5, 5));
        assert!(!should_complete_deferred_hide(5, 6));
    }
}
