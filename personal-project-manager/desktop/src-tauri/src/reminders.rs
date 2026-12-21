//! Reminders as real Mac notifications, even when Orbit's window is closed.
//!
//! Orbit's web side works out what is coming up (task and project reminders, the morning
//! briefing) and hands the list over with `schedule_reminders` whenever it changes. A thread here
//! checks the list every 10 seconds and shows each one once, through the system's notifications.
//! Shown keys are kept in `reminders-shown.json` next to the backups folder, so a restart never shows
//! the same reminder twice.

use serde::Deserialize;
use std::collections::BTreeSet;
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_notification::NotificationExt;

const KEEP_SHOWN: usize = 600;

#[derive(Clone, Deserialize)]
pub struct Reminder {
    /// Unique per reminder and time, e.g. "task-id@2026-12-21T09:00" or "briefing@2026-12-21".
    pub key: String,
    /// When to show it, in milliseconds since 1970 (UTC).
    pub at: i64,
    pub title: String,
    pub body: String,
}

#[derive(Default)]
pub struct Reminders {
    pending: Mutex<Vec<Reminder>>,
    /// Keys already shown, oldest first.
    shown: Mutex<Vec<String>>,
}

fn shown_file(app: &AppHandle) -> Option<PathBuf> {
    let dir = app.path().app_data_dir().ok()?;
    fs::create_dir_all(&dir).ok()?;
    Some(dir.join("reminders-shown.json"))
}

fn now_ms() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

/// Pick the reminders that are due and not yet shown, and record them as shown.
/// Kept apart from the thread so it can be tested.
pub fn take_due(pending: &mut Vec<Reminder>, shown: &mut Vec<String>, now: i64) -> Vec<Reminder> {
    let seen: BTreeSet<&String> = shown.iter().collect();
    let due: Vec<Reminder> = pending
        .iter()
        .filter(|r| r.at <= now && !seen.contains(&r.key))
        .cloned()
        .collect();
    if !due.is_empty() {
        let keys: BTreeSet<&String> = due.iter().map(|r| &r.key).collect();
        pending.retain(|r| !keys.contains(&r.key));
        shown.extend(due.iter().map(|r| r.key.clone()));
        if shown.len() > KEEP_SHOWN {
            let extra = shown.len() - KEEP_SHOWN;
            shown.drain(..extra);
        }
    }
    due
}

pub fn show(app: &AppHandle, title: &str, body: &str) -> Result<(), String> {
    app.notification()
        .builder()
        .title(title)
        .body(body)
        .show()
        .map_err(|e| e.to_string())
}

/// Load what was shown before and start the 10-second check.
pub fn start(app: &AppHandle) {
    let state = app.state::<Reminders>();
    if let Some(list) = shown_file(app)
        .and_then(|p| fs::read_to_string(p).ok())
        .and_then(|t| serde_json::from_str::<Vec<String>>(&t).ok())
    {
        *state.shown.lock().unwrap() = list;
    }
    let app = app.clone();
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(10));
        let state = app.state::<Reminders>();
        let (due, shown_now) = {
            let mut pending = state.pending.lock().unwrap();
            let mut shown = state.shown.lock().unwrap();
            let due = take_due(&mut pending, &mut shown, now_ms());
            (due, shown.clone())
        };
        if due.is_empty() {
            continue;
        }
        if let Some(p) = shown_file(&app) {
            let _ = fs::write(p, serde_json::to_string(&shown_now).unwrap_or_default());
        }
        // Several at once: one notification that lists them, like the web version.
        if due.len() > 3 {
            let names: Vec<&str> = due.iter().take(4).map(|r| r.title.trim_start_matches("Reminder: ")).collect();
            let _ = show(&app, &format!("{} reminders", due.len()), &names.join(" · "));
        } else {
            for r in &due {
                let _ = show(&app, &r.title, &r.body);
            }
        }
    });
}

/// Replace the list of upcoming reminders (the web side sends the whole list each time).
#[tauri::command]
pub fn schedule_reminders(state: State<Reminders>, items: Vec<Reminder>) {
    *state.pending.lock().unwrap() = items;
}

/// Show one notification now (Settings' Test button, focus timer and other one-off messages).
#[tauri::command]
pub fn notify_now(app: AppHandle, title: String, body: String) -> Result<(), String> {
    show(&app, &title, &body)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn r(key: &str, at: i64) -> Reminder {
        Reminder { key: key.into(), at, title: key.into(), body: String::new() }
    }

    #[test]
    fn shows_each_due_reminder_once() {
        let mut pending = vec![r("a@1", 100), r("b@1", 200), r("c@1", 300)];
        let mut shown = Vec::new();
        assert!(take_due(&mut pending, &mut shown, 50).is_empty());
        let due = take_due(&mut pending, &mut shown, 250);
        assert_eq!(due.iter().map(|x| x.key.as_str()).collect::<Vec<_>>(), ["a@1", "b@1"]);
        // The web side sends the same list again: nothing is repeated.
        pending = vec![r("a@1", 100), r("b@1", 200), r("c@1", 300)];
        let due = take_due(&mut pending, &mut shown, 400);
        assert_eq!(due.iter().map(|x| x.key.as_str()).collect::<Vec<_>>(), ["c@1"]);
        assert!(take_due(&mut pending, &mut shown, 500).is_empty());
    }

    #[test]
    fn a_moved_reminder_shows_again() {
        let mut shown = vec!["a@1".to_string()];
        let mut pending = vec![r("a@2", 100)];
        assert_eq!(take_due(&mut pending, &mut shown, 100).len(), 1);
    }

    #[test]
    fn shown_list_stays_short() {
        let mut shown: Vec<String> = (0..KEEP_SHOWN).map(|i| i.to_string()).collect();
        let mut pending = vec![r("new", 0)];
        take_due(&mut pending, &mut shown, 1);
        assert_eq!(shown.len(), KEEP_SHOWN);
        assert_eq!(shown.last().unwrap(), "new");
    }
}
