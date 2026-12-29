# Sundial

<img src="public/icon-512.png" alt="Sundial app icon: the sun, a stick in the ground and its shadow" width="96" align="right">

Personal Project, Goal, Notes & Team Manager (formerly called **Orbit** / **SS**). The name comes from how people kept
time before clocks: the shadow of a stick or sundial.
Renaming changed only what you see: data, backups and storage keys still use `orbit`, so
everything saved by earlier versions opens in Sundial as it is.

Sundial is a personal work operating system for one professional: projects, tasks, goals, notes,
time tracking, team management and reviews in one fast, offline-first app. It is designed to replace spreadsheets,
notebooks and scattered to-do lists for someone juggling work delivery, AI/ML learning,
certifications, research and long-term career goals.

- **Open the app:** https://satish-blip.github.io/Efficiency-Organisation_Projects/personal-project-manager/app/
- **Download the offline single file:** [`download/orbit-standalone.html`](download/orbit-standalone.html)
  (save it anywhere and double-click; no install, no internet)

Everything you enter stays in your browser (IndexedDB). There is no backend and no account.

![Dashboard](docs/screenshots/dashboard.jpg)

## Features

| Area | What you get |
|---|---|
| **Home** | A calm start page: up next (overdue first, then priority), goals, what is due in the next 14 days and four counts (active projects, overdue, due this week, due in 14 days); charts live on Review |
| **Flowcharts** | Draw workflows, processes and dependencies with the Flow Studio editor, put people from your Team on each step, and open or export Flow Studio files |
| **Passwords** | Saved logins behind one master password, encrypted on your device (AES-256-GCM, Argon2id), with a recovery key, automatic locking, checks for weak and reused passwords, CSV import, and a generator for passwords you can remember. [How it is protected](docs/passwords.md) |
| **Projects** | Unlimited projects with name, description, category, priority, 8 statuses, dates, auto or manual progress, notes, tags and colour; card and list layouts; filters and sorting; project page with board, table, timeline and notes tabs; templates as an optional start; **repeating projects** and "starts after" links with Advanced planning |
| **Templates** | AI Learning Project, Certification Study Plan, Software Development Project, Research Project, Business Initiative, Personal Goal: each creates scheduled tasks, milestones and dependencies |
| **Tasks** | One page with a Table / Board switch. Title, description, status, priority (one field: Critical, High, Medium, Low), start/due dates, dependencies (comes after / comes before), notes, tags, estimated/actual hours, attachments, project, milestone, recurrence. Status and progress stay in step (Done is 100%, back to Todo is 0%) |
| **Table view** | Monday.com-style grouped table (by project, status or priority) with sorting, multi-filtering, column visibility, bulk edit, search and inline editing of every cell |
| **Briefing** | A daily briefing (from Home or Today, `G I`): a ranked plan for today that fits your hours (and says why), what is waiting, what is coming up this week and which projects are at risk; one click plans it on Today; a morning notification |
| **Today** | The day laid out hour by hour; drag tasks from a tray onto the day, move and resize them, tick them off; **Focus mode** opens from here (full screen, Pomodoro, one task in focus with Done and *Pick another task*, the next four after it, and overdue work behind a count); on phones Today has *Schedule* and *To place* tabs |
| **Calendar** | Month, week, day and agenda views of tasks, milestones and project deadlines; Today's time blocks in week and day views; drag to reschedule or resize (changes start, due date or block length, and moves what comes after), click a day or time to add a task |
| **Timeline** | Gantt chart of projects and their tasks (or projects only), including projects with no dated tasks yet, with day/week/month/quarter zoom, milestones, finish-to-start dependency arrows between tasks and between projects ("starts after"), critical-path highlighting, today marker, drag bars to move them and either edge to change start or end; changes save to the task or project and move dependent work |
| **Filtering & sorting** | Status, priority, project, category, tags, date range, completion %; sort by priority, deadline, risk, progress, project, estimated, actual, creation date; saved filters and smart views |
| **Goals** | Long-term goals linked to projects; completion calculated automatically with progress rings and bars; quick edit on each goal card for its title, date, category and its projects' status and progress |
| **Notes** | Project, task and personal notes (link any note to a project and a task; tasks list their notes) on a Word-like page with a formatting toolbar, clickable checklists, code blocks, tables, images (paste or upload) and links. The line with the cursor is highlighted, and the list shows names only (both in Settings → Notes) |
| **Time tracking** | Start / pause / resume / stop timer, Pomodoro sessions and manual entries; planned vs actual vs variance; daily, weekly and monthly time reports |
| **Review** | One place to look back. *Period review*: weekly, monthly and quarterly summaries (completed, delayed, time by project, planned vs actual, time reports), Markdown export and print. *Trends*: this week's score, burndown, velocity (average of finished weeks), completion rate, priority and time distribution, project progress |
| **Fast entry** | "Add a task" bar on the dashboard, tasks and project pages; quick add (Enter adds and closes, Ctrl/⌘+Enter adds and stays open for the next one) that understands `@project #tag !high ~2h friday every week // notes`, suggests projects and tags, adds a pasted list as one task per line (optionally chained in order), and sets project/date/priority for a whole batch with one click each (most-used projects as buttons, so a task with all three takes five clicks at most); Create & add another; Duplicate |
| **Drag and drop** | Drag tasks, projects and notes between views: a drop dock that opens right beside the dragged card (today, tomorrow, next week, plan today, focus now, copy, done), sidebar projects, table groups, goals, a calendar tray, timeline links, and files onto attachments, notes and import; every drop can be undone |
| **Copying** | Copy a project with all its tasks to a new start date (dates move, links kept); copy single tasks or many at once |
| **Reminders** | Reminders on tasks and projects shown as notifications on your computer, with quick presets |
| **Layouts** | Settings → Appearance → Layout: Classic (sidebar and cards), Bento (tiles, menu along the top), Orbits (work drawn as dots on rings around today) or Dock (tabs at the top, a floating dock at the bottom). Any layout works with any design theme; star favourites to list them first. Minimalistic Mode always uses Classic |
| **Advanced planning** | Off by default (Settings → Advanced planning): critical path on the Timeline, dependent work moving together, repeating projects and "starts after" links, and the full set of design themes. Anything already set up keeps working |
| **Help!** | A picture guide at the foot of the sidebar (`G H`): how goals, projects, tasks and notes fit together, how progress adds up, five steps to start, the life of a task, quick-add syntax, a daily rhythm, drag and drop, a page map and short answers to common questions. A Personal / Professional switch swaps every example (e.g. a fitness goal or a Q4 reserving goal). Buttons open the real thing. **Share feedback** writes an idea or problem to this repository's GitHub issues |
| **Team mode** | Off by default (Settings → Team mode), for managers. Import your org from Team OS (same browser or JSON/CSV/pasted list), or start a team from scratch. Org chart with drag-to-change manager, a Flowchart view (boxes and lines, pan/zoom, fold, top-down or left-to-right, dotted-line managers), "Needs input" in notes (a `- [ ] @Name …` line in any project, task, goal or person note shows on that person's page, in your notes on them and on their flowchart box until ticked), assign tasks with `+name`, RACI (Accountability tab on a project), feedback, meetings with action items, people and project reports (CSV, print), export back to Team OS. Personal mode is unchanged |
| **Wellness** | Off by default (Settings → Wellness), private and never in team exports. Type a meal in plain words ("2 roti, dal, salad") and get approximate calories and macros from a built-in table of ~200 foods, North Indian first. Log activity in words and track active minutes against the WHO 150 a week. Fully offline |
| **Finances** | Off by default (Settings → Finances), encrypted on the device behind a master password of its own (`G J`). Import bank and card statements (Excel or CSV): payments repeated in overlapping statements are left out, and the rest are sorted by payee, amount or kind of bill. See each category month by month and a yearly summary or balance sheet, what you own and owe, your savings by category and your net worth over time, and plan: how money is split, a safety cushion, savings goals and the years ahead |
| **Celebrations** | Confetti when a task is finished (off in Minimalistic Mode or with reduced motion) |
| **Search & commands** | Global search across projects, tasks, notes and goals; command palette (`Ctrl/⌘ K`), quick add with natural syntax, keyboard shortcuts |
| **Data** | IndexedDB storage, automatic LocalStorage snapshots, JSON and CSV import/export, restore points |
| **PWA** | Installable, works offline, app icons, local notifications, mobile-friendly, light and dark mode |
| **Desktop apps** | Sundial as a native Mac & Windows app, with disk backups and seamless signed updates: see [desktop/](desktop/README.md) |

## Quick start

```bash
cd personal-project-manager
npm install
npm run dev        # http://localhost:5173
```

The first launch loads realistic sample data (AI/ML learning roadmap, actuarial pricing software
project, professional certifications, career and personal goals). When you're ready to use your
own data, click **Start fresh** (dashboard banner, dashboard header, Settings → Data & backups, or
the command palette). It clears everything, keeps a restore point, and can set up your name, a
long-term goal and your first projects (typed or from templates) in one step.

| Command | What it does |
|---|---|
| `npm run dev` | Development server with hot reload |
| `npm run typecheck` | TypeScript check |
| `npm run build:pages` | Production PWA build into `app/` (what GitHub Pages serves) |
| `npm run build:standalone` | One self-contained HTML file into `download/orbit-standalone.html` |
| `npm run build:all` | Both builds |
| `npm run preview -- --mode pages` | Serve the `app/` build locally |
| `cd desktop && npm run build` | The Mac app (.dmg), on a Mac: see [desktop/README.md](desktop/README.md) |

## Documentation

- **[Style Guide & Design System (`v2.2.2`)](docs/STYLE_GUIDE.md)** — brand, tokens, 13 themes, 4 layouts, Minimalistic & Full-Screen Immersion modes, component specs
- **[System Architecture & Product Spec (`v2.2.2`)](docs/ARCHITECTURE_AND_PRODUCT_SPEC.md)** — full reproducibility blueprint: data models, Dexie schema, routes, shortcuts, algorithms, desktop IPC & CI/CD
- **[Mandatory Engineering Rules & Verification Checklist](docs/ENGINEERING_RULES_AND_CHECKLIST.md)** — 20 non-negotiable invariants & release governance
- [Installation guide](docs/installation.md)
- [Deployment guide: GitHub Pages and the offline file](docs/deployment.md)
- [Architecture overview](docs/architecture.md)
- [User guide: shortcuts, quick add, prioritisation and metrics](docs/user-guide.md)
- [Screens: what each view shows](docs/screens.md)
- [Desktop apps: install, updates without data loss, releases](desktop/README.md)
- [Roadmap](docs/roadmap.md)

## Tech stack

React 19 · TypeScript · Vite 8 · Tailwind CSS 4 · shadcn/ui-style components on Radix primitives
(with `class-variance-authority` and `tailwind-merge`) · Lucide icons · Dexie (IndexedDB) ·
Chart.js · FullCalendar · dnd kit · Framer Motion · cmdk · marked + DOMPurify · date-fns ·
vite-plugin-pwa (Workbox) · vite-plugin-singlefile.

## Privacy

Sundial has no server. Data is stored in your browser's IndexedDB, with automatic snapshots in
LocalStorage. Clearing site data in your browser deletes both, so keep a copy outside the browser:
pick a **Backup folder** (Chrome/Edge; a OneDrive or Google Drive folder syncs it to the cloud) or
download a JSON backup (**Settings → Data & backups**). Notifications are local and never leave the device.

## Licence

MIT, as for the rest of this repository.
