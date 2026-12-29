# Sundial (`v2.2.2`) — App Structure & Architecture Map

> **MANDATORY READING BEFORE ANY CHANGE:**
> Before editing code, styles, or desktop config in `personal-project-manager/`, read and follow the three authoritative specifications:
> 1. **[Style Guide & Design System (`docs/STYLE_GUIDE.md`)](../docs/STYLE_GUIDE.md)** — brand, tokens, all 13 themes, 4 layouts, Minimalistic & Full-Screen Immersion modes, component rules.
> 2. **[Architecture & Product Spec (`docs/ARCHITECTURE_AND_PRODUCT_SPEC.md`)](../docs/ARCHITECTURE_AND_PRODUCT_SPEC.md)** — complete data models, Dexie schema, routes, shortcuts, exact algorithms, desktop IPC & CI/CD.
> 3. **[Engineering Rules & Checklist (`docs/ENGINEERING_RULES_AND_CHECKLIST.md`)](../docs/ENGINEERING_RULES_AND_CHECKLIST.md)** — 20 non-negotiable invariants, Generalization Mandate, and pre-commit/release verification checklists.

## 1. Distribution Targets (Single Source Tree)

All three targets are built from `personal-project-manager/src/`:

| Target | Build Command | Output | Notes |
|---|---|---|---|
| **Web PWA (GitHub Pages)** | `npm run build:pages` | `personal-project-manager/app/` | Committed to Git; served by GitHub Pages with Workbox SW. |
| **Standalone Offline HTML** | `npm run build:standalone` | `personal-project-manager/download/orbit-standalone.html` | Committed to Git; `vite-plugin-singlefile` inlines all JS/CSS/icons, no SW. |
| **Desktop Apps (Mac & Windows)** | `cd desktop && npm run build` | `.dmg` (universal macOS) / `-setup.exe` (Windows NSIS) | Tauri v2 shell wrapping `download/orbit-standalone.html` via `desktop/scripts/prepare-frontend.mjs`. |

**Rule:** Whenever `src/` changes, run `npm run build:all` and commit updated `app/` and `download/orbit-standalone.html`.

---

## 2. Directory Map

```text
.github/workflows/
  orbit-mac-app.yml              CI workflow: builds macOS universal .dmg & Windows NSIS .exe, runs cargo test, attaches release assets

personal-project-manager/
├── agent-context/               Background docs & audit/change log for agents (this folder)
├── app/                         Committed PWA build (GitHub Pages)
├── download/
│   └── orbit-standalone.html    Committed single-file offline build (also Tauri frontendDist source)
├── desktop/
│   ├── README.md                Desktop update/data-safety rules & build instructions
│   ├── package.json             @tauri-apps/cli v2
│   ├── scripts/prepare-frontend.mjs  Copies download/orbit-standalone.html → desktop/dist/index.html
│   └── src-tauri/
│       ├── Cargo.toml           Tauri v2, serde/serde_json, tauri-plugin-notification, tauri-plugin-autostart
│       ├── tauri.conf.json      Product config, identifier, CSP, macOS/Windows bundler settings
│       ├── capabilities/default.json  Window permissions (core:default + autostart allowlist)
│       └── src/
│           ├── main.rs          Entrypoint (windows_subsystem = "windows" in release)
│           ├── lib.rs           Async Rust IPC commands: backups, downloads, release page, window lifecycle
│           └── reminders.rs     Background 10s reminder polling thread + OS notifications
├── src/
│   ├── main.tsx                 Bootstrap: theme/design, pre-update backup, DB init, restore/seed, auto-backup, update check
│   ├── App.tsx                  Hash router + lazy-loaded heavy pages (Calendar, Review, Team, Wellness, Help)
│   ├── db/
│   │   ├── database.ts          Dexie DB ("orbit", schema v1 → v3) + fake-indexeddb fallback
│   │   ├── blobs.ts             Out-of-line binary/image blob store (orbit-blob://<id>) with LRU cache
│   │   ├── repository.ts        Domain mutations, normalization, recurrence, dependency cascades
│   │   ├── teamRepo.ts          Team mode mutations & linked-task sync
│   │   ├── backup.ts            Full JSON/CSV export & import, LocalStorage/folder/native auto-backup
│   │   └── seed.ts              Deterministic sample workspace
│   ├── hooks/
│   │   ├── useData.tsx          DataProvider & useWorkspace() context (memoized per-slice)
│   │   ├── useTeam.ts           Team mode live queries
│   │   └── useRoute.ts / usePersistentState.ts / useShortcuts.ts / useNow.ts
│   ├── lib/
│   │   ├── desktop.ts           Tauri IPC bridge, pre-update copy, native backups, update check
│   │   ├── folderBackup.ts      File System Access API folder backups (Chromium web)
│   │   ├── attachments.ts       URL/MIME sanitization & safe download helpers for task attachments
│   │   ├── markdown.ts          GFM rendering + DOMPurify (blocks remote images) + fast excerpts
│   │   ├── noteDoc.ts / plainText.ts  Notes: stored Markdown <-> editor page, plain lines
│   │   ├── deleteActions.ts     Warning, delete and Undo message for every delete (with db/removal.ts)
│   │   ├── asks.ts              @mention extraction & DOM-safe mention highlighting
│   │   ├── metrics.ts           Linear-time KPIs, progress maps, burndown, velocity, time analytics
│   │   ├── briefing.ts          Offline daily briefing & at-risk project detection
│   │   ├── reminders.ts         Due-reminder ticker & desktop reminder scheduler
│   │   ├── criticalPath.ts      CPM topological forward/backward pass
│   │   ├── filters.ts / priority.ts / csv.ts / teamos.ts / designThemes.ts / utils.ts
│   ├── store/                   Observable stores: settings.ts, timer.ts, ui.ts, toast.ts
│   ├── components/              UI primitives, AppShell, CommandPalette, TaskDialog, ProjectDialog, etc.
│   └── features/                Pages: dashboard, projects, tasks, calendar, timeline, goals, notes, review, reports, analytics, focus, team, wellness, settings, flowcharts (the page only; the editor is ../actuarial-flow-studio/src/studio, imported as @studio)
└── tests/
    ├── flow-asks.test.mjs       Playwright browser tests (Team flowchart & @mentions)
    ├── team-wellness.test.mjs   Playwright browser tests (Team & Wellness)
    ├── delete-undo.test.mjs     Playwright: every delete warns, Ctrl+Z restores every table; notes editor
    ├── note-doc.test.mjs        Node unit tests: stored notes survive the editor
    ├── e2e-interactivity.test.mjs  Playwright: every main flow, layout and 20,000 tasks; fails on any console error or overflow
    └── security-scaling.test.mjs  Node unit tests (XSS/URL sanitization, metrics/briefing, 20k-task benchmark)
```

