# Team Management System

A web-based **team operating system** for a small professional team (built for an actuarial / analytics team).
It replaces scattered Excel trackers for team structure, projects, tasks, feedback, meeting notes and workload
with one simple, fast application.

> This is **not** an HR system. It stores only name, job title, manager, team and optional skills,
> areas of responsibility and notes. No employee numbers, salary, contracts, dates of joining, addresses,
> personal contact details or payroll data.

## Features

| Module | What you get |
|---|---|
| Team directory | People with job title, manager, team, skills, responsibilities and notes; profile pages with everything about a person in one place |
| Org hierarchy | Interactive org chart (zoom, search, expand/collapse, drag-and-drop to change manager), tree, by-manager and by-team views, matrix / dotted-line reporting, loop prevention |
| Projects | Dashboard, Kanban and Gantt views; members with allocation %, milestones, deliverables, automatic RAG health with reasons |
| Work management | My / team / all tasks, list and drag-and-drop board, overdue and due-this-week views, progress tracking |
| Feedback & development | Manager, project, peer, development and coaching feedback with ratings and follow-ups; trends and coaching timeline |
| Meeting notes | 1:1s, project reviews, team meetings and coaching sessions with decisions and action items, linked to people, projects and feedback |
| Dashboards | Executive, manager and personal dashboards; workload and capacity (overloaded / balanced / available) |
| Excel import / export | XLSX and CSV; smart column mapping, validation, preview of creates / updates / duplicates / errors, error report, templates, full-workbook export |
| Backup & recovery | Daily / weekly / monthly automatic backups, manual backups, safety backups before imports and restores, recycle bin, version history with revert, audit log |
| Search | Full-text search across people, projects, tasks, feedback and meetings; command palette (⌘K); saved searches |
| AI assistant | Ask questions ("Who is overloaded?", "Which projects are delayed?") and generate weekly / monthly / development / project health / workload / performance reports. Uses Claude when an API key is set, and a built-in offline engine otherwise |
| Security | Local login and Microsoft Entra ID sign-in, Admin / Manager / Employee roles with hierarchy-based data scoping, full audit trail |

## Browser version (no install)

[`web/index.html`](web/index.html) is a single, self-contained HTML page with the same modules, hosted on GitHub Pages:
**https://satish-blip.github.io/Efficiency-Organisation_Projects/team-management-system/web/**

* Dashboard, people and profiles, org chart (drag to change manager, loop prevention, matrix lines), projects
  (list, kanban, Gantt, RAG health), tasks (list and board), feedback with trends, meeting notes with action items,
  offline reports, global search and per-module notes.
* Excel/CSV import and export with the **same sheet and column names** as the full-stack version, with preview
  (create / update / unchanged / duplicate / error) and an error report. So files move between the two versions.
