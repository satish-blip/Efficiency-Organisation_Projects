# Security, Privacy & Scaling Audit Log

## 2026-12-21 — Full Desktop Security, Privacy & Scaling Hardening

### Audit Summary
A full security, malware/supply-chain, data-leak, architecture, and scaling audit was conducted on the macOS and Windows Tauri v2 desktop builds (`personal-project-manager/` + `.github/workflows/orbit-mac-app.yml`).

- **Malware & Supply Chain:** Clean. All 518 root npm packages, 12 desktop npm packages, and 437 Cargo crates resolved from official registries (`npmjs.org` / `crates.io`). Full OSV.dev scan of all 966 transitive dependencies found **0 runtime CVEs** affecting macOS or Windows (4 moderate npm advisories were dev-only `glob`/`minimatch`; 3 Rust notices were Linux D-Bus `zvariant`/`zbus_names`). All 25 URLs in `download/orbit-standalone.html` were verified benign.
- **CI Release Pipeline:** Found broken YAML in `.github/workflows/orbit-mac-app.yml` (`pull_request:` indented under `concurrency:` instead of `on:`), which caused runs `50775586903`, `50775489014`, and `50775288785` to fail with 0 jobs and left release `SS-v1.0.0` with 0 attached installers.

### Baseline Scaling Benchmarks (Apple JavaScriptCore `jsc`, Before Fixes)

| Data Tier | Backup JSON | `localStorage` (5 MB) | `projectProgressMap` | `buildBriefing` `atRisk` (1×; ran 2×/20s) | `timeByCategory` | `burndown` (60d) | `notesExcerpt` |
|---|---:|---|---:|---:|---:|---:|---:|
| Tier 1 (20P / 500T / 100N / 500E) | 0.65 MB | Barely (6 copies = 3.9 MB) | 0 ms | 1 ms | 0 ms | 1 ms | 2 ms |
| Tier 2 (100P / 2.5kT / 500N + 5×1 MB img) | 9.99 MB | **Failed silently** | 1 ms | 12 ms | 0 ms | 2 ms | 8 ms |
| Tier 3 (300P / 10kT / 1.5kN + 10 img + 5 PDFs) | 51.25 MB | **Failed silently** | 9 ms | **122 ms** (244 ms / 20s) | 4 ms | 3 ms | 23 ms |
| Tier 4 (500P / 20kT / 2kN / 20kE, text-only) | 20.79 MB | **Failed silently** | 24 ms | **432 ms** (864 ms / 20s) | 12 ms | 7 ms | 22 ms |

### Changes Applied

1. **CI & Supply Chain (`.github/workflows/orbit-mac-app.yml`)**
   - Moved `pull_request:` under `on:` so PR builds trigger properly.
   - Scoped `permissions: contents: write` to the `release` job only (`contents: read` at workflow level).
   - Pinned all 6 GitHub Actions to full commit SHAs.
   - Added `cargo test --manifest-path desktop/src-tauri/Cargo.toml` to the `build` job.

2. **Desktop & WebView Security (`tauri.conf.json`, `lib.rs`, `asks.ts`, `attachments.ts`, `TaskDialog.tsx`, `backup.ts`)**
   - Enabled a strict Tauri CSP in `tauri.conf.json` (replacing `"csp": null`).
   - Added `src/lib/attachments.ts` to sanitize `task.attachments[].url` on both `importBackup()` and render, blocking `javascript:`, `vbscript:`, `data:text/html`, `data:image/svg+xml`, and JS MIME types.
   - Restricted `save_download` in `lib.rs` to `.json`, `.csv`, `.md`, `.txt` extensions.
   - Restricted `read_backup` to `orbit-backup-*.json` and `orbit-before-update-*.json` prefixes.
   - Hardened `open_release_page` with strict character allowlist and `..` path-traversal rejection.
   - Rewrote `highlightMentions()` in `src/lib/asks.ts` to walk DOM text nodes (with a quote-aware HTML tokenizer fallback for non-DOM environments) instead of post-DOMPurify regex mutation.

3. **Privacy & Data Retention (`settings.ts`, `desktop.ts`, `main.tsx`, `SettingsPage.tsx`, `lib.rs`)**
   - Added `remoteFonts` setting (defaults to `false` on desktop/standalone so non-Classic themes do not phone home to Google Fonts unless opted in).
   - Added `autoCheckUpdates` setting (allows disabling daily GitHub release checks).
   - Added `clear_backups` Rust command and an explicit checkbox in Settings → "Delete all data?" on desktop to optionally wipe on-disk `Backups/` and `reminders-shown.json`.
   - Set `0600` owner-only permissions on Unix backup files in `write_atomic`.

4. **Scaling & Performance (`lib.rs`, `database.ts`, `blobs.ts`, `backup.ts`, `metrics.ts`, `briefing.ts`, `reminders.ts`, `useData.tsx`, `markdown.ts`, `TaskTable.tsx`, `NotesPage.tsx`, `GanttChart.tsx`, `CalendarPage.tsx`)**
   - Converted `save_backup`, `list_backups`, `read_backup`, `save_download`, and `clear_backups` to `async fn` using `tauri::async_runtime::spawn_blocking`.
   - Replaced full `serde_json::Value` DOM parsing in `save_backup` with lightweight `BackupHeader { app: String }` deserialization and unique temp filenames in `write_atomic`.
   - Deduplicated `startAutoBackup()` to export & stringify once per debounce cycle; skipped `localStorage` snapshots on desktop above 2 MB; fell back to `newestNativeBackupRaw()` for `keepPreUpdateCopy()`.
   - Added Dexie v3 `blobs` table (`src/db/blobs.ts`) so newly pasted note images and task attachments are stored out-of-line as `orbit-blob://<id>` references (v1/v2 inline `data:` URLs remain fully supported).
   - Replaced all `O(P×T)`, `O(E×P)`, and `O(D×T)` loops in `metrics.ts` and `briefing.ts` with single-pass `Map`/bucket algorithms; decoupled `scheduleReminders()` from the 20-second reminder tick in `reminders.ts`; split `useMemo` slices in `DataProvider`.
   - Optimized `excerpt()` and `checklistStats()` in `markdown.ts` to skip large base64 payloads.
   - Added viewport-conditional row rendering + progressive scroll windowing to `TaskTable.tsx`, scroll windowing to `NotesPage.tsx`, vertical row virtualization to `GanttChart.tsx`, and visible-range event filtering to `CalendarPage.tsx`.

---

## 2026-12-21 (v1.1.0) — UX, Visuals, Shortcuts, Calendar CSP Fix & App Name

