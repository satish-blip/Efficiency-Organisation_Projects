# Architecture

SS is a client-only single-page app. All state lives in the browser: IndexedDB for data,
LocalStorage for preferences, timers and backup snapshots.

```
┌──────────────────────────── Browser ────────────────────────────┐
│  React UI (features/*)  ←  useWorkspace() context (live queries) │
│        │ writes                         ▲ change notifications   │
│        ▼                                │                        │
│  db/repository.ts  ──►  Dexie  ──►  IndexedDB "orbit"            │
│        │                       └─► fake-indexeddb (fallback)     │
│        └─► db/backup.ts ──► LocalStorage snapshots / JSON / CSV  │
│  Service worker (Workbox) caches the app shell for offline use   │
└──────────────────────────────────────────────────────────────────┘
```

## Folder structure

```
personal-project-manager/
├── index.html                 Vite entry (redirects to app/ when served by Pages)
├── package.json               scripts: dev, typecheck, build:pages, build:standalone, build:all
├── vite.config.ts             pages (PWA) and standalone (single-file) build modes
├── tsconfig.json
├── public/                    icon.svg + PNG app icons (192, 512, maskable, apple-touch)
├── app/                       ◄ committed GitHub Pages build (PWA)
├── download/
│   └── orbit-standalone.html  ◄ committed single-file offline build
├── docs/                      guides and screenshots
└── src/
    ├── main.tsx               bootstrap: theme, open DB (with fallback), restore/seed, auto-backup, SW
    ├── App.tsx                hash router → pages (Calendar, Review lazy-loaded); old routes day/board/reports/analytics are aliases
    ├── index.css              Tailwind 4, design tokens (light/dark), Markdown + FullCalendar theming
    ├── types/models.ts        domain types: Project, Task, Goal, Note, TimeEntry, SavedView, BackupFile
    ├── db/
    │   ├── database.ts        Dexie schema v1, IndexedDB → in-memory fallback
    │   ├── repository.ts      all writes; derived fields, recurrence, time logging, cascades
    │   ├── backup.ts          JSON/CSV import-export, LocalStorage snapshots, auto-backup watcher
    │   └── seed.ts            deterministic sample workspace relative to today
    ├── lib/
    │   ├── priority.ts        Importance × Impact × Urgency, bands, urgency suggestion, risk score
    │   ├── metrics.ts         dashboard KPIs, productivity score, trends, burndown, velocity, time
    │   ├── criticalPath.ts    CPM forward/backward pass over task dependencies
    │   ├── filters.ts         task filtering, sorting, smart views, focus buckets
    │   ├── templates.ts       six project templates and their instantiation
    │   ├── quickParse.ts      quick-add natural syntax (@project #tag !high ~2h friday)
    │   ├── markdown.ts        GFM rendering, sanitising, excerpts
    │   ├── csv.ts             RFC 4180 CSV parse/serialise
    │   ├── notifications.ts   local notifications (service worker or page)
    │   ├── constants.ts       status/priority metadata, colours
    │   └── utils.ts           cn(), ids, dates, formatting, downloads
    ├── store/                 tiny observable stores (useSyncExternalStore)
    │   ├── settings.ts        preferences (LocalStorage) + theme application
    │   ├── timer.ts           time tracker and Pomodoro (survive reloads)
    │   ├── ui.ts              dialogs, palette, mobile nav
    │   └── toast.ts           toasts with undo actions
    ├── hooks/                 useWorkspace (data context), useRoute, useShortcuts, usePersistentState…
    ├── components/
    │   ├── ui/                shadcn/ui-style primitives: Button, Card, Dialog, DropdownMenu, Popover,
    │   │                      Tooltip, Checkbox, Switch, Segmented, Progress/Ring, Badge, Input…
    │   ├── layout/            AppShell, Sidebar, Topbar, Toaster, nav config, Logo
    │   ├── command/           CommandPalette (cmdk), QuickAddDialog, ShortcutsDialog
    │   ├── forms/             TaskDialog, ProjectDialog (templates), GoalDialog, TagInput, RatingInput
    │   ├── common/            badges, StatCard, PageHeader, MultiSelect, TaskFilterBar, chart theme
    │   └── timer/             TimerWidget
    └── features/
        ├── dashboard/         DashboardPage
        ├── projects/          ProjectsPage, ProjectDetailPage
        ├── tasks/             TasksPage, TaskTable, KanbanBoard, inline cells
        ├── calendar/          CalendarPage (FullCalendar)
        ├── timeline/          TimelinePage, GanttChart
        ├── goals/             GoalsPage
        ├── notes/             NotesPage, NoteTextEditor, noteExtensions, MindMapView
        ├── review/            ReviewPage (tabs: PeriodReview from reports/, Trends from analytics/)
        ├── reports/           PeriodReview (+ time reports)
        ├── analytics/         Trends
        ├── focus/             FocusPage (Pomodoro)
        └── settings/          SettingsPage
```

