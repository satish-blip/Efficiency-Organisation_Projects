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
//!
//! NEVER change `identifier` in tauri.conf.json: it names both folders above, so a new identifier
//! would start an empty Orbit (the old data would still be on disk, but the app would not see it).

mod reminders;

use serde::Serialize;
use std::fs;
use std::io::Write;
use std::path::PathBuf;
use std::process::Command;
use std::time::SystemTime;
use tauri::{AppHandle, Manager};

const DAILY_PREFIX: &str = "orbit-backup-";
const PRE_UPDATE_PREFIX: &str = "orbit-before-update-";
const KEEP_DAILY: usize = 30;
const KEEP_PRE_UPDATE: usize = 20;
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

/// Write to a temporary file first and then rename it, so a crash mid-write never leaves a
/// half-written backup in place of a good one.
fn write_atomic(path: &PathBuf, text: &str) -> Result<(), String> {
    let tmp = path.with_extension("json.tmp");
    {
        let mut f = fs::File::create(&tmp).map_err(|e| e.to_string())?;
        f.write_all(text.as_bytes()).map_err(|e| e.to_string())?;
        f.sync_all().map_err(|e| e.to_string())?;
    }
    fs::rename(&tmp, path).map_err(|e| e.to_string())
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
fn save_backup(app: AppHandle, kind: String, label: String, json: String) -> Result<String, String> {
    // Never write something that is not an Orbit backup over a good file.
    let parsed: serde_json::Value = serde_json::from_str(&json).map_err(|e| format!("Not valid JSON: {e}"))?;
    if parsed.get("app").and_then(|v| v.as_str()) != Some("orbit") {
        return Err("Not an Orbit backup".into());
    }
    let dir = backup_dir(&app)?;
    let (prefix, keep) = if kind == "pre-update" {
        (PRE_UPDATE_PREFIX, KEEP_PRE_UPDATE)
    } else {
        (DAILY_PREFIX, KEEP_DAILY)
    };
    let path = dir.join(format!("{prefix}{}.json", clean(&label)));
    write_atomic(&path, &json)?;
    prune(&dir, prefix, keep);
    Ok(path.to_string_lossy().into_owned())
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
fn list_backups(app: AppHandle) -> Result<Vec<BackupInfo>, String> {
    let dir = backup_dir(&app)?;
    let mut out = Vec::new();
    for e in fs::read_dir(&dir).map_err(|e| e.to_string())?.flatten() {
        let name = e.file_name().to_string_lossy().into_owned();
        let kind = if name.starts_with(DAILY_PREFIX) {
            "daily"
        } else if name.starts_with(PRE_UPDATE_PREFIX) {
            "pre-update"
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
}

#[tauri::command]
fn read_backup(app: AppHandle, name: String) -> Result<String, String> {
    if clean(&name) != name || !name.ends_with(".json") {
        return Err("Bad file name".into());
    }
    fs::read_to_string(backup_dir(&app)?.join(name)).map_err(|e| e.to_string())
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

/// Exports (JSON, CSV, Markdown) go to ~/Downloads, never over an existing file.
#[tauri::command]
fn save_download(app: AppHandle, filename: String, content: String) -> Result<String, String> {
    let name = clean(&filename);
    if name.is_empty() {
        return Err("Bad file name".into());
    }
    let dir = app.path().download_dir().map_err(|e| e.to_string())?;
    let (stem, ext) = match name.rsplit_once('.') {
        Some((s, e)) => (s.to_string(), format!(".{e}")),
        None => (name.clone(), String::new()),
    };
    let mut path = dir.join(&name);
    let mut n = 2;
    while path.exists() {
        path = dir.join(format!("{stem} ({n}){ext}"));
        n += 1;
    }
    fs::write(&path, content).map_err(|e| e.to_string())?;
    let _ = reveal(&path);
    Ok(path.to_string_lossy().into_owned())
}

#[tauri::command]
fn open_release_page(url: String) -> Result<(), String> {
    if !url.starts_with(RELEASES_PREFIX) || url.chars().any(|c| c.is_whitespace()) {
        return Err("Only Orbit's release page can be opened".into());
    }
    #[cfg(target_os = "macos")]
    let r = Command::new("open").arg(&url).spawn();
    #[cfg(not(target_os = "macos"))]
    let r = Command::new(if cfg!(windows) { "explorer" } else { "xdg-open" }).arg(&url).spawn();
    r.map(|_| ()).map_err(|e| e.to_string())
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
        .manage(reminders::Reminders::default())
        .setup(|app| {
            reminders::start(app.handle());
            if std::env::args().any(|a| a == HIDDEN_ARG) {
                if let Some(w) = app.get_webview_window("main") {
                    // On a Mac it hides (the Dock icon brings it back). Windows has no Dock to
                    // reopen a hidden window from, so there it starts minimised in the taskbar.
                    #[cfg(target_os = "macos")]
                    let _ = w.hide();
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
                let _ = window.hide();
            }
            #[cfg(not(target_os = "macos"))]
            let _ = (window, event);
        })
        .invoke_handler(tauri::generate_handler![
            save_backup,
            list_backups,
            read_backup,
            open_backup_folder,
            save_download,
            open_release_page,
            reminders::schedule_reminders,
            reminders::notify_now
        ])
        .build(tauri::generate_context!())
        .expect("error while starting Orbit");

    app.run(|handle, event| {
        // Clicking Orbit in the Dock (or a notification) brings the hidden window back.
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Reopen { .. } = event {
            if let Some(w) = handle.get_webview_window("main") {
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
}