1. **Installed Name (`Sundials and Sticks`):** Updated `productName` & window title in `tauri.conf.json`, PWA manifest in `vite.config.ts`, and `index.html` to `Sundials and Sticks` while keeping `identifier: "io.github.satishblip.orbit"` unchanged. Hardened `.github/workflows/orbit-mac-app.yml` glob handling for spaces in installer filenames.
2. **Calendar Rendering Fix (All Layouts including Dock):** Added `"dangerousDisableAssetCspModification": ["style-src"]` in `tauri.conf.json` so Tauri v2's compile-time CSP hash injection does not block FullCalendar v6's dynamic `<style data-fullcalendar>` stylesheet; added `ResizeObserver` `updateSize()` in `CalendarPage.tsx` and Dock toast clearance (`html[data-layout='dock'] .orbit-toasts`).
3. **Category Auto-Colors & Task Color Overrides:** Added `CATEGORY_COLORS`, `categoryColor()`, and `resolveTaskColor()` in `constants.ts`; added optional `Task.color` and auto-category color selection with manual override in `GoalDialog`, `GoalQuickEdit`, `ProjectDialog`, and `TaskDialog`.
4. **Goal Reordering & Inline Renaming:** Added `Goal.order` + `reorderGoals()` with drag-and-drop and Move Up/Down buttons in `GoalsPage`; added inline renaming for goals, projects (`ProjectsPage`, `ProjectDetailPage`), and tasks (`GoalTasks`, `KanbanBoard`, `TaskTable`).
5. **Orbits Layout Upgrades:** Added `Project | Goal | Urgency` color-coding selector with live legend, plus dynamic dot/label/sun/goal-ring sizing based on item count.
6. **Timeline & Calendar Filters, Year Zoom, Scrollbar Fix, Legend & Fullscreen:** Added Goals/Projects/Status/Search/Time-period filters to `TimelinePage`, Goals/Status/Search to `CalendarPage`, Goals to `TaskFilterBar`, and Search/Category/Timeline to `GoalsPage`. Added `'year'` zoom + Zoom In/Out buttons, `BOTTOM_PAD = 28` scrollbar clearance, visual Legend bar, and `<FullscreenWrap>` on Timeline, Calendar, Orbits, and Analytics.
7. **Global Shortcuts & Confirmation Toasts:** Added `src/store/history.ts` (`Ctrl/⌘Z` Undo, `Ctrl/⌘Y` / `⇧⌘Z` Redo), `src/store/clipboard.ts` (`Ctrl/⌘C` & `Ctrl/⌘V` for tasks & projects), `Ctrl/⌘S` Snapshot, and `shortcutToasts` setting (default on, toggleable in Settings).

### Seamless Updates & Zero-Data-Loss Migration (v1.1.0)
- Added signed Tauri v2 in-app updater (`tauri-plugin-updater` + `TAURI_SIGNING_PRIVATE_KEY` secret + `latest.json` manifest for `darwin-aarch64`, `darwin-x86_64`, `darwin-universal`, and `windows-x86_64`).
- Added `UpdateDialog` and dedicated **Settings › Updates** section supporting Desktop one-click **Backup & Update now** (writes verified pre-update disk backup before downloading/installing/restarting), Web/PWA **Backup & Reload**, and Standalone HTML 2-step safe update.
- Added legacy `SS.app` / `SS` detection (`check_legacy_app` / `remove_legacy_app`) and autostart login-item refresh on upgrade so existing `SS` v1.0.0 users transition cleanly to **Sundials and Sticks** v1.1.0 without losing data.

## v1.2.0 — Timeline Horizon, Minimal Toggle, Orbit Priority Shapes & Colorful Themes (2026-12-21)
- **Timeline range (≥ 2 years):** Timeline now spans at least 2 years forward by default (`1 / 2 / 3 / 5 years` configurable in Settings) and always shows matching Goals even when they have 0 tasks or no scheduled tasks.
- **Minimalistic Mode outside Settings:** Added an always-visible Minimal On/Off toggle directly in `Topbar` and `TopNav` across Classic, Bento, Orbits, and Dock layouts.
- **Icon-only top-right Fullscreen:** Simplified `FullscreenWrap` to an icon-only button placed at the top right of visual cards.
- **Today & Briefing task movement:** Fixed WKWebView/Safari drag-from-tray-to-day using `dragStore` fallback, added drag-to-reorder and Move Up/Down buttons in Today tray & Briefing plan, and added `-30m / +30m` nudge buttons on scheduled Today blocks.
- **Orbit dot sizing & priority shapes:** Orbit dots now scale by `f1 × time + f2 × criticality` (configurable sliders + presets in Settings) and render distinct shapes per priority (`◆ Critical`, `▲ High`, `● Medium`, `■ Low`) with a shape legend.
- **Date alignment & desktop polish:** Centered `<input type="date">` vertically across WKWebView/Safari/Chrome and hid the redundant "Install app" card in desktop Settings.
- **New colorful high-contrast Design Themes:** Added **Bauhaus Studio** (`bauhaus`) and **Prism Paper** (`prism`) across all layouts in Light and Dark modes.

## v1.3.0 — Goal Picker, Logo Home, Ongoing Timeline, Tasks Flowchart & Note Mind Map
- **Goal selection when adding Projects & Tasks:** Added `Goals (optional)` multi-select in `ProjectDialog` (syncing `goal.projectIds` on save) and a Goal picker row (`Target` icon + chips + dropdown) in `QuickAddDialog` and `QuickCaptureBar`.
- **Clickable Logo → Home:** Clicking the sidebar `SS / Sundials and Sticks` logo/title now navigates to Home (`dashboard`) from anywhere, matching `TopNav`.
- **Ongoing Goals extend to end of Timeline:** Ongoing goal bars now stretch cleanly to `rangeEnd` with a vibrant `0% → 82%` fill and a soft fade only near the far right edge (`82% → 100%`).
- **Tasks Flowchart (`Goals → Projects → Tasks`):** Added a `Flow` view alongside `Table` and `Board` in `TasksPage` (`TaskFlowChart.tsx`) on a dotted canvas with Bézier connectors, optional dependency arrows, pan/zoom, hover chain highlighting, and fullscreen mode.
- **Inline Note Cross-Linking (`[[` / `@`) & Mind Map:** Added live `[[` / `@` autocomplete in `MarkdownEditor` (stored as portable `[[Kind: Title]]` wiki-links), XSS-safe clickable preview pills, a **Connections & Backlinks** panel in `NotesPage`, and an interactive draggable/pannable/zoomable **Mind map** view (`MindMapView.tsx`).

