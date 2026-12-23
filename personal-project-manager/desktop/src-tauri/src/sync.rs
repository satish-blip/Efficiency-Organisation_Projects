//! The optional Sync Folder: a folder the person picks (iCloud Drive, OneDrive, Google Drive…)
//! where each device keeps one file of its own and reads the others'.
//!
//! The web side never sends a path. The folder comes only from the system's own folder picker and
//! is remembered in `sync-folder.json` in the app's data folder; file names must match
//! `orbit-sync-<letters, digits, dashes>.json`. So nothing in the window can read or write
//! anywhere else on the disk.

use crate::{is_valid_backup_json, iso, write_atomic};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::time::SystemTime;
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;

const SYNC_PREFIX: &str = "orbit-sync-";
/// Far above any real workspace; stops a wrong or damaged file from filling memory.
const MAX_BYTES: u64 = 256 * 1024 * 1024;

#[derive(Serialize, Deserialize)]
struct Remembered {
    path: PathBuf,
}

#[derive(Serialize)]
pub struct SyncFileInfo {
    name: String,
    modified: String,
    bytes: u64,
}

pub fn is_valid_sync_name(name: &str) -> bool {
    let Some(id) = name.strip_prefix(SYNC_PREFIX).and_then(|r| r.strip_suffix(".json")) else {
        return false;
    };
    !id.is_empty() && id.len() <= 64 && id.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

fn remembered_file(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("sync-folder.json"))
}

fn remembered(app: &AppHandle) -> Option<PathBuf> {
    let text = fs::read_to_string(remembered_file(app).ok()?).ok()?;
    serde_json::from_str::<Remembered>(&text).ok().map(|r| r.path)
}

/// The folder, if one was picked and it is there right now.
fn folder(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = remembered(app).ok_or("No sync folder is set")?;
    if dir.is_dir() {
        Ok(dir)
    } else {
        Err("The sync folder cannot be found. Is its cloud app running?".into())
    }
}

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

/// Show the system folder picker. Returns the folder's path to show, or None when cancelled.
#[tauri::command]
pub async fn sync_choose_folder(app: AppHandle) -> Result<Option<String>, String> {
    blocking(move || {
        let Some(picked) = app.dialog().file().set_title("Choose a sync folder").blocking_pick_folder() else {
            return Ok(None);
        };
        let path = picked.into_path().map_err(|e| e.to_string())?;
        let json = serde_json::to_string(&Remembered { path: path.clone() }).map_err(|e| e.to_string())?;
        write_atomic(&remembered_file(&app)?, &json)?;
        Ok(Some(path.to_string_lossy().into_owned()))
    })
    .await
}

#[tauri::command]
pub async fn sync_folder(app: AppHandle) -> Result<Option<String>, String> {
    blocking(move || Ok(remembered(&app).map(|p| p.to_string_lossy().into_owned()))).await
}

/// Forget the folder. Files already in it stay.
#[tauri::command]
pub async fn sync_forget_folder(app: AppHandle) -> Result<(), String> {
    blocking(move || {
        let file = remembered_file(&app)?;
        if file.exists() {
            fs::remove_file(file).map_err(|e| e.to_string())?;
        }
        Ok(())
    })
    .await
}

#[tauri::command]
pub async fn sync_list(app: AppHandle) -> Result<Vec<SyncFileInfo>, String> {
    blocking(move || {
        let mut out = Vec::new();
        for e in fs::read_dir(folder(&app)?).map_err(|e| e.to_string())?.flatten() {
            let name = e.file_name().to_string_lossy().into_owned();
            // Symbolic links are skipped, so a link in a shared folder cannot point the app elsewhere.
            let Ok(meta) = fs::symlink_metadata(e.path()) else { continue };
            if !is_valid_sync_name(&name) || !meta.is_file() {
                continue;
            }
            out.push(SyncFileInfo {
                name,
                modified: iso(meta.modified().unwrap_or(SystemTime::UNIX_EPOCH)),
                bytes: meta.len(),
            });
        }
        Ok(out)
    })
    .await
}

#[tauri::command]
pub async fn sync_read(app: AppHandle, name: String) -> Result<String, String> {
    blocking(move || {
        if !is_valid_sync_name(&name) {
            return Err("Bad file name".into());
        }
        let path = folder(&app)?.join(name);
        let meta = fs::symlink_metadata(&path).map_err(|e| e.to_string())?;
        if !meta.is_file() || meta.len() > MAX_BYTES {
            return Err("That sync file cannot be read".into());
        }
        fs::read_to_string(path).map_err(|e| e.to_string())
    })
    .await
}

#[tauri::command]
pub async fn sync_write(app: AppHandle, name: String, json: String) -> Result<(), String> {
    blocking(move || {
        if !is_valid_sync_name(&name) {
            return Err("Bad file name".into());
        }
        is_valid_backup_json(&json)?;
        write_atomic(&folder(&app)?.join(name), &json)
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sync_names_cannot_leave_the_folder() {
        assert!(is_valid_sync_name("orbit-sync-a1b2c3d4.json"));
        assert!(is_valid_sync_name("orbit-sync-a1b2-c3d4.json"));
        for bad in [
            "orbit-sync-.json",
            "orbit-sync-../x.json",
            "orbit-sync-a/b.json",
            "orbit-sync-a\\b.json",
            "orbit-sync-A1.json",
            "orbit-sync-a.b.json",
            "orbit-backup-2026-12-21.json",
            "orbit-sync-a1.txt",
            "../orbit-sync-a1.json",
        ] {
            assert!(!is_valid_sync_name(bad), "{bad}");
        }
        assert!(!is_valid_sync_name(&format!("orbit-sync-{}.json", "a".repeat(65))));
    }

    #[test]
    fn sealed_and_plain_sync_files_are_accepted() {
        assert!(is_valid_backup_json(r#"{"app":"orbit","kind":"sync","backup":{}}"#).is_ok());
        assert!(is_valid_backup_json(r#"{"app":"orbit","sealed":1,"data":"AAAA"}"#).is_ok());
        assert!(is_valid_backup_json(r#"{"sealed":1}"#).is_err());
    }

    #[test]
    fn a_remembered_folder_round_trips() {
        let json = serde_json::to_string(&Remembered { path: PathBuf::from("/Users/me/iCloud Drive/Sundial") }).unwrap();
        assert_eq!(serde_json::from_str::<Remembered>(&json).unwrap().path, PathBuf::from("/Users/me/iCloud Drive/Sundial"));
    }
}