## Component hierarchy

```
<StrictMode>
└─ <DataProvider>                       live Dexie queries → Workspace context
   └─ <App>                             hash route → page
      └─ <AppShell>                     shortcuts, Pomodoro ticker, due reminders
         ├─ <Sidebar>                   nav, active projects, collapse
         ├─ <Topbar>                    search trigger, <TimerWidget>, focus, theme, New task
         ├─ <main> → page
         │   ├─ DashboardPage           StatCard ×6, metrics strip, 4 charts, Up next, Goals, Deadlines
         │   ├─ ProjectsPage            filters, cards | list
         │   ├─ ProjectDetailPage       stats, Segmented → KanbanBoard | TaskTable | GanttChart | notes
         │   ├─ TasksPage               TaskFilterBar → TaskTable (cells…) | KanbanBoard (DndContext)
         │   ├─ CalendarPage            FullCalendar (month/week/day/agenda)
         │   ├─ TimelinePage            GanttChart (zoom, deps SVG, critical path, drag)
         │   ├─ GoalsPage               goal cards with Ring + linked project progress
         │   ├─ NotesPage               list + NoteEditor → NoteTextEditor
         │   ├─ ReportsPage             KPIs + deltas, trend, completed, delayed, variance, TimeReports
         │   ├─ AnalyticsPage           burndown, velocity, completion rate, distributions, progress
         │   ├─ FocusPage               Pomodoro ring, Overdue / Today / Next up (each task in one list)
         │   └─ SettingsPage            profile, appearance, focus, notifications, data, install
         ├─ <CommandPalette>            Ctrl/⌘ K
         ├─ <QuickAddDialog>            N
         ├─ <ShortcutsDialog>           ?
         ├─ <TaskDialog> <ProjectDialog> <GoalDialog>
         └─ <Toaster>
```

## Database schema (IndexedDB, Dexie version 1)

Database name: `orbit`. Indexes are listed after the primary key; `*` marks multi-entry indexes.

| Table | Primary key | Indexes | Record |
|---|---|---|---|
| `projects` | `id` | name, status, category, priority, owner, startDate, endDate, updatedAt, *tags | `Project` |
| `tasks` | `id` | title, status, projectId, priority, dueDate, startDate, completedAt, createdAt, updatedAt, inSprint, *tags, *dependencies | `Task` |
| `goals` | `id` | title, targetDate, *projectIds | `Goal` |
| `notes` | `id` | title, type, projectId, taskId, pinned, updatedAt, *tags | `Note` |
| `timeEntries` | `id` | taskId, projectId, start, source | `TimeEntry` |
| `savedViews` | `id` | name | `SavedView` |
| `meta` | `key` | | key/value |

### Project