## v1.4.0 — XMind & Miro Inspired Goal-Island Mind Map
- **Goal-Island Clustering (`src/lib/mindMapLayout.ts`):** Redesigned the Mind Map layout so every Goal is its own color-tinted, non-overlapping Miro-style island with direct sub-projects, sub-tasks, and notes clustered immediately beside it (eliminating cross-canvas spiderwebs). Supports both **Islands** (XMind balanced left/right tree) and **Tree** (right-flowing logic chart) modes, plus a dedicated neutral island for standalone/unlinked items.
- **XMind + Miro Visuals & Controls (`MindMapView.tsx`):** Upgraded cards to differentiated Goal central topics, Project branch cards with progress bars, Task sub-topics with priority shapes, and warm-amber Miro sticky-note cards; added organic tapered Bézier branches, cross-island `[[...]]` note arcs with quote tooltips, collapsible branches (`− / +N`), draggable Goal islands, smooth wheel pan & `⌘/Ctrl + scroll` zoom, auto-fit `ResizeObserver`, a floating bottom-right zoom/fit bar, and a compact bottom-left minimap.

## v1.4.1 — Fix Minimalistic Mode Settings Offscreen Overflow
- **Settings grid & dropdown containment (`SettingsPage.tsx`, `OptionDropdown.tsx`, `AppShell.tsx`):** Updated `Section` to use `minmax(0,1fr)` and `min-w-0` on both grid columns, constrained `OptionDropdown` with `min-w-0 max-w-full overflow-hidden`, and enabled `flex-wrap` on `Row`, Orbit preset buttons, and Updates action buttons so Settings never overflows offscreen in Minimalistic Mode (`max-width: 960px`) on Web, Mac, or Windows.

## v1.4.2 — Fix macOS Close Black Screen & Focus Return (and Windows Fullscreen Close)
- **macOS close lifecycle (`desktop/src-tauri/src/lib.rs`):** On `CloseRequested`, exits macOS native fullscreen first and waits for the Space slide-out transition before hiding the window and calling `app.hide()` (`NSApplication::hide:`), preventing the dark/black fullscreen Space bug and smoothly returning focus to the previously opened app. Cancels any pending deferred hide on Dock `Reopen`.
- **Windows close lifecycle (`desktop/src-tauri/src/lib.rs`):** Exits fullscreen cleanly before allowing `CloseRequested` to close the app so Windows restores the previous open app without fullscreen artifacts.

## v1.4.3 — Fraction Progress Input (`20/100`) on All Manual Progress Bars
- **Fraction & percentage input (`src/lib/progressInput.ts`, `src/components/common/ProgressControl.tsx`):** Added a quick fraction/percent input box (accepting `20/100`, `45/320`, `3 of 12`, or `65%`) alongside every manual progress slider in `TaskDialog`, `ProgressCell` (Tasks table), `ProjectDialog`, and `GoalQuickEdit`. Persists optional `progressCurrent` & `progressTarget` on `Task` and `Project` so book/course progress is remembered and stays synced with the slider.