* Health and workload rules match `backend/app/services/analytics.py`.
* **Fast entry**: type a task in one line and press Enter, e.g. `Draft committee paper @Aisha #IFRS !high fri`
  (`@` person, `#` project, `!` priority, a day at the end for the due date), or paste many lines to add them all.
  Press **N** anywhere for quick add, **/** to find or jump to anything, **?** for all shortcuts. Forms keep the rare
  fields under "More details", use one-tap chips and date shortcuts, and offer **Save & add another**; Ctrl+Enter saves.
  Tick a box to finish a task. Nothing asks "Are you sure?": every change can be undone from the Undo bar.
  See [docs/08-ui-design.md](docs/08-ui-design.md#82a-fast-data-entry).
* Opens on the org chart. Double-click a name (or "Open page") for that person's page with their contributions:
  completed tasks, projects, action items, feedback and meetings.
* **Start fresh with my team** clears the sample data and adds your people in one go
  (one per line: `Name | Job title | Manager | Team`, or paste columns from Excel).
* **Download app (.html)** saves the whole app as one file that runs from any folder, offline, with the Excel
  library inlined. "With my data" embeds the current data so a colleague opens it pre-filled.
* Data is stored in the browser (`localStorage`) and never sent anywhere, including GitHub. Backup downloads a JSON file;
  snapshots are taken daily and before imports and restores; deletes go to a recycle bin.
* It is single-user: there is no login or role-based scoping, and the AI assistant is replaced by rule-based reports.
  Use the full-stack version when several people need to share one dataset.

Open it locally by double-clicking the file; the Excel features load SheetJS from its CDN, so they need a connection.

## Tech stack

Next.js 16 · React 19 · TypeScript · Tailwind CSS 4 · React Flow · Recharts · SheetJS ·
FastAPI · SQLAlchemy 2 · Alembic · PostgreSQL 16 · APScheduler · Anthropic SDK

## Documentation

Design documentation lives in [`docs/`](docs/README.md): architecture, ER diagram and database schema, API design,
security, backup and recovery, the Excel framework, the AI assistant and UI wireframes.

## Quick start with Docker

```bash
cd team-management-system
cp .env.example .env
# edit .env: set TMS_SECRET_KEY and TMS_BOOTSTRAP_ADMIN_PASSWORD; set TMS_SEED_DEMO=true to try it with demo data
docker compose up -d --build
```

Open http://localhost:3000 and sign in as `admin` with the bootstrap password.
With `TMS_SEED_DEMO=true` the demo data is loaded before the bootstrap step, so these demo accounts exist instead,
all with password `Demo-Password-1` (change them, or start without demo data, before real use):

| Username | Role | Sees |
|---|---|---|
| `admin` | Admin | everything |
| `priya` | Manager (head of analytics) | the whole team |
| `satish` | Manager | his reports and matrix reports |
| `aisha` | Employee | her own work and feedback |

## Local development

Requirements: Python 3.12+, Node 20+, PostgreSQL 16.

```bash
# database
createuser -s tms && createdb -O tms tms        # or use: docker compose up -d db

# backend
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
alembic upgrade head
python -m app.seed                               # optional demo data
uvicorn app.main:app --reload                    # http://localhost:8000/api/docs

# frontend (new terminal)
cd frontend
npm install
npm run dev                                      # http://localhost:3000
```

The frontend proxies `/api/*` to `BACKEND_URL` (default `http://localhost:8000`).

### Tests and checks

```bash
cd backend
createdb -O tms tms_test                         # tests use TMS_DATABASE_URL=.../tms_test
pytest                                           # API, permissions, import/export, backup/restore
ruff check .

cd ../frontend
npm run lint                                     # TypeScript type check
npm run build
```

## Configuration

All backend settings are environment variables with the `TMS_` prefix; see [`.env.example`](.env.example) and
`backend/app/config.py`. The important ones:

| Variable | Purpose |
|---|---|
| `TMS_DATABASE_URL` | PostgreSQL connection (SQLAlchemy URL, `postgresql+psycopg://…`) |
| `TMS_SECRET_KEY` | Signs session tokens. Required in production |
| `TMS_COOKIE_SECURE` | `true` when served over HTTPS |
| `TMS_BOOTSTRAP_ADMIN_USERNAME` / `_PASSWORD` | First admin account, created on first start |
| `TMS_MS_TENANT_ID`, `TMS_MS_CLIENT_ID`, `TMS_MS_CLIENT_SECRET`, `TMS_MS_REDIRECT_URI` | Microsoft Entra ID sign-in ([setup](docs/04-security.md#registering-the-entra-id-app)) |
| `TMS_BACKUP_STORAGE` | `local`, `s3` or `azure` (build the backend image with `INSTALL_CLOUD_STORAGE=true` for the cloud clients) |
| `TMS_ANTHROPIC_API_KEY` | Enables Claude for the assistant; leave empty for offline mode |

## Operations

* **Users**: Admin → Users. Create accounts, set roles and link each account to a person in the directory.
  For Microsoft sign-in, use the person's Microsoft sign-in name as the username.
* **Backups**: Data → Backups. Download copies regularly, or configure S3 / Azure storage.
* **Restoring**: Data → Backups → Restore (a safety copy of the current data is taken first).
* **Upgrades**: pull, `docker compose up -d --build`; migrations run automatically on start.

## Notes

* SheetJS is installed from its official CDN (`cdn.sheetjs.com`), as recommended by the SheetJS project;
  the npm registry copy is outdated. Allow that host if your network restricts package downloads.
* Full-text search uses PostgreSQL; no extra search service is needed.

## Licence

MIT, see the repository [LICENSE](../LICENSE).