| Field | Type | Notes |
|---|---|---|
| id | string (UUID) | |
| name, description, notes | string | |
| category | `Work` \| `AI/ML Learning` \| `Certification` \| `Professional Development` \| `Software` \| `Research` \| `Career` \| `Personal` | |
| priority | `critical` \| `high` \| `medium` \| `low` | |
| status | `not_started` \| `planning` \| `active` \| `blocked` \| `waiting` \| `on_hold` \| `completed` \| `cancelled` | |
| owner | string | |
| startDate, endDate | `yyyy-MM-dd` \| null | |
| progressMode | `auto` \| `manual` | auto = mean task progress |
| progress | 0–100 | used when manual |
| budget | number \| null | legacy (no longer shown) |
| tags | string[] | |
| color | hex | |
| createdAt, updatedAt | ISO timestamp | |

### Task

| Field | Type | Notes |
|---|---|---|
| id, title, description, notes | string | notes are Markdown |
| status | `todo` \| `in_progress` \| `review` \| `done` | |
| projectId | string \| null | related project |
| importance, impact, urgency | 1–5 | legacy (no longer used; kept so old backups load) |
| priorityOverride | boolean | true = keep manual `priority` |
| priority | priority band | derived unless overridden |
| startDate, dueDate | `yyyy-MM-dd` \| null | |
| dependencies | string[] | task ids this task waits on (finish-to-start) |
| tags | string[] | |
| estimatedHours, actualHours | number | actual grows with time entries |
| attachments | `{ id, name, type, size, url }[]` | files as data URLs (≤ 5 MB) or links |
| progress | 0–100 | forced to 100 when done |
| owner | string | |
| milestone | boolean | diamond on the timeline |
| inSprint | boolean | legacy (no longer used) |
| recurrence | `{ frequency: daily\|weekly\|monthly, interval, until }` \| null | completing creates the next occurrence |
| order | number | Kanban order within a column |
| completedAt, createdAt, updatedAt | ISO timestamp | |

### Goal, Note, TimeEntry, SavedView

| Table | Fields |
|---|---|
| Goal | id, title, description, category, targetDate, projectIds[], color, createdAt, updatedAt |
| Note | id, title, content (Markdown), type (`project` \| `task` \| `personal`), projectId, taskId, tags[], pinned, createdAt, updatedAt |
| TimeEntry | id, taskId, projectId, start, end, minutes, source (`timer` \| `pomodoro` \| `manual`), note |
| SavedView | id, name, filter (`TaskFilter`), sort (`{ key, direction }`), createdAt |

### Derived values (never stored)

- **Project progress (auto):** mean of task progress (done = 100).
- **Goal completion:** mean progress of linked, non-cancelled projects.
- **Priority score:** importance × impact × urgency.
- **Risk:** schedule pressure + open dependencies + estimate overrun, 0–100.
- **Critical path:** CPM per project over open tasks; durations are start→due spans in days.

### LocalStorage keys

| Key | Content |
|---|---|
| `orbit:settings` | preferences (theme, name, Pomodoro lengths, focus target, notifications, auto-backup…) |
| `orbit:tracker`, `orbit:pomodoro` | running timer state |
| `orbit:backup:latest` | latest full snapshot (BackupFile JSON) |
| `orbit:backup:<epoch>` + `orbit:backup:snapshots` | up to 5 hourly restore points |
| `orbit:ui:*` | view preferences (filters, layout, zoom, columns) |

## Design decisions

- **Hash routing** so the app works under a GitHub Pages sub-path and from `file://`.
- **One data context** with Dexie live queries: every view updates instantly, including across tabs.
- **All writes through `repository.ts`** to keep derived fields consistent (priority, completion,
  recurrence, actual hours, cascades on delete).
- **shadcn/ui pattern:** components are owned source built on Radix primitives, styled with
  Tailwind and design tokens, so they can be changed freely without a component library upgrade.
- **Two builds from one source:** the PWA build splits heavy pages (calendar, reports, analytics)
  into lazy chunks; the standalone build inlines everything into one file.