---

## 3. Mac vs Windows Desktop Behavior

| Aspect | macOS (`Sundial-mac.dmg`) | Windows (`Sundial-windows-setup.exe`) |
|---|---|---|
| **WebView** | WKWebView (JavaScriptCore) | Edge WebView2 (Chromium; NSIS downloads bootstrapper silently if absent) |
| **Window Close** | Fullscreen-safe hide (`HIDE_GEN` + `app.hide()`); `⌘Q` quits | Quits app; autostart launches minimized in taskbar |
| **Live IndexedDB** | `~/Library/WebKit/io.github.satishblip.orbit/` | `%LOCALAPPDATA%\io.github.satishblip.orbit\EBWebView` |
| **Disk Backups** | `~/Library/Application Support/io.github.satishblip.orbit/Backups/` | `%APPDATA%\io.github.satishblip.orbit\Backups\` |
| **Signing** | Ad-hoc (`"-"`) | Unsigned (per-user NSIS) |

---

## 4. Exposed Rust IPC Commands (`desktop/src-tauri/src/lib.rs` & `reminders.rs`)

- `save_backup` *(async)* — validates `{"app":"orbit"}` header via streaming serde struct, writes atomically with unique temp file (`0600` on Unix), prunes to 30 daily / 20 pre-update copies.
- `list_backups` *(async)* — lists daily and pre-update `.json` files in `Backups/`.
- `read_backup` *(async)* — reads a validated `orbit-backup-*.json` or `orbit-before-update-*.json` file.
- `clear_backups` *(async)* — deletes on-disk backups and `reminders-shown.json` (used when user opts in during "Delete everything").
- `open_backup_folder` — reveals `Backups/` in Finder / File Explorer.
- `save_download` *(async)* — saves exported files (`.json`, `.csv`, `.md`, `.txt` allowlist only) to `~/Downloads` without overwriting.
- `open_release_page` — opens strictly validated `https://github.com/satish-blip/Efficiency-Organisation_Projects/releases...` URLs (rejects `..`, whitespace, quotes, non-allowlisted chars).
- `check_app_update` / `get_update_progress` / `cancel_app_update` / `install_app_update` *(async)* — 15s timeout, cached `PendingUpdate`, cancellable download via `tokio::select!`, live progress, in-place signed install.
- `check_legacy_app` / `remove_legacy_app` — detects and removes legacy `Sundials and Sticks.app` / `SS.app` bundles on macOS.
- `schedule_reminders` / `notify_now` — native OS notification scheduling & immediate alerts.

---

## 5. Non-Negotiable Invariants

1. **Never change `identifier`** (`io.github.satishblip.orbit`) in `desktop/src-tauri/tauri.conf.json`. Changing it orphans existing users' IndexedDB and `Backups/` folders.
2. **Additive Dexie schema only**: never rename or delete tables/fields in place. Current version is `SCHEMA_VERSION = 6` (`keyring` and `logins` tables, encrypted by `src/lib/vault`).
3. **Backward-compatible backups**: `importBackup()` must always accept v1 to v4 backups (including legacy inline `data:` URLs in notes/attachments).
4. **Strict privacy & security defaults**:
   - Keep Tauri CSP enabled in `tauri.conf.json`.
   - Remote Google Fonts default to **off** (`remoteFonts: false`) in desktop/standalone builds.
   - GitHub update checks can be toggled off via `autoCheckUpdates`.
   - Never render unvalidated `href` schemes or mutate sanitized HTML with regexes after DOMPurify.
