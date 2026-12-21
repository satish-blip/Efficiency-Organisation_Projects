# SS (formerly Orbit) for Mac and Windows

SS as a real desktop app: its own icon, its own window, works offline. It is a small
[Tauri](https://tauri.app) shell (about 10 MB) around the exact same single file as
`download/orbit-standalone.html`, so every feature of the web app is in it.

## Get it

Each release has two fixed download links (the website's buttons use them):

- Mac: https://github.com/satish-blip/Efficiency-Organisation_Projects/releases/latest/download/SS-mac.dmg
- Windows: https://github.com/satish-blip/Efficiency-Organisation_Projects/releases/latest/download/SS-windows-setup.exe

**Mac** (Apple Silicon and Intel, macOS 11+)
1. Open the .dmg and drag **SS** into **Applications**.
2. The first time only: the app is not signed with a paid Apple Developer ID, so macOS asks.
   Open SS, press **Done**, then go to **System Settings › Privacy & Security** and press
   **Open Anyway**. After that it opens like any other app.

**Windows** (10 and 11)
1. Run `SS-windows-setup.exe`. It installs for your user only, so it needs no admin rights. If
   Windows' Edge WebView2 is missing, the installer fetches it.
2. The first time only: the installer is not code-signed, so SmartScreen may say "Windows protected
   your PC". Press **More info › Run anyway**.

Moving from the website? In the website, **Settings › Download backup**, then in the app,
**Settings › Import file**. The website and the app keep separate data (browsers keep
each site's data apart), so this one-time move is needed.

## How an update keeps every piece of data

SS never stores data inside the app itself. Replacing `SS.app` (or running a newer Windows installer, which
installs over the old one) only swaps the program; the data sits elsewhere and is read again by the new version.

| Layer | Where | What protects it |
|---|---|---|
| 1. Live data | The app's web storage (IndexedDB). Mac: `~/Library/WebKit/io.github.satishblip.orbit/`. Windows: `%LOCALAPPDATA%\io.github.satishblip.orbit\EBWebView` | The system keys it to the app's **identifier**, which never changes, so a new version opens the same data. |
| 2. Snapshots | The same storage (LocalStorage): latest + 5 hourly | Written a few seconds after every change. An empty database at start is refilled from them. |
| 3. Daily files on disk | Mac: `~/Library/Application Support/io.github.satishblip.orbit/Backups/`. Windows: `%APPDATA%\io.github.satishblip.orbit\Backups\`. Files `orbit-backup-YYYY-MM-DD.json` | Written after every change, one file a day, 30 kept. Plain JSON, outside the web storage. If the web storage is ever empty at start, the newest file is restored automatically. |
| 4. Before-update copy | Same folder, `orbit-before-update-from-A-to-B.json` (20 kept) | The first time a new version starts, before it opens the database, it saves the last snapshot the old version wrote. |
| 5. Your own copy | Settings › Download backup (goes to Downloads) | Any time, by hand. Put it in iCloud Drive for an off-Mac copy. |

**Settings › Backups on this Mac** shows when the last file was written, has **Back up now** and
**Show in Finder**, and every file there is listed under restore points, one click to restore.

### Rules for every future change

These keep the promise "an update never loses data". The PR checklist should tick them.

1. **Never change `identifier`** in `src-tauri/tauri.conf.json` (`io.github.satishblip.orbit`).
   It names both the live data and the backup folder.
2. **Database changes only add.** A new Dexie version (`src/db/database.ts`) may add tables or
   indexes. It never renames or deletes a table or field in place. If a field must change, add the
   new one, fill it from the old one in an `.upgrade()` step, and keep reading the old one.
3. **Backups stay readable forever.** `importBackup` must accept every older `schemaVersion`. Keep an
   old backup file in the tests when the format changes.
4. **One version number.** `version` in `personal-project-manager/package.json` is the app's version
   (Tauri reads it too). Raise it for every release; the before-update copy keys on it.
5. **No downgrades.** If someone opens data with an older version than wrote it, Dexie refuses and
   Orbit falls back to its in-memory mode filled from the snapshot, so nothing is overwritten. Tell
   people to update, not go back.
6. **Updates never install on their own.** The app checks GitHub once a day and offers a Download
   button; the person replaces the app when it suits them.

## Release a new version

1. Raise `version` in `personal-project-manager/package.json` (for example 1.0.0 → 1.1.0) and
   rebuild the web app (`npm run build:all`) as usual. Merge.
2. Either on GitHub: **Releases › Draft a new release**, type the tag `orbit-v1.1.0` (it is created
   on publish, from `main`), give it a title and press **Publish release**. Or in a terminal:
   `git tag orbit-v1.1.0 origin/main && git push origin orbit-v1.1.0`.
3. The **Orbit Mac app** workflow builds a universal .dmg (Apple Silicon and Intel) and attaches it to
   a GitHub Release (or adds it to the one you published; give it about 15 minutes). Within a day every installed Orbit offers it.

Every pull request that touches Orbit also builds the app; the .dmg is under the run's **Artifacts**
for trying before a release.

## Build it yourself on a Mac

```sh
# once: Xcode command line tools and Rust
xcode-select --install
curl https://sh.rustup.rs -sSf | sh

cd personal-project-manager
npm ci && npm run build:standalone
cd desktop
npm ci && npm run build      # → src-tauri/target/release/bundle/dmg/Orbit_x.y.z_aarch64.dmg
npm run dev                  # run it without packaging
```

## Reminders and notifications

Task and project reminders, the morning briefing and focus-timer alerts are real Mac notifications.
The app shows them itself (`src-tauri/src/reminders.rs`): SS hands it the list of upcoming
reminders whenever something changes, and it checks every 10 seconds, so they come on time even
with the window closed.

- Turn them on in **Settings › Notifications**. The first one makes macOS ask once; if nothing
  appears, allow SS in **System Settings › Notifications**.
- Closing the window (red button) keeps SS running in the Dock; click the Dock icon to bring it
  back. **⌘Q** quits, and then reminders stop until SS opens again (any that came due show then).
- **Settings › Notifications › Open SS when I log in** starts it quietly in the background at
  login, so reminders come even if you never open it that day.
- Clicking a notification brings SS to the front; it doesn't jump to the task yet.
- **Windows:** reminders come while SS is open or minimised. Closing the window quits it, so keep it
  minimised, or turn on **Open SS when I log in** (it then starts minimised in the taskbar).
  Uninstalling from Windows Settings asks whether to delete app data: leave that unticked to keep
  your data; updates never ask.

## Not in the app yet

- **Automatic install of updates.** Possible with Tauri's updater, but it needs a signing key kept as
  a GitHub secret. The download-and-replace flow above is safe without it.
- **Signed with an Apple Developer ID** ($99 a year). Removes the one-time "Open Anyway" step.
