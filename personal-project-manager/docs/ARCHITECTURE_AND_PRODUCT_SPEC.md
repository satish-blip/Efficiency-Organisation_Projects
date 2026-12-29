# Sundial — System Architecture & Product Specification (`v2.7.0`)

> **Complete reproducibility blueprint.** Every data model, IndexedDB table, route, store, algorithm, formula, desktop IPC command, and CI/CD release step required to reproduce Sundial `v2.2.2` from scratch.

---

## 1. Product Architecture — The Three Connected Pillars

Sundial is an offline-first, client-only personal & team work operating system built around **three intricately connected pillars** (plus an optional private **Wellness** and **Finances** modules):

1. **Pillar 1 — Daily Planning & Execution:**
   `Goals → Projects → Sub-projects (parentProjectId) → Tasks → Subtasks (subtasks[])`
   Views: Home (Classic / Bento / Orbits / Dock), Today (hour-by-hour timeblocking + 1-click Rollover + Today's meetings), Morning Briefing, Planner Canvas whiteboard (`#/planner`), Tasks (Table / Kanban Board / Flow chart), Timeline (Gantt with Day→Year zoom & 2-year configurable horizon), Calendar (FullCalendar), and Focus Mode (Pomodoro).
2. **Pillar 2 — Multi-Link Note-Making & Knowledge Graph:**
   Word-like notes (stored as Markdown) with **many-to-many links** (`projectIds`, `goalIds`, `taskIds`, `personIds`, `teamUnitIds`), `[[wikilink]]` entity autocomplete, `@Person` mentions (`@Asks` with 1-click `+ Task`), Templates (1:1, Meeting, Brief, Decision, Daily), `Promote tasks`, `orbit-blob://` inline images with lightbox, and an XMind/Miro-inspired **Mind Map** (Goal islands + Team & People island).
3. **Pillar 3 — Team Management & Executive Reports:**
   People (with `weeklyCapacityHours`, default `40h`), Team Units, Org Chart & Flowchart (with dotted-line `ReportingLine`s), Project RACI (`Accountable`, `Consulted`, `Informed`, `unitIds`, `members`), Feedback, Meetings (with action items that sync to tasks), Team & Person Utilization Reports, and the **Executive Review Hub** (`ReviewPage`: Period Review + deterministic **Portfolio Health RAG** + Trends + People & Team).

---

## 2. Tech Stack, Build Targets & Directory Map

### 2.1 Core Dependencies (`personal-project-manager/package.json`, `v2.7.0`)
- **UI & Build:** React `19.3.1`, TypeScript `7.0.2`, Vite `8.4.2`, Tailwind CSS `4.3.5` (`@tailwindcss/vite`), `lucide-react` `1.91.0`, `framer-motion` `15.0.2`, `cmdk` `1.1.1`, `class-variance-authority`, `clsx`, `tailwind-merge`
- **Radix Primitives:** `@radix-ui/react-checkbox`, `dialog`, `dropdown-menu`, `popover`, `slot`, `switch`, `tabs`, `tooltip`
- **Data & Offline:** `dexie` `4.4.7`, `dexie-react-hooks` `4.4.0`, `fake-indexeddb` `6.2.9`, `vite-plugin-pwa` `2.0.0`, `vite-plugin-singlefile` `2.3.4`
- **Domain Widgets:** `@dnd-kit/core` + `sortable` + `utilities`, `@fullcalendar/*` `6.1.22` (`core`, `react`, `daygrid`, `timegrid`, `list`, `interaction`), `chart.js` `4.6.3` + `react-chartjs-2` `6.0.0`, `marked` `18.4.1`, `dompurify` `3.5.1`, `date-fns` `4.4.0`
- **Desktop:** Tauri v2 (`@tauri-apps/cli`, `tauri-plugin-notification`, `tauri-plugin-autostart`, `tauri-plugin-updater`)

### 2.2 Single-Source Three-Target Build Pipeline
| Target | Command | Output | Notes |
|---|---|---|---|
| **Web PWA** | `npm run build:pages` | `app/` | Committed to Git; GitHub Pages + Workbox SW |
| **Standalone HTML** | `npm run build:standalone` | `download/orbit-standalone.html` | Committed to Git; single self-contained file, no SW |
| **Desktop (Mac & Win)** | `cd desktop && npm run build` | `.dmg` (Universal), split `arm64`/`x64` updater `.tar.gz`, Windows NSIS `.exe` | `desktop/scripts/prepare-frontend.mjs` copies `download/orbit-standalone.html` → `desktop/dist/index.html` |

### 2.3 Source Tree (`personal-project-manager/`)
```text
src/
├── main.tsx                 Bootstrap: theme/design, pre-update backup, DB init, restore/seed, auto-backup, update check
├── App.tsx                  Hash router + lazy-loaded heavy pages
├── index.css                Classic tokens, scrollbars, prose-orbit, Help! SVG animations, FullCalendar, @media print
├── design-themes.css        12 non-Classic themes (Light & Dark)
├── minimal-mode.css         Minimalistic Mode tokens, progressive disclosure, zero-motion
├── types/                   models.ts, team.ts, wellness.ts, finance.ts
├── db/                      database.ts, blobs.ts, repository.ts, removal.ts, teamRepo.ts, backup.ts, seed.ts
├── store/                   createStore.ts, settings.ts, ui.ts, timer.ts, toast.ts, history.ts, confirm.ts, clipboard.ts, updater.ts
├── hooks/                   useData.tsx, useTeam.ts, useRoute.ts, useShortcuts.ts, usePersistentState.ts, useNow.ts
├── lib/                     metrics.ts, orbitLayout.ts, mindMapLayout.ts, portfolioHealth.ts, briefing.ts,
│                            criticalPath.ts, dependencies.ts, markdown.ts, noteDoc.ts, plainText.ts, deleteActions.ts, noteLinks.ts, asks.ts, quickParse.ts,
│                            priority.ts, progressInput.ts, team.ts, teamos.ts, desktop.ts, folderBackup.ts,
│                            attachments.ts, constants.ts, designThemes.ts, layouts.ts, minimalMode.tsx,
│                            filters.ts, csv.ts, dayPlan.ts, drag.ts, dropActions.ts, notifications.ts,
│                            reminders.ts, projectRecurrence.ts, templates.ts, confetti.ts, activity.ts,
│                            foods.ts, nutrition.ts, utils.ts
├── components/
│   ├── ui/                  auto-textarea.tsx, badge, button, card, checkbox, dialog, dropdown-menu, empty, input, popover, progress, tabs, tooltip
│   ├── layout/              AppShell.tsx, Sidebar.tsx, Topbar.tsx, TopNav.tsx, BottomDock.tsx, Logo.tsx, Toaster.tsx, nav.ts
│   ├── command/             CommandPalette.tsx, QuickAddDialog.tsx, ShortcutsDialog.tsx, SmartTaskInput.tsx
│   ├── common/              QuickCaptureBar, ProgressControl, FullscreenWrap, DropDock, DurationPicker, MultiSelect, OptionDropdown, PageHeader, ReminderPicker, UpdateDialog, AddHere
│   ├── forms/               TaskDialog, ProjectDialog, GoalDialog, CopyProjectDialog, StartFreshDialog
│   └── timer/               Active timer controls
└── features/                dashboard, day (MyDayPage), planner (PlannerPage), briefing, tasks, projects, goals,
                             notes, calendar, timeline, review, reports, analytics, focus, team, wellness, finances, settings, help
```

---

## 3. Complete Data Model & Persistence Layer

### 3.1 IndexedDB Schema (`src/db/database.ts`, `OrbitDB`, `SCHEMA_VERSION = 6`)
Database name: `"orbit"`. Falls back automatically to `fake-indexeddb` in memory hydrated from LocalStorage if `indexedDB` is blocked (`file://` or private mode).

- **v1 tables:**
  - `projects`: `id, name, status, category, priority, owner, startDate, endDate, updatedAt, *tags`
  - `tasks`: `id, title, status, projectId, priority, dueDate, startDate, completedAt, createdAt, updatedAt, inSprint, *tags, *dependencies`
  - `goals`: `id, title, targetDate, *projectIds`
  - `notes`: `id, title, type, projectId, taskId, pinned, updatedAt, *tags`
  - `timeEntries`: `id, taskId, projectId, start, source`
  - `savedViews`: `id, name`
  - `meta`: `key`
- **v2 tables (additive):**
  - `tasks`: adds `assigneeId` index
  - `people`: `id, name, manager_id, team_id`
  - `teamUnits`: `id, name`
  - `reportingLines`: `id, employee_id, manager_id`
  - `feedback`: `id, date, employee_id, project_id`
  - `meetings`: `id, date, project_id`
  - `meals`: `id, date` · `activities`: `id, date` · `foods`: `id, name`
- **v3 tables (additive):**
  - `blobs`: `id, mime, size, createdAt` (out-of-line binary/image storage referenced via `orbit-blob://<id>` with LRU cache in `src/db/blobs.ts`).
- **v4 tables (additive):**
  - `externalCalendars`: `id` (imported `.ics` files) · `externalEvents`: `id, calendarId` (their read-only events, never tasks).
- **v5 tables (additive):**
  - `flows`: `id, name, updatedAt` (one flowchart per row; `flow` is the whole Flow Studio file). The editor is shared source in `../actuarial-flow-studio/src/studio`, imported as `@studio`.
- **v6 tables (additive), encrypted:**
  - `keyring`: `id, scope` (one per vault: its data key, locked with the master password and with the recovery key)
  - `logins`: `id, vault` (one per saved login; `head` and `secret` are AES-256-GCM). See [passwords.md](passwords.md).
- **v7 table (additive), encrypted:**
  - `finance`: `id, vault`. Sealed rows only (`src/lib/finance/vault.ts`); nothing readable but the times. One row per account, loan, rule, category, goal or month of net worth, and one packed row per account and month of payments (`src/lib/finance/sheets.ts`), so backups stay small. All reads and writes go through `src/db/financeRepo.ts`, which keeps the readable copy in memory only while the page is open and unlocked.

### 3.2 Domain Entities (`src/types/models.ts` & `src/types/team.ts`)
- **Dates:** Calendar dates stored as local ISO `yyyy-MM-dd`; timestamps as full ISO strings; time slots & reminders as local `yyyy-MM-ddTHH:mm`.
- **`Project`:** `id, name, description, category, priority, status (8), owner, startDate, endDate, progressMode ('auto'|'manual'), progress, progressCurrent?, progressTarget?, budget, notes, tags[], color, parentProjectId?, recurrence?, seriesId?, dependsOn?, reminderAt?, team?, completedAt?, createdAt, updatedAt`.
- **`Task`:** `id, title, description, status (4), projectId, goalId?, datesFromParent?, importance (1–5), impact (1–5), urgency (1–5), priorityOverride, priority (4), startDate, dueDate, dependencies[], notes, tags[], estimatedHours, actualHours, attachments[], progress, progressCurrent?, progressTarget?, owner, milestone, inSprint, recurrence?, scheduledAt?, scheduledMinutes?, reminderAt?, assigneeId?, raci?, teamosStatus?, color?, subtasks?: {id, title, done}[], order, completedAt, createdAt, updatedAt`.
- **`Goal`:** `id, title, description, category, targetDate, startDate?, ongoing?, projectIds[], color, order?, createdAt, updatedAt`.
- **`Note`:** `id, title, content, type ('project'|'goal'|'task'|'person'|'personal'), projectId, goalId?, personId?, taskId, projectIds?[], goalIds?[], taskIds?[], personIds?[], teamUnitIds?[], tags[], pinned, createdAt, updatedAt`.
- **`TimeEntry`:** `id, taskId, projectId, start, end, minutes, source ('timer'|'pomodoro'|'manual'), note`.
- **`Person`:** `id, name, job_title, manager_id, team_id, skills[], responsibilities, notes, weeklyCapacityHours? (default 40)`.
- **`TeamUnit`:** `id, name, description?, parent_team_id?`.
- **`ReportingLine`:** `id, employee_id, manager_id, relationship_type ('dotted'|'functional'|'project')`.
- **`Feedback`:** `id, date, employee_id, reviewer_id, feedback_type, comments, rating, follow_up_actions, follow_up_status, project_id, goal_id?, taskId?`.
- **`Meeting`:** `id, date, meeting_type, title, project_id, goal_id?, attendee_ids[], notes, decisions, action_items: ActionItem[]`.
- **`ProjectTeam`:** `accountableId, consulted[], informed[], unitIds?[], client?, members?, milestones?, teamosStatus?`.
- **`BackupFile`:** `{ app: 'orbit', schemaVersion: 6, exportedAt, projects, tasks, goals, notes, timeEntries, savedViews, blobs?, people?, teamUnits?, reportingLines?, feedback?, meetings?, meals?, activities?, foods?, externalCalendars?, externalEvents?, flows?, keyring?, logins?, preferences? }`. `preferences` holds `customRoutines, wisdomFavorites, activeRoutine, routineCheckins`. v1–v3 backups have none and leave settings untouched.
- **`CustomRoutine`:** a `RoutineTemplate` plus `custom: true, sourceName, createdAt, updatedAt`.
- **`ExternalCalendar` / `ExternalEvent` (`src/types/external.ts`):** name, color, visibility and import time; title, location, wall-clock start with its zone, length, `rrule`, exceptions, `busy`. Descriptions, guests and links in a file are never read.

### 3.3 Settings Store (`src/store/settings.ts`, key `orbit:settings`)
Key defaults: `theme: 'system'`, `design: 'classic'`, `layout: 'bento'`, `weekStartsOn: 1`, `density: 'comfortable'`, `dailyHours: 6`, `briefingTime: '08:30'`, `advanced: false`, `teamMode: false`, `wellness: false`, `finances: false`, `remoteFonts: !(isDesktop || __STANDALONE__)`, `autoCheckUpdates: true`, `shortcutToasts: true`, `timelineHorizonYears: 2`, `orbitTimeWeight: 50`, `orbitCriticalityWeight: 50`, `orbitDialStyle: 'thermal'`, `orbitLabelMode: 'auto'`.

Added in 2.5.0: `routines: true` (shows Routines and its overlays; read the active routine through `activeRoutineOf`, which is null when off).

Added in 2.4.0: `customRoutines: []` (max 50), `wisdomFavorites: []`, `wisdomFormat: 'all'`, `wisdomPin: 'off'`, `wisdomPinId: null`. The Sync Folder keeps its own per-device settings in `orbit:sync` and what it remembers of each record in the Dexie `meta` table (`sync-state`); neither is part of a backup.

### 3.4 Sync Folder (`src/lib/syncFolder.ts`, `merge.ts`, `cryptoBox.ts`)
Optional, off by default, no account and no network request: Sundial only reads and writes files in a folder the person picked, and their cloud app moves them.
- **Files:** each device writes only `orbit-sync-<deviceId>.json` and only reads the others', so a cloud app never has a conflict. Backups in the same folder get a `-<deviceId>` suffix.
- **When:** on start and when the window comes back (at most every 15 s), files whose date and size changed are read. Sample data is never shared.
- **Smart Merge:** records match by `id`; the later `updatedAt` wins as a whole; ties keep the local one. Records without `updatedAt` (people, meals, time entries…) use the time a device saw them change. Deletions travel only as explicit marks (180 days), and a later edit beats one. The deletions checkbox starts off when more than 10% of records would go.
- **Safety:** the plan is shown first, planned again when applied, and applied only after a restore point is saved (browser, folder, or `before-sync` on disk). Undo puts back every record.
- **Encryption:** optional PBKDF2-SHA-256 (600,000 rounds, random salt) and AES-256-GCM with a fresh nonce per file and the header authenticated. Browsers keep a non-extractable key; the desktop app asks once per start. A missing passphrase means nothing is written, never plain text. The passphrase cannot be recovered.
- **Where:** Chrome and Edge (File System Access API, the backup folder) and the desktop app (Rust `sync_*` commands).

---

## 4. Routing, State Stores & Keyboard Shortcut Matrix

### 4.1 Hash Router (`src/hooks/useRoute.ts`)
- **21 Routes:** `dashboard`, `today`, `routines`, `shutdown`, `planner`, `briefing`, `projects` (`#/projects/:id`), `tasks`, `calendar`, `timeline`, `goals`, `notes`, `review`, `focus`, `settings`, `help`, `team`, `wellness`, `flowcharts`, `finances` (`#/finances/payments`, `/own`, `/plan`), `passwords`.
- **5 Legacy Aliases:** `day → today`, `whiteboard → planner`, `board → tasks?layout=board`, `reports → review?tab=period`, `analytics → review?tab=trends`.

### 4.2 Observable Stores (`src/store/`)
`settings.ts` (LocalStorage-backed preferences), `ui.ts` (dialogs, palette, `fullscreenMode`, `mobileNavOpen`), `timer.ts` (active timer & Pomodoro ticker), `toast.ts` (bottom-right notifications), `history.ts` (app-level Undo/Redo stack), `clipboard.ts` (copy/paste tasks, projects, notes, planner nodes), `updater.ts` (desktop update state & progress).

### 4.3 Keyboard Shortcut Matrix (`src/hooks/useShortcuts.ts`)
| Shortcut | Action | Notes |
|---|---|---|
| `Ctrl/⌘ + K` or `/` | Open Command Palette / Search | Global |
| `Ctrl/⌘ + S` | Snapshot now (LocalStorage + native disk + folder) | Always prevents browser Save Page |
| `Ctrl/⌘ + Z` / `Ctrl/⌘ + Y` / `⇧⌘Z` | Undo / Redo | Universal: works in the notes editor, standard inputs (incl. macOS physical `Ctrl` fallback & `⌘Y`), and app-level history |
| `Ctrl/⌘ + C` / `Ctrl/⌘ + V` | Copy / Paste active task, project, note, or text | Respects text selection; includes macOS physical `Ctrl` fallback |
| `Alt + M` | Toggle Minimalistic Mode | Global |
| `Alt + F` / `Esc` | Toggle / Exit Full-Screen Immersion | `Esc` exits when no dialog is open |
| `N` or `Q` | Quick Add Task | Outside inputs |
| `?` | Shortcuts Help Dialog | Outside inputs |
| `[` | Collapse / expand sidebar | Outside inputs |
| `F` | Open Focus Mode | Outside inputs |
| `Shift + D` | Toggle Light / Dark mode | Outside inputs |
| `G` then `D/Y/U/E/B/I/P/T/C/L/O/N/R/F/S/H/M/W/J/V` | Navigate to Dashboard / Today / Routines / Shutdown / Planner / Briefing / Projects / Tasks / Calendar / Timeline / Goals / Notes / Review / Focus / Settings / Help / Team / Wellness / Finances / Passwords | 1200ms chord window, or as long as the page letters are on screen |
| `Ctrl` / `⌘` alone | Show each button's shortcut (`KeyHints.tsx`, `shortcutHints` setting) | After 280ms held, or on a tap. Stays 6s after release; any key, click, `Esc` or `Ctrl/⌘` again hides it |

---

## 5. Exact Core Algorithms & Business Logic Formulas

### 5.1 Progress Roll-Up (`src/lib/metrics.ts`) — Linear `O(T + P)`
- **Task completion:** `taskCompletion(t) = t.status === 'done' ? 100 : clamp(0, 100, Number(t.progress) || 0)`
- **Project progress (`projectProgressMap`):**
  1. Single `O(T)` pass aggregates `{ sum, count }` of `taskCompletion(t)` by `t.projectId`.
  2. Completed projects = `100%`; `manual` projects = `p.progress`; `auto` projects = `Math.round(sum / count)` (or `p.progress` if 0 tasks).
  3. **Sub-project roll-up:** Non-cancelled child projects (`p.parentProjectId`) roll into their parent auto-progress project: `Math.round((directTaskSum + sum(childProgress)) / (directTaskCount + childCount))`.
- **Goal progress (`goalProgress`):**
  Averages every linked non-cancelled project's `%` AND every direct task (`t.goalId === goal.id && !t.projectId`) using `taskCompletion(t)` (partial `%`, never binary 0%/100%).

### 5.2 Productivity Score (`src/lib/metrics.ts`)
`0–100 = 40% × (on-time completion rate of tasks finished this week) + 30% × (tasks completed ÷ tasks due this week) + 30% × min(100%, focusHours ÷ weeklyFocusTargetHours)`
where `focusHours` = Pomodoro sessions + timer sessions `>= 50 min`.

### 5.3 Orbit Dial Sizing & Collision-Free Label Solver (`HomeLayouts.tsx` & `orbitLayout.ts`)
- **Dot Radius (`dotRadius`):**
  - `hrs = max(0.25, t.estimatedHours || 0.5)`
  - `timeScore = min(1, log1p(hrs) / log1p(16))`
  - `PRIORITY_WEIGHT = { critical: 1, high: 0.72, medium: 0.42, low: 0.15 }`
  - `critScore = min(1, PRIORITY_WEIGHT[t.priority] + (isOverdue(t) ? 0.22 : 0))`
  - `score = (orbitTimeWeight * timeScore + orbitCriticalityWeight * critScore) / (orbitTimeWeight + orbitCriticalityWeight)`
  - Adaptive scale by visible count: `<=5 → 9.5 + score*10`, `<=10 → 8 + score*8.5`, `>10 → 6.5 + score*7`.
- **Ring Angles (`computeRingAngles`):** Spreads markers across a `304°` arc (`-60°` to `240°`), preserving a `56°` clear corridor at 12 o'clock for ring badges and staggering phase across rings.
- **Label Placement (`placeOrbitLabels`):** Evaluates outward-biased candidate rects around each marker, scoring `overlapArea * 50_000 + oobArea * 25_000 + distance` against fixed obstacles (Sun, ring badges, all markers) and already-placed labels. In `auto` mode, falls back to `sparse` (hiding secondary meta) whenever `items.length > 6` or any overlap occurs.

### 5.4 Deterministic Portfolio Health RAG (`src/lib/portfolioHealth.ts`)
Evaluated on active projects (`planning`, `active`, `blocked`, `waiting`):
- **Red:** `status === 'blocked'` OR `slipDays > 0` (past `endDate` with `progress < 100`) OR `overdueCritical >= 2` OR `elapsedPct - progress >= 30`.
- **Amber:** `overdueTasks >= 1` OR `elapsedPct - progress >= 15` OR `actualHours > plannedHours * 1.25` OR any `raciGaps()` on a team project.
- **Green:** None of the above. Sorted Red → Amber → Green, then by `overdueTasks` desc.

### 5.5 Mind Map Layout (`src/lib/mindMapLayout.ts`)
Node sizes: `goal 220×66`, `project 200×56`, `task 196×46`, `note 192×54`, `person 184×48`, `team 192×52`. Gaps: `V_GAP=14`, `H_GAP_L1=56`, `H_GAP_L2=44`, `H_GAP_L3=38`, `ISLAND_GAP_X=72`, `ISLAND_GAP_Y=68`. Groups every Goal with its projects, tasks, and linked notes into its own non-overlapping island, plus `__team__` (Team & People) and `__standalone__` islands.

### 5.6 Team Date Safety & RACI (`src/lib/team.ts`)
- **Local-date helpers:** `localDayOf()`, `doneDay()`, `createdDay()` convert timestamps to local `yyyy-MM-dd` (never UTC `.toISOString().slice(0, 10)`).
- **Org subtree:** `subtreeIds()` traverses both `manager_id` and dotted-line `ReportingLine`s.
- **Utilization:** Compares assigned open estimated hours against `person.weeklyCapacityHours ?? 40`.

### 5.7 Quick-Add Grammar (`src/lib/quickParse.ts`) & Markdown Security (`src/lib/markdown.ts`)
- **Quick-add tokens:** `@project`, `^goal`, `#tag`, `!critical|!high|!medium|!low`, `~2h|30m`, `+person`, `// notes`, natural dates (`today`, `tomorrow`, `friday`, `next week`), recurrence (`every week`).
- **Markdown sanitization:** `marked` (GFM) → `DOMPurify.sanitize` with `FORBID_ATTR: ['style']`, `FORBID_TAGS: ['style','form','video','audio','source','picture','object','embed','link','meta']`, `ALLOWED_URI_REGEXP` allowing only `https:`, `mailto:`, `orbit-blob:`, `data:image/(png|jpeg|gif|webp|avif);base64,`, and relative paths. Remote `<img>` tags are replaced with safe text links (`🖼 alt (not loaded)`) so no external tracking pixel ever fires.

### 5.8 Routines (`src/lib/routines.ts`, `customRoutines.ts`)
A day is a gapless `00:00–24:00` list of blocks. `validateDay()` refuses gaps, overlaps, unnamed blocks and under 7h of sleep, for the everyday schedule and for every weekday that differs. The editor only moves shared boundaries, splits or merges blocks. `getRoutineById(id, custom)` is the one lookup, so Today, Calendar, Focus and Briefing treat custom routines like the built-in ten. Routines from a file go through `sanitizeCustomRoutine()`.

### 5.9 iCalendar (`src/lib/ics.ts`, `icsExport.ts`, `externalCalendars.ts`)
RFC 5545 in plain TypeScript. Import keeps wall clock plus zone (IANA, Windows and fixed-offset names), so a 09:00 meeting stays at 09:00 across a clock change. Recurrence (`DAILY` to `YEARLY` with `INTERVAL, COUNT, UNTIL, BYDAY, BYMONTHDAY, BYMONTH, BYSETPOS, WKST`), `EXDATE`, `RDATE` and moved occurrences are expanded only for the days on screen. Limits: 10 MB, 20,000 events. Unsupported rules are reported, not guessed. Busy events count when Sundial looks for a free slot.

### 5.11 Merging Goals & Projects (`src/lib/combine.ts`, `src/db/combineRepo.ts`)
`mergeInto(kind, sourceId, targetId, name)` runs in one Dexie transaction. Start = the earlier known start; end = the later known end; an ongoing goal has no end, so it wins. Tasks move to the target and keep their own dates. Notes (ids and `[[Goal: …]]` text), time entries, feedback, meetings, saved views, goal links, sub-projects and `dependsOn` follow; links that would loop are dropped. A closed target reopens when the source is open, and progress becomes automatic when there are tasks. Undo and Redo restore every row with a new `updatedAt`, so a synced device takes the restored version.

### 5.10 Executive Brief (`src/lib/executiveBrief.ts`)
One pass over projects, tasks and time entries, with capped lists. RAG comes from `portfolioHealth.ts`. "Upcoming" is always the next 14 days. Personal projects and tasks without a project are left out unless included. Team load needs Team mode: estimated hours due in 7 days against `weeklyCapacityHours`.

### 5.12 Completed Tasks (`src/lib/completed.ts`, `CompletedTasks.tsx`)
`completedItems()` filters done tasks by their local completion day (`doneDay()`, never UTC) in one pass, newest first. Days late = completion day minus due day, never below 0. Done tasks with no `completedAt` only show in **All time**. The export is a CSV with a byte-order mark, so Excel reads accents correctly, and formula-like text is escaped. The Tasks CSV in Settings has `completedDate`; importing it keeps the exact time when the day is unchanged.

### 5.13 Handover Files (`src/lib/handover.ts`, `src/db/handoverRepo.ts`, `xlsx.ts`, `xlsxRead.ts`)
- **Scope:** one or more tasks, a project or a goal, with sub-projects, tasks, subtasks, linked notes and `blobs`. Links to anything outside are cut. Reminders, time slots, sprint marks, time entries, feedback and meetings never go along; people go by name and job title only.
- **File:** visible sheets (Handover, Projects, Tasks, Subtasks, Notes) for reading, and a hidden **Sundial data** sheet with the exact records as base64 JSON in 32,000-character rows, with a format number and a fingerprint. The `.txt` report is not importable.
- **Edits made in Excel:** the visible cells are compared with what Sundial would write from the hidden records, matched by the `Sundial ref` column. Known fields that differ are applied; anything else is reported.
- **Import:** every field is checked (`sanitizeHandover`). `planHandover` only adds: a known `id` is skipped. A goal that is already here gains only links to new projects. Imported records get a new `updatedAt`, so a synced device takes them. One transaction, with Undo and Redo.
- **Excel code:** no dependency. The writer stores without compression and always writes text as text, never a formula. The reader uses the browser's `DecompressionStream`, reads values only, and stops at 400 MB unpacked.

### 5.14 Notes Editor (`src/lib/noteDoc.ts`, `noteExtensions.ts`, `NoteTextEditor.tsx`)
TipTap (ProseMirror) on one page. `Note.content` and `Task.notes` stay Markdown strings, so nothing migrates and older versions, backups and sync read them. `parseNote` turns the text into a document and remembers the source of each block; `serializeNote` writes unedited blocks back word for word and escapes typed characters that would otherwise turn into formatting. HTML it has no button for is kept as a locked block. Pasted content passes through the schema, remote images are not loaded, and links are limited to the safe schemes.

**Export (`src/lib/noteExport.ts`):** `noteText` and `noteDocx` build both files from the parsed document, with no dependency (`zip.ts` is shared with the Excel export). `NoteExportMenu` reads pictures from `blobs`; WebP and AVIF become PNG for Word.

### 5.15 Deleting & Exact Undo (`src/db/removal.ts`, `src/store/confirm.ts`, `src/lib/deleteActions.ts`)
`askDelete` warns, deletes and shows the message. `removeWithUndo(label, tables, work)` runs in one Dexie transaction and records the rows it drops and the fields it changes elsewhere. Undo puts the rows back and resets only those fields, so later edits are kept. The message's Undo button and Ctrl+Z share one history entry (`undoEntry`), so nothing is undone twice.

---

### 5.16 Where a Task Lives (`src/lib/taskHome.ts`, `src/lib/filters.ts`)
- A task sits in one project, or straight in one goal (`goalId` set, `projectId` null), or in neither. Setting one clears the other.
- Every view asks the same code: `homeOf(task)` from `useWorkspace()` for the name, color and category; `projectsInGoals` for a goal's projects with sub-projects at any depth; `workScope` for the Goals and Projects filters. A filter on something deleted is ignored. Never read `projectById.get(task.projectId)` alone to label a task.

### 5.17 Lists at 20,000 Tasks
- Only what is on or near the screen is drawn: Tasks groups (`WhenNear`), Board columns (100 cards at a time), Flow, Timeline, Planner and Mind map (`inView`, `nodeOnScreen`). A new list needs the same.
- Never build a group with `[...list, item]` or a `filter` per group; one pass with a `Map` is enough.

### 5.18 Undo as One Step (`src/store/history.ts`)
- `groupHistory(label, work)` turns everything one action changes into one Ctrl+Z. `clearHistory()` runs after a restore, a fresh start or a cleared team, since old steps would bring back rows that no longer belong.

### 5.19 Spreadsheets (`importCSV`)
- Tasks CSV has a `goal` column beside `project`. A missing column, or a date Excel rewrote in its own format, leaves the record as it was; an empty cell clears it.

## 6. Screen-by-Screen Summary (All 18 Routes)

1. **Home (`dashboard`):** Renders Classic, Bento, Orbits, or Dock home + `QuickCaptureBar` + Morning Briefing entry.
2. **Today (`today`):** Hour-by-hour timeblocking, drag/reorder tasks, 1-click Rollover of unfinished tasks, Today's meetings, `My work | My team` scope, Focus Mode launch.
3. **Planner (`planner`):** Infinite dot-grid whiteboard for Goals → Projects → Sub-projects → Tasks, drag-to-position & drag-to-reparent (with cycle guard), Bézier connectors, double-click quick add, Characteristics Inspector, fullscreen.
4. **Briefing (`briefing`):** Ranked daily plan fitting `dailyHours`, waiting items, upcoming week, at-risk projects, 1-click "Plan today".
5. **Tasks (`tasks`):** Table (grouped, inline-editable, bulk edit, saved views), Kanban Board, Flow dependency chart, and **Completed** (`#/tasks?layout=completed`: finished tasks by period, with an Excel export).
6. **Projects (`projects` & `projects/:id`):** Grid/List view, templates, Copy Project, repeating projects; Detail page with Board, Table, Timeline, Notes, and Accountability (RACI) tabs.
7. **Goals (`goals`):** Reorderable goal cards with progress rings (partial `%` roll-up), inline quick edit, linked projects & direct tasks, linked notes.
8. **Notes (`notes`):** Collapsible search/list pane, `NativeSelect` type filter, multi-link `LinkPicker` chips, `NoteTextEditor` (one Word-like page, own undo/redo, tables, checklists, colors/highlights, images + lightbox, `[[` & `@` autocomplete, templates, `Promote tasks`), Mind Map toggle.
9. **Calendar (`calendar`):** FullCalendar Month/Week/Day/Agenda with drag-to-reschedule/resize Today timeblocks, the routine overlay, read-only imported calendars, and `.ics` import/export.
10. **Timeline (`timeline`):** Gantt chart with Day→Year zoom, configurable 2+ year horizon, ongoing goals full range, empty goals shown, dependencies, critical path (Advanced), legend, fullscreen.
11. **Review (`review`):** Unified executive hub: Period Review (weekly/monthly/quarterly + Markdown/Print), **Portfolio Health RAG**, Trends (Chart.js burndown, velocity, distribution), People & Team tab, and the one-page **Executive Brief** (Markdown, print or PDF).
12. **Focus (`focus`):** Full-screen Pomodoro timer, optional pinned quote, active task, next 4 tasks, overdue count.
13. **Team (`team`):** Org Chart, Flowchart (pan/zoom, fold, dotted-line managers), People & Units, Feedback, Meetings, Team & Person Reports (CSV/Print, 1-click `Start 1:1 Note`), Team OS import/export.
14. **Wellness (`wellness`):** Optional private meal (~200 foods, North Indian first) & activity tracker (WHO 150 min/week).
    **Finances (`finances`):** Optional and encrypted. Overview, Payments (statement import and sorting), Reports (each category by month and year, balance sheet), Own and owe, Plan. Statement reading is in `src/lib/finance/statement.ts`, with its own reader for old `.xls` files (`xls.ts`); payments repeated in overlapping statements in `repeats.ts` (bank reference, then date, amount and balance); sorting in `tagging.ts` and `categories.ts` (a payment's own category, then a rule for payee and amount, for kind of bill, for payee, then known names and words); every sum in `sums.ts` and `reports.ts`. Tests: `tests/finance.test.mjs`.
15. **Settings (`settings`):** Profile, Appearance (4 layouts, 13 design themes, Light/Dark/System, Minimalistic Mode, `remoteFonts`, `shortcutToasts`), Planning (`dailyHours`, `timelineHorizonYears`, Orbit weights/style/labels, Advanced planning), Team & Wellness toggles, Data & Backups (JSON/CSV, handover import, Folder backup, Native backups, Restore points, Start fresh), Desktop Updates.
16. **Help! (`help`):** Illustrated guide with SVG micro-animations and Personal / Professional example switcher.
17. **Routines (`routines`):** 10 built-in routines plus the person's own: duplicate and edit, start from scratch, change single weekdays, delete with Undo.
18. **Evening Shutdown (`shutdown`):** 4 steps: what got done, roll over or unschedule, a two-line note saved as a Personal note tagged `#daily-review` and linked to the day's projects, and tomorrow's first anchor with 3 priorities.

---

## 7. Desktop (Tauri v2) & Multi-Target CI/CD Specification

### 7.1 Tauri Configuration (`desktop/src-tauri/tauri.conf.json`)
- `productName`: `"Sundial"` · `version`: `"../../package.json"` · **`identifier`: `"io.github.satishblip.orbit"` (NEVER CHANGE)**.
- Default window: `1320×860` (`minWidth: 380`, `minHeight: 520`, centered).
- **Strict CSP:** `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self' https://api.github.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`.
- **`dragDropEnabled: false` (required):** Tauri's own file-drop handler otherwise takes every drop on macOS and Windows, and no HTML drag and drop works in the app.
- **Updater:** Minisign public key verified against `https://github.com/satish-blip/Efficiency-Organisation_Projects/releases/latest/download/latest.json`.

### 7.2 Rust IPC Commands (`desktop/src-tauri/src/lib.rs` & `reminders.rs`)
1. `save_backup` *(async)* — validates `{"app":"orbit"}`, atomic write (`0600` on Unix), prunes to 30 daily / 20 pre-update / 10 before a merge.
2. `list_backups` *(async)* — lists daily & pre-update `.json` backups.
3. `read_backup` *(async)* — reads validated backup file.
4. `clear_backups` *(async)* — clears disk backups & `reminders-shown.json`.
5. `open_backup_folder` — opens `Backups/` in Finder / Explorer.
6. `save_download` *(async)* — allowlisted `.json`, `.csv`, `.md`, `.txt`, `.ics`, `.xlsx`, `.docx`, `.png` export to `~/Downloads`. Excel content arrives as base64 and must be a zip.
7. `open_release_page` — opens strictly validated GitHub Releases URL.
8. `check_app_update` *(async)* — 15s timeout, caches `PendingUpdate` in memory so Install skips re-fetching manifest.
9. `get_update_progress` — returns live download bytes, total, speed, and phase.
10. `cancel_app_update` — signals `tokio::select!` cancellation token so the `(X)` / Cancel button aborts downloads immediately.
11. `install_app_update` *(async)* — downloads signed update with live progress & cancellation, installs in place, restarts.
12. `check_legacy_app` / `remove_legacy_app` — detects & cleans up legacy `Sundials and Sticks.app` / `SS.app` on macOS.
13. `schedule_reminders` / `notify_now` — 10s background reminder polling thread & native OS notifications.
14. `sync_choose_folder` / `sync_folder` / `sync_forget_folder` / `sync_list` / `sync_read` / `sync_write` — the Sync Folder. The folder comes only from the native picker, never from the page, and only `orbit-sync-*.json` names are accepted.
15. `save_attachment` *(async)* — a task's attached file (base64) to `~/Downloads`; documents, pictures, sound, video and zip only.
16. `open_web_link` — opens an http, https or mailto address in the person's own browser or mail app. The window opens no second window, so every web link goes through this (`openWebLink`, `sendWebLinksToBrowser` in `src/lib/desktop.ts`).
- **Printing** is Tauri's own command and needs `core:webview:allow-print` in `capabilities/default.json`; call `printPage`, never `window.print` directly.
- **macOS Fullscreen-Safe Close:** Uses `HIDE_GEN` + `app.hide()` (exiting fullscreen cleanly before hiding) so closing the window never leaves a black screen on macOS.

### 7.3 CI/CD Release Pipeline (`.github/workflows/orbit-mac-app.yml`)
- Triggered on tags `Sundial-v*` (plus legacy `SS-v*`, `orbit-v*`), PRs touching `personal-project-manager/**`, and `workflow_dispatch` (publishes the version in `package.json` unless **publish** is off).
- **Immutable releases:** all files go into a draft, the installers and `latest.json` are checked, and only then is it published. A version that is already published stops the build at once.
- **Tag-version guard:** Aborts if tag version does not match `personal-project-manager/package.json`.
- **Matrix:**
  - `macos-latest`: builds Universal `.dmg` (`Sundial-mac.dmg` + `Sundial-vX.Y.Z-mac.dmg`) AND split `aarch64-apple-darwin` + `x86_64-apple-darwin` signed updater tarballs (~50% smaller download than Universal).
  - `windows-latest`: builds per-user NSIS installer (`Sundial-windows-setup.exe` + `Sundial-vX.Y.Z-windows-setup.exe`).
- Runs `cargo test` on both OSes, publishes signed `latest.json`, and attaches legacy `SS-*` aliases so older download links never break.
