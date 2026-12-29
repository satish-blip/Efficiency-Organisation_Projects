//! Copying a password: kept out of clipboard histories and cloud clipboards, and cleared after a
//! while, but only if the clipboard still holds it. The web side cannot do either of these.

use arboard::Clipboard;
use std::collections::hash_map::RandomState;
use std::hash::BuildHasher;
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Manager};

const LONGEST_SECONDS: u64 = 300;

#[derive(Default)]
struct Copied {
    /// Goes up with every copy, so an earlier timer leaves a later password alone.
    turn: u64,
    /// A keyed fingerprint of what was copied, never the text itself.
    mark: Option<u64>,
    keys: RandomState,
}

#[derive(Default)]
pub struct Secret(Mutex<Copied>);

impl Copied {
    fn remember(&mut self, text: &str) -> u64 {
        self.turn += 1;
        self.mark = Some(self.keys.hash_one(text));
        self.turn
    }
    /// True once, when `now` is still what was copied (in turn `turn`, or any when None).
    fn take_if_still_there(&mut self, turn: Option<u64>, now: &str) -> bool {
        if turn.is_some_and(|t| t != self.turn) || self.mark != Some(self.keys.hash_one(now)) {
            return false;
        }
        self.mark = None;
        true
    }
}

fn set_private(clipboard: &mut Clipboard, text: String) -> Result<(), arboard::Error> {
    let set = clipboard.set();
    #[cfg(target_os = "macos")]
    let set = {
        use arboard::SetExtApple;
        set.exclude_from_history()
    };
    #[cfg(target_os = "windows")]
    let set = {
        use arboard::SetExtWindows;
        set.exclude_from_cloud().exclude_from_history().exclude_from_monitoring()
    };
    set.text(text)
}

fn clear(app: &AppHandle, turn: Option<u64>) {
    let state = app.state::<Secret>();
    let Ok(mut copied) = state.0.lock() else { return };
    if copied.mark.is_none() {
        return;
    }
    let Ok(mut clipboard) = Clipboard::new() else { return };
    // An error here means the clipboard holds a picture or files: not the password.
    let Ok(now) = clipboard.get_text() else { return };
    if copied.take_if_still_there(turn, &now) {
        let _ = clipboard.clear();
    }
}

/// When the app quits.
pub fn clear_now(app: &AppHandle) {
    clear(app, None);
}

#[tauri::command]
pub fn copy_secret(app: AppHandle, text: String, seconds: u64) -> Result<(), String> {
    let state = app.state::<Secret>();
    let mut copied = state.0.lock().map_err(|_| "The clipboard is busy")?;
    let mark = text.clone();
    let mut clipboard = Clipboard::new().map_err(|e| e.to_string())?;
    set_private(&mut clipboard, text).map_err(|e| e.to_string())?;
    let turn = copied.remember(&mark);
    drop(copied);
    let handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(seconds.clamp(1, LONGEST_SECONDS)));
        // The Mac's clipboard is used from the main thread, as the rest of the app does.
        let app = handle.clone();
        let _ = handle.run_on_main_thread(move || clear(&app, Some(turn)));
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clears_only_what_it_copied() {
        let mut c = Copied::default();
        let first = c.remember("hunter2");
        assert!(!c.take_if_still_there(Some(first), "something else"));
        let second = c.remember("other");
        assert!(!c.take_if_still_there(Some(first), "other"), "an earlier timer leaves a later password");
        assert!(c.take_if_still_there(Some(second), "other"));
        assert!(!c.take_if_still_there(None, "other"), "once");
    }

    #[test]
    fn keeps_no_copy_of_the_text() {
        let mut c = Copied::default();
        c.remember("hunter2");
        assert_ne!(c.mark, Some(Copied::default().keys.hash_one("hunter2")), "the fingerprint is keyed per run");
    }
}