## v1.5.0 — High-Contrast Orbit Dial Suite (4 Styles, Hue-Separated Urgency Colors & Zero-Overlap Labels)
- **All 4 Orbit Dial Styles in Settings (`settings.ts`, `SettingsPage.tsx`, `HomeLayouts.tsx`):** Added **Orbit dial style** selector in **Settings › Appearance** with **A · Thermal Radar Bands** as default, alongside **B · Sundial Quadrant**, **C · Studio Risograph** (with interactive Ring KPI spotlight bar), and **D · Mission Control Cockpit** (luminous deep-navy dial + Next Up action strip).
- **Hue-Separated Urgency Palette (`src/lib/orbitLayout.ts`):** Kept Goal & Project colors untouched, and upgraded Urgency mode to 4 sharply contrasting hues across the color wheel: **Critical (`◆` Red)**, **High (`▲` Royal Blue)**, **Medium (`●` Emerald Green)**, **Low (`■` Violet)**, plus a dashed crimson Overdue halo.
- **Self-Locating Non-Overlapping Label Engine & Sparse Mode (`src/lib/orbitLayout.ts`):** Added dynamic ring-angle spacing (avoiding the 12 o'clock badge corridor) and a 2D AABB collision-avoidance label solver that self-locates callout pills around the Sun, ring badges, and markers, automatically falling back to compact **Sparse** labels when crowded (plus a one-click `Auto / Sparse` toggle on the Orbit card and in Settings).

## 2026-12-22 — `SS-v2.0.0`: Unified 3-Pillar OS (Daily Planner, Note-Making, Team Management & Executive Reports)
- **Workstream A (Integrity & Correctness)**:
  - Fixed UTC vs local-time off-by-one bug in `src/lib/team.ts` (`localDayOf`, `doneDay`, `createdDay`).
  - Fixed `raciGaps()` dead-code bug and added missing-Responsible check; fixed `ProjectRaci` `meId` cycling bug.
  - Fixed `Feedback.tsx` & `Meetings.tsx` `meId` mismatch (keeping `"Me"` as `null`) and allowed linking any project (not only Team-flagged projects).
  - Fixed `saveFeedback` reopening already-done follow-up tasks; fixed `OrgChart` dotted-line subtree traversal; added `renameTeamUnit` & `deleteTeamUnit`.
  - Fixed `nextOccurrence` to clear `scheduledAt`, `scheduledMinutes`, `reminderAt`, `progressCurrent`, `progressTarget`, and reset `subtasks`.
  - Fixed referential cleanup on `deleteProject`, `deleteGoal`, `deleteTasks`, `removePerson`, and `clearTeam`.
  - Removed duplicate Colour picker in `ProjectDialog.tsx`; removed zombie `importance`/`urgency` reads from `HomeLayouts.tsx`; kept `Goals` and `Notes` visible in Minimalistic Mode; upgraded `@media print` for light mode and unclipped scroll lists.
- **Workstream B (Many-to-Many Cross-Pillar Connectivity)**:
  - Upgraded `Note` schema with optional `projectIds`, `goalIds`, `taskIds`, `personIds`, `teamUnitIds` and `getNoteLinks()` / `noteLinkPatch()` helpers.
  - Upgraded `LinkPicker.tsx` to a multi-link chip picker across Projects, Goals, Tasks, People, and Team Units (or Standalone).
  - Fixed `@` (People & Teams) vs `[[` (all entities) in `MarkdownEditor.tsx` and added People/Teams to `noteLinks.ts` and `MindMapView.tsx` ("Team & People" island).
  - Added **Assigned Teams (`unitIds`)** and **Project Team Members (`members`)** multi-selects in `ProjectTeamFields`.
  - Added `+` person autocomplete in `SmartTaskInput.tsx`; surfaced linked & `[[Goal]]`-backlinked notes on `GoalsPage.tsx`; wired `MarkdownEditor` links into `TaskDialog.tsx`.
- **Workstream C (Friction Cut & Pillar Upgrades)**:
  - Added inline **Subtasks** checklist in `TaskDialog.tsx` (auto-syncing progress); moved cosmetic Colour into `More details`.
  - Defaulted `newProject` to `status: 'active'` (with `completedAt` auto-stamping) and `newTask` to `estimatedHours: 0`.
  - Added **"+ Template…"** (1:1, Meeting, Brief, Decision, Daily), **"Promote tasks"** for unchecked `- [ ]` lines, and `recordHistory` undo/redo in `NotesPage.tsx` / `repository.ts`.
  - Added 1-click **"+ Task"** on open `@Asks`, 1-click **"Roll over N unfinished tasks"**, today's meetings strip, and **My work | My team** scope toggle on `MyDayPage.tsx`.
  - Added search/person/type filter bars to `FeedbackList` & `MeetingList`.
- **Workstream D (Executive & People Reports Hub)**:
  - Created `src/lib/portfolioHealth.ts` for deterministic RAG (`On track` / `At risk` / `Off track`) portfolio scoring and rendered it in `PeriodReview` + Markdown export.
  - Fixed `onTime` (excluding undated tasks, showing `—` when none), `projectsDone` (`completedAt ?? endDate`), clamped `hoursSeries` buckets, and immutable sort in `ReportsPage.tsx`.
  - Added `weeklyCapacityHours` on `Person`, Team Summary KPI strip + Capacity/Utilization bars in `team/Reports.tsx`, `"Unassigned"` for missing Accountable, cold-load `rootId` fix, and unfiltered `openFollowUps`.
  - Added **1-Click "Start 1:1 Note"**, Utilization KPI, attended Meetings list, and `[[Person]]` backlinks in `PersonReport.tsx`.
  - Unified **"People & Team"** report directly into `ReviewPage.tsx` when Team Mode is enabled.

## 2026-12-22 — `Sundial-v2.1.0`: Faster Cancellable Updates & Final Rename to **Sundial**
- **Faster App Updates**:
  - Cached the `Update` handle from `check_app_update` in `PendingUpdate` (`desktop/src-tauri/src/lib.rs`), eliminating the duplicate `updater.check()` round-trip when clicking **Backup & Update now**.
  - Added explicit HTTP timeouts (`15s` on check, `20s` on fallback check, `12s` `AbortController` on JS fallback) and stopped `checkForUpdate()` from falling through to `api.github.com` when the native updater already confirmed the app is up to date.
  - Split macOS updater tarballs in `.github/workflows/orbit-mac-app.yml` into architecture-specific Apple Silicon (`arm64`) and Intel (`x64`) signed bundles (~50% smaller download than Universal) while keeping Universal `.dmg` and legacy `SS-mac.dmg`/`SS-windows-setup.exe` aliases.
  - Added live download speed (`MB/s`) and clear connecting/downloading stages in `UpdateDialog.tsx`.
- **Working `(X)` & Cancel Button While Updating**:
  - Separated `update.download(...)` (wrapped in `tokio::select!` with `Notify`) from `update.install(&bytes)` in `lib.rs` and added `cancel_app_update`.
  - Wired `(X)`, `Escape`, and `Cancel` in `UpdateDialog.tsx` / `updater.ts` to abort in-flight downloads cleanly and kept **Download installer manually** enabled during downloads.
- **Finalized Name to `Sundial`**:
  - Renamed app, window title, PWA manifest, sidebar, top nav, settings, help, notifications, README, root `index.html`, and release titles from `Sundials and Sticks` / `SS` to **Sundial** while keeping `identifier: "io.github.satishblip.orbit"` unchanged and extending legacy app cleanup to detect both `Sundials and Sticks.app` and `SS.app`.

## 2026-12-22 — `Sundial-v2.1.1`: Full-Screen Viewport Height & Width Fix + 12-Page Live UI Audit
- Replaced `h-dvh` with `fixed inset-0` in `AppShell.tsx` and added `html, body, #root { height: 100%; width: 100%; margin: 0; }` in `index.css`, eliminating the ~60px bottom gap on macOS WKWebView fullscreen/resize.
- Replaced stale `dvh` height calculations with `vh` across Notes, Today, Mind Map, Task Flow, Team Flow, Timeline, Calendar, LinkPicker, Meetings, and Wellness views.
- Removed `max-w-[1480px]` in `AppShell.tsx`, `max-w-5xl` in `HelpPage.tsx`, and `max-w-[1080px]` in `OrbitHome` (`HomeLayouts.tsx`) so every page uses the full screen width cleanly.
- Verified all 12 pages in a live 1440×900 desktop browser audit (0 console errors, 0px bottom/right gaps, 0 horizontal overflow in normal & Minimalistic Mode), and fixed Rust borrow-lifetime semicolon in `desktop/src-tauri/src/lib.rs`.

## 2026-12-22 — `Sundial-v2.2.0`: Whitespace Planner Canvas, Notes Studio Upgrades, Auto-Expanding Inputs, Global Full-Screen Immersion & Animated Help!
- **Whitespace Planner Canvas (`#/planner`, `G B`)**: Infinite dot-grid whiteboard for designing **Goals → Projects → Sub-projects (`parentProjectId`) → Tasks** with smooth Bézier connectors, drag-to-arrange, drag-and-drop reparenting (with cycle guard), double-click quick creation, Auto-arrange, Zoom/Fit, and a live right-hand Characteristics Inspector.
- **Notes Studio Upgrades**:
  - Fixed `orbit-blob://` inline image rendering in Preview/Split (`ALLOWED_URI_REGEXP` in `src/lib/markdown.ts`) + click-to-zoom image lightbox.
  - Added 9 **Text Colours** and 7 **Highlights** in `MarkdownEditor.tsx` using XSS-safe `data-color`/`data-hl` attributes (light & dark mode aware).
  - Added 1-click **Minimize/Collapse search & notes list pane** (`PanelLeftClose`/`PanelLeftOpen`) in `NotesPage.tsx`.
  - Stretched the writing box and preview all the way to the bottom of the screen (`fillHeight`).
- **Auto-Expanding Inputs & First-Screen Descriptions**:
  - Added reusable `<AutoTextarea>` and upgraded `SmartTaskInput`, `QuickCaptureBar`, `QuickAddDialog`, `TaskDialog`, and `NotesPage` titles so long titles and descriptions expand automatically and are never clipped to one line.
  - Added a Description box right on the first screen in both `QuickCaptureBar` and `QuickAddDialog`.
- **Global Full-Screen Immersion (`Alt+F` / `Esc`)**: Added a top-bar Full Screen button on every layout that hides Sidebar/Topbar/Dock and provides a subtle floating **Plan · Notes · Team · Exit** switcher pill.
- **Animated Help! Guide**: Added detailed guides with custom CSS-animated SVGs for Planner Canvas, Notes Studio & Mind Map, and Full-Screen Immersion & Shortcuts.

## 2026-12-22 — `Sundial-v2.2.1`: Partial `%` Goal Completion & Sub-Project Roll-Up
- Fixed `goalProgress()` in `src/lib/metrics.ts` to aggregate each direct task's partial `%` completion (`taskCompletion(t)`) alongside linked projects instead of binary `0%/100%` done counts.
- Added sub-project (`parentProjectId`) progress roll-up in `projectProgressMap()`.
- Displayed inline partial progress pills (e.g., `20/100 · 20%`) on Goal card task rows (`GoalsPage.tsx`) and live Goal `%` on Planner Canvas Goal cards (`PlannerPage.tsx`).
- Added real editor-level Undo/Redo stack (`Ctrl/⌘+Z`, `Ctrl/⌘+Y`, `Shift+⌘/Ctrl+Z`, plus toolbar buttons) and universal `Ctrl/⌘+C, V, Z, Y` support across MarkdownEditor, Notes, and all inputs (including macOS physical `Ctrl` keys and `⌘Y` redo).
- Fixed Markdown toolbar cursor & scroll jump (`insert`, `linePrefix`, `wrap`, Table, Image, `[[link]]`) so inserting a Table or formatting keeps the cursor right where you inserted it instead of jumping to the end of the note.
- Added an always-visible Minimize button (`PanelLeftClose`) directly beside `Search notes…` in the Notes search pane, plus a `Notes list` button in the header when minimized, and fixed `"Personal"` filter tab clipping.
- Replaced the cramped horizontal Notes type filter bar with a clean `NativeSelect` dropdown, hid WebKit scrollbars on `role="tablist"` / `.no-scrollbar`, wrapped Help! topic pills, and added bottom breathing room on scrollable tables so scrollbars never overlap text.

## 2026-12-22 — `Sundial-v2.2.2`: Generalized Codebase-Wide Sweep
- Generalized `<AutoTextarea>` across all 7 remaining dialogs/forms (15 fields: `ProjectDialog`, `GoalDialog`, `PersonDialog`, `Feedback`, `Meetings`, `StartFreshDialog`, `ImportExport`) + added `Parent project` dropdown in `ProjectDialog`.
- Generalized Full-Screen Immersion height adaptation on `PlannerInspector` and `MyDayPage`, and wired `setActiveSelection` on `PlannerPage` for universal `Ctrl/⌘+C/V`.
- Cleaned up the last 3 user-facing `"SS"` branding leftovers (`FocusPage`, `WellnessPage`, `SettingsPage`).

---

## `v2.3.0` (`Sundial-v2.3.0`) — Daily Wisdom Welcome Pop-up & 10 Pre-Approved Historical Routines

- **Welcome Daily Wisdom Pop-up (`WelcomeQuoteDialog.tsx`, `src/lib/dailyWisdom.ts`, `src/data/dailyWisdom.json`):**
  - Bundled all 1,500 curated personal & cultural entries (`quote`, `aphorism`, `paragraph`, `poem`, `zen_story`, `cultural_story`) in a lazily loaded compact JSON chunk (`dailyWisdom.json`).
  - Automatically displays a random entry once per fresh app session (`sessionStorage`) with personalized greeting, format-aware typography, attribution, **Another**, **Save to Notes** (`#wisdom`), **Copy**, **Start my day**, and a `"Welcome quote on launch"` toggle in Settings (plus Command Palette `"Daily wisdom"`).
- **Pre-Approved Historical Routines (`src/lib/routines.ts`, `RoutinesPage.tsx`, `#/routines`, `G U`):**
  - Added all 10 full 24h / 7-day / 4-week routines (*High Desert Studio*, *Hotel Room Writer*, *Dawn Poet*, *Fixed-Hour Scholar*, *Lamplight Stoic*, *Hours of the Abbey*, *Zen Temple Day*, *Polar Winter Camp*, *After-Work Intervals*, *Golden Era Iron*) with fixed Okabe-Ito color-blind-safe category colors, honest `Documented / Adapted / Reconstructed` evidence labels, wake-time clock shifter, Anchors (Week 1–4 phase-in) vs Full day mode, clinician safety prompts, and zero streak penalties.
  - **Seamless `Today` & `Calendar` integration:** Active routine renders as non-blocking Okabe-Ito anchor bands behind `Today`'s dynamic hour grid (with 1-click `+` task scheduling into any block and calm daily check-off) and optional read-only Week/Day overlay on `Calendar`.

---

## 2026-12-23 — `Sundial-v2.4.0`: Your Own Routines, Sync Folder, Calendar Files, Evening Shutdown & Executive Brief
- **Custom Routine Builder** (`customRoutines.ts`, `RoutineEditor.tsx`): duplicate any of the 10 routines or start blank; edit times, names, categories and single weekdays; gapless 24h and 7h sleep checks; saved in settings and in backups; works on Today, Calendar, Focus and Briefing like the built-in ten.
- **Sync Folder** (`syncFolder.ts`, `merge.ts`, `cryptoBox.ts`, `SyncDialog.tsx`, `desktop/src-tauri/src/sync.rs`): optional and without an account. One file per device, a preview of every change, Smart Merge by `id` and `updatedAt`, explicit deletions, a restore point first, Undo, and optional AES-256-GCM encryption. New Rust dependency: `tauri-plugin-dialog` (native folder picker).
- **Calendar files** (`ics.ts`, `icsExport.ts`, `externalCalendars.ts`): RFC 5545 import of read-only events (time zones, recurrence, exceptions) and export of time blocks, milestones, deadlines and routine anchors. Dexie schema v4 (additive) adds `externalCalendars` and `externalEvents`.
- **Daily Wisdom** (`wisdomPrefs.ts`, `PinnedWisdom.tsx`): favorites, Saved favorites view, format filter, and an optional quiet pin on Today or in Focus, hidden in Minimalistic Mode.
- **Evening Shutdown** (`#/shutdown`, `G E`): completed work, roll over or unschedule with Undo, a two-line `#daily-review` note, and tomorrow's start.
- **Executive Brief** (`executiveBrief.ts`): one page with RAG table, milestones, next 14 days, risks and team load; copy as Markdown, print or save as PDF. Personal work is left out by default.
- **Backups** now carry custom routines, saved quotes, the active routine and check-ins. Older backups restore as before and leave settings alone.
- **Defects fixed on the way**: the routine overlay never appeared on Calendar (padded range over 14 days); page buttons sat under the floating pill in Full-Screen Immersion; Focus mode was cut off on the right on phones; `flow-asks` and `team-wellness` browser tests were blocked by the welcome quote since 2.3.0.
- **Tests**: 15 new unit tests run the real TypeScript modules (34 in total), 3 new Rust tests, and a two-browser sync check (preview, merge, undo, wrong and right passphrase).

## 2026-12-23 — `Sundial-v2.4.1`: Release Repair & Honest Update Card
- `Sundial-v2.4.0` was published by hand before its installers were built. Releases in this repository are immutable, so it stays empty for good; 2.4.1 carries all of its features.
- **Release workflow:** fills a draft, checks the installers and `latest.json` are there, then publishes. It stops early when the version is already published, no longer runs on `release: published`, and can be started with one click (Run workflow), which creates the tag.
- **Update check (`newestRelease` in `desktop.ts`):** when `latest.json` cannot be reached, a release is only offered once it holds this computer's installer, and the link goes to that exact release. The card no longer promises an in-place install when only the installer is available.

## 2026-12-23 — `Sundial-v2.5.0`: Working Drags, Merging, Routines Switch & Visible Planner
- **Drag and drop in the desktop app:** Tauri's file-drop handler returned `true` for every drag, so WKWebView and WebView2 never saw a drop. Set `dragDropEnabled: false`; a test keeps it.
- **Goal order:** dropping a goal on the next one put it back where it was. It now takes that goal's place in both directions (`moveToPlaceOf`).
- **Merging:** goals or projects, by drag, button, dock or Planner (goals), with a preview and full Undo (`combine.ts`, `combineRepo.ts`, `MergeDialog.tsx`).
- **Routines switch:** Settings → Routines. Off hides the page and its overlays and keeps the data. On by default.
- **Planner:** its own button in the top bar on every page, kept in Minimalistic Mode, plus **Open Planner** on Goals and Projects.

## 2026-12-23 — Completed Tasks View & Excel Export (shipped in 2.6.0)
- **Tasks → Completed** (`completed.ts`, `CompletedTasks.tsx`): finished tasks by week, month, quarter, year, all time or chosen dates, with project and search filters. Also opens from Period review and the command palette.
- **Export to Excel:** a CSV of the list on screen with completion dates, on-time result, hours and tags.
- **Tasks CSV (Settings):** new last column `completedDate`, read back on import. Before, importing a finished task that was not already in Sundial stamped it as completed today.
- CSV files from Tasks, Projects and Completed start with a byte-order mark, so Excel no longer garbles accents and dashes.

## 2026-12-23 — `Sundial-v2.6.0`: Word-like Notes, Delete Buttons & Exact Undo
- **Notes** (`NoteTextEditor.tsx`, `noteExtensions.ts`, `noteDoc.ts`): one page that shows formatting as you type, in place of the Markdown box with Write/Split/Preview. Storage is still Markdown and unedited blocks are written back unchanged. Also used for a task's notes.
- **Delete buttons:** on goal, project and note cards and rows, project pages and Planner cards.
- **Every delete warns** and says that Ctrl+Z (⌘Z) or Undo brings it back (`ConfirmDialog.tsx`, `deleteActions.ts`).
- **Undo is now exact** (`removal.ts`): before, undoing a goal, task, project or person delete brought the record back but lost links to it (a task's goal, dependencies, note links, logged time, sub-projects, RACI).
- **Also fixed:** the Undo button and Ctrl+Z could undo the same delete twice; time logged by a timer while a task was open was overwritten on Save; project cards ran past the screen edge on phones; Help showed a Delete spot in the drag menu that does not exist.

## 2026-12-23 — Handover Files: Excel & Text Export, Excel Import (shipped in 2.6.0)
- **Hand over** on goals, projects, tasks and selected tasks: one Excel file with sub-projects, tasks, subtasks, notes and attached files, or a plain-text report. Private kinds of notes start unticked.
- **Import** of that Excel file (Settings, Projects, command palette) with a preview, a place to put loose tasks or projects, and Undo. It only adds, never overwrites, and keeps corrections made in Excel.
- New dependency-free Excel writer and reader (`xlsx.ts`, `xlsxRead.ts`). Checked with openpyxl and with a file saved again by LibreOffice.
- **Desktop:** `save_download` also saves `.xlsx` (base64 in, zip signature checked). `base64` was already in the dependency tree.
- Tests: `tests/handover.test.mjs`.

## 2026-12-23 — `Sundial-v2.7.0`: Full Stress Test and Bug Fixes
- **Goal tasks on Timeline (reported):** a task straight in a goal (`goalId`, no `projectId`) was dropped by Timeline and mislabelled in about 14 views. One rule now (`taskHome.ts`, `workScope`, `projectsInGoals`) serves Timeline, Calendar, Orbit, Planner, Mind map, Flow, Tasks, Today, Briefing, Goals, Review and the executive brief. Undated tasks and empty goals have rows too.
- **Progress:** no double count of a sub-project linked beside its parent, no stack overflow or endless loop, nothing saved from half-typed fractions.
- **Deletes and undo:** projects, tasks, people and teams left references behind (feedback, meetings, notes, repeats). Bulk edits, dialogs, drags and Promote are now one undo step. A restore or fresh start clears the undo list.
- **Repeats:** finishing, reopening and finishing again made duplicates; copies and next rounds kept old progress and subtasks.
- **Planner:** the cursor jumped while typing; sub-projects deeper than one level were missing; drags could stick.
- **Today, Calendar, Routines, Focus:** 4:30 tasks were drawn at 6:00; routine blocks took half the width and blocked drags on Calendar; ticks were lost after a new wake time; focus sessions could be logged twice or at the wrong hour, and the daily count never reset.
- **Team:** a manager loop hid people; deleted follow-up tasks came back; teams can now be renamed and deleted.
- **Notes:** the Back button was trapped; Promote made duplicates; dropping a note on a project replaced its other links.
- **Layout:** Team, Wellness and Review could not be reached from the top menu below about 1700px (now under **More**); goal names covered task labels on the Orbit quadrant dial; several pages overflowed on phones.
- **Speed at 20,000 tasks:** Tasks took 35 seconds to open and Mind map 6. Only what is on the screen is drawn now.
- **Spreadsheets:** goal tasks lost their goal; a sheet with few columns reset the rest; a project's budget was wiped.
- **Automatic backup** missed edits to goals, notes and people; it now watches every table.
- Tests: 19 more in `security-scaling.test.mjs` (some on an in-memory IndexedDB) and `tests/e2e-interactivity.test.mjs`.

## 2026-12-23 — `Sundial-v2.8.0`: Notes at Full Width, Line Numbers & Full Screen
- **Full width:** Minimalistic Mode held note text to `72ch`; it now runs to the right edge.
- **Line numbers** (`LineNumbers.tsx`): one per line as shown, as in Word; `#` in the toolbar hides them.
- **Full screen** for one note, on phones too. Esc goes back.
- **Also fixed:** in full screen charts (`FullscreenWrap`), dialogs and menus opened behind the chart, and Esc closed both at once.
- Tests: 12 more checks in the `notes` part of `tests/e2e-interactivity.test.mjs`.

## 2026-12-24 — `Sundial-v2.9.0`: Note Spacing, Export, Clean Picture Copy & Black Lines
- **Copied pictures (reported):** pasting one in another app also pasted pages of letters. WebKit's Copy Image writes the image address as text, and note pictures are `data:` addresses, so the text was the whole picture in base64. Ctrl+C on a picture copied no picture at all. Both now copy a PNG and nothing else (`pictures.ts`, `PictureMenu.tsx`).
- **Line spacing** in notes: 1.4 instead of 1.625, with almost no gap between paragraphs.
- **Export note** as Word (`.docx`, pictures inside) or plain text (`noteExport.ts`). `save_download` allows `.docx` and `.png`, checked by their first bytes.
- **Black lines and boxes** (Settings, Appearance): off by default, every theme and layout, white in dark mode.
- **Also fixed:** accents split words in handover file names (`re-serving`).

## 2026-12-25 — `Sundial-v2.10.0`: Goal Notes Filter & Dead Links in the Desktop App
- **Goal cards:** the notes count, each note, "+N more" and Add note open `#/notes/<id>?goal=<id>`: Notes with only that goal's notes (`isGoalNote` in `noteLinks.ts`), and a × to show all.
- **Notes list:** opening a note reset the search and the type filter, because `AppShell` rebuilt the page for every note. Notes now keeps one page key.
- **Desktop app only, all silent before:**
  - Print buttons: Tauri replaces `window.print` with a command that needs `core:webview:allow-print`. Use `printPage` (`desktop.ts`).
  - Web links in notes and on tasks: the app window opens no second window. Use `openWebLink`; `sendWebLinksToBrowser` catches `target="_blank"` links. Rust: `open_web_link` (http, https and mailto only).
  - Files attached to a task: a download link does nothing there, and the CSP stops `fetch` reading a `data:` address. Rust: `save_attachment` (documents, pictures, sound, video and zip only).
- **Copy handover as text** waited before using the clipboard, which WebKit refuses. It hands over the promise instead (`copyTextLater`).
- **Goal quick edit** ran off the screen with several projects, hiding its last buttons. Every popover now fits the window and scrolls.
- Tests: `links` part of `tests/e2e-interactivity.test.mjs`, two Rust tests.

## 2026-12-26 — `Sundial-v2.10.0`: More Working Space, Guiding Text & Current Line
- **Guiding text** (Settings, Appearance; off by default): explanations carry `data-guide` and `:root[data-no-guide]` hides them. `PageHeader` takes facts as `description` (always shown) and explanations as `guide`; `Field` takes `result` and `hint` the same way, and a setting `Row` takes `status` and `hint`. With it off, a setting's hint opens from a small "i". Warnings, errors and empty pages always keep their text.
- **Panels reach the bottom of the window** by measuring (`lib/fillHeight.ts`: `ref={fillHeight}` with `h-[var(--fill)]`), not by `calc(100vh - …)`. Lines under a panel carry `data-below-fill`.
- **Slim headings:** one row on every page, a 48px top bar, smaller page and card padding, Home greetings one size down. A note's title sits beside its buttons, with links, tags and dates in one line under it.
- **Notes list** shows names only. Settings, Notes adds the date, first lines, project or goal, and checklist.
- **Current line** (`CurrentLine.tsx`): a light band behind the line as shown, in five colours or off. Drawn beside the text, so never copied or saved.
- **Minimalistic Mode:** less empty space above pages; 44px targets unchanged, except 40px in the 48px top bar, where they touched its line.
- **Trimmed outlines:** the selected page in the sidebar and top bar, options in lists, and the search box's focus outline were drawn outside boxes that trim, so an edge went missing. They are `ring-inset` now, or have a negative offset.
- **Tasks table:** "100%" no longer wraps, and the columns button no longer covers "Progress" in Minimalistic Mode. Paler rings follow Black lines and boxes.
- Tests: `space` and `edges` parts of `tests/e2e-interactivity.test.mjs`.

## 2026-12-26 — `Sundial-v2.10.0`: Shortcuts on Screen
- **Ask:** pressing Command or Ctrl should show the shortcuts, ready to use.
- **Built:** `KeyHints.tsx` draws each button's keys from `data-keys`. Holding or tapping `⌘` / `Ctrl` shows them; they stay 6 seconds after release, because page keys such as `G D` do not work with `⌘` held. `G` then waits as long as the letters are on screen.
- **Setting:** `shortcutHints` (Settings → Appearance → Shortcuts on screen), on by default.
- **Tests:** the `hints` part of `tests/e2e-interactivity.test.mjs`.

## 2026-12-26 — `Sundial-v2.11.0`: Share Feedback in Help!
- **Ask:** people can share feedback from Help!, and it is logged on GitHub.
- **Built:** the last section of Help! (`FeedbackForm.tsx`), also a button at the top of the page. It fills in GitHub's new issue page (`lib/feedback.ts`), titled "Sundial feedback: Idea|Problem|Comment: …"; the person presses Create there, signed in.
- **Why not send it directly:** Sundial has no server, and a GitHub key inside a public app can be read by anyone. Sending without an account needs a small service that holds the key.
- **Limits:** addresses stay within 2,000 characters (Windows opens no more than 2,083). A longer message is copied for the person to paste. No `labels` in the address: GitHub answers 404 to people who may not set them.
- **Help! numbers** now come from `SECTIONS`, so the topic buttons and the headings agree.
- **Tests:** the `feedback` part of `tests/e2e-interactivity.test.mjs`.

## 2026-12-26 — `Sundial-v2.11.0`: Flowcharts
- **Ask:** a section to draw flowcharts, with people assigned to each step, that opens the files of the standalone app and edits them fully.
- **Built:** the **Flowcharts** page (`G X`, Work section) shows the Flow Studio editor. Its source is `../actuarial-flow-studio/src/studio`, imported as `@studio`, so both apps always have the same editor and the same file. Sundial adds its database, Team, downloads and deletes with a warning (`features/flowcharts/FlowchartsPage.tsx`).
- **Data:** table `flows` (schema version 5, additive), in backups, restore, Start fresh, and Sync between devices.
- **People:** a file's people are matched to Team by id, then by name when only one person has it. Others stay on their steps.
- **Keys:** with a flowchart open, undo, copy, delete, arrows and `Ctrl/⌘ K` belong to the flowchart. The rest are Sundial's.
- **Desktop apps:** `save_download` also takes `.svg` and `.mmd`.
- **Tests:** the `flowcharts` part of `tests/e2e-interactivity.test.mjs`; the editor's own tests are in `actuarial-flow-studio/tests`.

## 2026-12-26 — `Sundial-v2.12.0`: How to Use Flowcharts, and Find
- **Ask:** full documentation for flowcharts in both apps; a How to use section inside the app with every kind of step, variables and capabilities, infographics, SVG animation and a small flowchart that uses them all; Ctrl+F with search options for long flowcharts.
- **Built:** **How to use** on the Flowcharts page (`#/flowcharts/guide`), over an open flowchart (the book in its top bar) and from Help!. 13 short films build one example, which can be opened as a flowchart. Nothing plays by itself in Minimalistic Mode or with reduced motion.
- **One text:** `actuarial-flow-studio/src/studio/guide/content.ts` is shown in both apps; `npm run docs` there writes `docs/flowcharts.md` here, and never edit that file by hand.
- **Find:** `Ctrl/⌘ F` in a flowchart, or the Find button: names, details, notes, comments, arrows and groups, with options for names only, type, status and person.
- **Fixed:** Tidy up treated a Reference arrow back to the start as part of the order; in lanes, arrows ran behind steps.

## 2026-12-29 — `Sundial-v2.13.0`: a Shortcut for Everything in Sight
- **Ask:** Command or Ctrl should show the shortcuts of all visible options, from anywhere in the app. About two controls in three had none, and letters did not work while writing or in a dialog.
- **Built:** `src/lib/keyTargets.ts` finds every control in sight and gives those without `data-keys` one or two letters. `KeyHints.tsx` takes the letters and presses the control. New sections take part without extra work.
- **Flow Studio:** `Canvas.tsx` captures the pointer only for a real press, so a step can be chosen by its letters.
- **Tests:** the `hints` part now counts controls and badges on 22 pages.

## 2026-12-29 — `Sundial-v2.13.0`: Nothing Under the Full Screen Bar
- **Reported:** in full screen, the floating Plan / Notes / Team / Exit bar covered **How to use** in Flowcharts. With Team on it covered buttons on nearly every page.
- **Fixed:** `AppShell` measures the bar, and rules at the end of `index.css` start every page below it. A `PageHeader` on a wide window ends beside it, so no space is lost. New pages need nothing of their own.
- **Tests:** the `layouts` part of `tests/e2e-interactivity.test.mjs` opens every page in full screen at three widths and fails if the bar covers a button, link, field or heading.

## 2026-12-29 — `Sundial-v2.13.0`: Passwords
- **Ask:** save and encrypt logins, and make passwords that can be remembered and that modern sites accept; "extremely secure".
- **Built:** the **Passwords** page (`G V`), on by default with a switch in Settings, on the vault in `src/lib/vault`. How it is protected, and what it cannot do: `docs/passwords.md`.
- **Data:** tables `keyring` and `logins` (schema version 6, additive). Backups, snapshots, Sync Folder and Undo hold ciphertext only, and a restore or merge never deletes a login.
- **Desktop apps:** copied passwords are cleared natively and kept out of clipboard histories. The web builds now carry a content security policy.
- **Tests:** `tests/vault.test.mjs` and the `passwords` part of `tests/e2e-interactivity.test.mjs`. No outside security audit.

## 2026-12-29 — `Sundial-v2.13.0`: Finances
- **Ask:** an optional financial planning section: statement import and easy tagging, assets and liabilities, savings structure and visuals.
- **Built:** the **Finances** page (`G J`), off by default (Settings), with a master password of its own. Bank and card statements come in from Excel or CSV files. Not included: PDF statements, currency conversion, tax.
- **Data:** table `finance` (schema version 7, additive), sealed rows only. Always go through `src/db/financeRepo.ts`. The Excel export is the one unencrypted output, and says so.
- **Tests:** `tests/finance.test.mjs` and the `finances` part of `tests/e2e-interactivity.test.mjs`.

## 2026-12-29 — `Sundial-v2.13.1`: an Update That Tries Again
- **Reported:** 2.12.0 on a Mac saw 2.13.0 but offered no update inside the app. Its one request to the signed updater had failed, which hid the button and the reason. Why it failed there is not known; the feed and its signature were correct.
- **Fixed:** `checkForUpdate` asks the signed updater twice. If both fail, a version in the GitHub releases list keeps **Backup & Update now** when it has an update file, since installing asks the updater again, and Settings shows the reason. With nothing reachable it says so; before, it said "up to date".
- **Tests:** the `updates` part of `tests/e2e-interactivity.test.mjs`.

## 2026-12-29 — `Sundial-v2.13.2`: the Recovery Key Stays Until It Is Saved
- **Reported:** going to Notes while the recovery key was on screen lost it for good. Passwords and Finances alike, at set-up and with **New recovery key**.
- **Fixed:** until the person says it is saved, the key is kept in the keyring row, sealed with the vault's data key (`unsaved`), and `LockGate` shows it after another page, a reload or a lock (unlock first). Confirming deletes it. No schema change.
- **Tests:** `tests/vault.test.mjs`, and the `passwords` and `finances` parts of `tests/e2e-interactivity.test.mjs`.

## 2026-12-29 — `Sundial-v2.14.0`: Finances Sorts by Kind of Bill, Leaves Out Repeats and Reports by Month and Year
- **Asked:** one payee can hold a loan and other bills; the arrow in front of a payee should open its payments; overlapping statements should be cleaned and the person told; each category by month, its movement, and a yearly summary, simple and as a balance sheet.
- **Sorting:** `tagging.ts` splits a payment app by the address that was paid (`billPart`) and any payee by an amount that comes back monthly; `TagRule.amount` holds such a rule. Guesses from words are only offered (`suggestTags`), never applied by themselves. `Sorter.tsx` has views and ticking; a payee's name opens `PayeePanel` above the payments, with changes for all, one amount, one kind of bill or one payment.
- **Repeats:** `repeats.ts` matches by bank reference, then date, amount and balance, then similar text. The import dialog lists what it left out, and an `import` row keeps the count. A payment that was read with the wrong sign before is corrected on the next import.
- **Reports:** `reports.ts` and `Reports.tsx` (`#/finances/reports`).
- **Fixed:** `statement.ts` read a taken-back withdrawal as money out; a page with five tabs was 7px too wide on a phone.
- **Schema:** none. New rows and fields in `finance` are additive, and stay sealed.
- **Tests:** `tests/finance.test.mjs` and the `finances` part of `tests/e2e-interactivity.test.mjs`, with made-up statements.
