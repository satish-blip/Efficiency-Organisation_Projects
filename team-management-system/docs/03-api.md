# 3. API design

* Base path `/api`, JSON in and out, dates as ISO `YYYY-MM-DD`, timestamps as ISO 8601 UTC.
* Interactive OpenAPI docs at **`/api/docs`** (the schema at `/api/openapi.json` is the source of truth).
* Authentication: the `tms_session` HttpOnly cookie set by `/api/auth/login`, or `Authorization: Bearer <jwt>` for scripts.
* Errors: standard FastAPI shape `{"detail": "message"}` (or a list for validation errors).
  `400` business rule violated, `401` not signed in, `403` not allowed, `404` not found or soft-deleted,
  `409` conflict (duplicate team name, existing reporting line), `422` invalid input, `429` account temporarily locked after repeated failed logins.
* Lists accept filters as query parameters and return arrays (team-sized data needs no pagination);
  the audit log and search take `limit`/`offset`.
* Every write is audited and versioned (see [Backup & recovery](05-backup-recovery.md)).

Roles: **A** admin, **M** manager (scope = self + direct, indirect and matrix reports), **E** employee.
"Scoped" means non-admins only see or change records about people in their scope.

## Auth and users

| Method | Path | Who | Purpose |
|---|---|---|---|
| POST | `/auth/login` | public | Username + password → session cookie. Lockout after 5 failures for 15 min. |
| POST | `/auth/logout` | any | Clear the session |
| GET | `/auth/me` | any | Current user, role, linked employee |
| POST | `/auth/password` | any | Change own password (policy enforced) |
| GET | `/auth/config` | public | Which login methods are enabled |
| GET | `/auth/microsoft/login` | public | Start Entra ID sign-in (auth code + PKCE) |
| GET | `/auth/microsoft/callback` | public | Complete sign-in, set session, redirect to app |
| GET/POST | `/users` | A | List / create login accounts |
| PATCH | `/users/{id}` | A | Change role, link employee, disable, reset password |

## Directory and hierarchy (modules 1–2)

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `/teams` | any | Teams with member counts |
| POST / PATCH | `/teams`, `/teams/{id}` | M, A | Create / rename teams |
| DELETE | `/teams/{id}` | A | Soft delete |
| GET | `/employees` | any | Directory with filters `q`, `team_id`, `manager_id`, `skill` |
| GET | `/employees/{id}` | any (detail scoped) | Profile: reporting chain, direct and matrix reports, projects, tasks, feedback, meetings, workload; sensitive sections only within scope |
| POST | `/employees` | M, A | Add a person |
| PATCH | `/employees/{id}` | M (scoped), A; E own skills/responsibilities | Update; manager changes checked for loops |
| PUT | `/employees/{id}/manager` | M (scoped), A | Re-parent (org chart drag-and-drop) |
| DELETE | `/employees/{id}` | M (scoped), A | Soft delete; direct reports move to the person's manager |
| GET | `/hierarchy/tree` | any | Nested tree (optionally `root_id`) |
| GET | `/hierarchy/graph` | any | Nodes + primary edges + matrix edges for the org chart |
| GET/POST/DELETE | `/reporting-lines` | read any; write M, A | Matrix / dotted-line relationships |

## Projects (module 3)

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `/projects` | any | List with health (green/amber/red), progress, filters `status`, `q`, `member_id` |
| POST | `/projects` | M, A | Create |
| GET | `/projects/{id}` | any | Detail: members & allocation, milestones, deliverables, task stats, health reasons |
| PATCH | `/projects/{id}` | A, M, or the project manager | Update |
| DELETE | `/projects/{id}` | M, A | Soft delete |
| PUT | `/projects/{id}/members` | A, M, PM | Replace the member list with roles and allocation % |
| POST/PATCH/DELETE | `/projects/{id}/milestones[/{mid}]` | A, M, PM | Milestones |
| POST/PATCH/DELETE | `/projects/{id}/deliverables[/{did}]` | A, M, PM | Deliverables |

## Tasks (module 4)

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `/tasks` | scoped | `view=mine|team|all`, filters `assignee_id`, `project_id`, `status`, `priority`, `due=overdue|week|month`, `q` |
| POST | `/tasks` | M for scope, PM for their project, anyone for themselves | Create |
| GET/PATCH/DELETE | `/tasks/{id}` | scoped; assignees may update status and progress | Read / update / soft delete |
| POST | `/tasks/bulk-status` | scoped | Move several tasks (board drag-and-drop) |

## Feedback and meetings (modules 5–6)

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `/feedback` | scoped | Filters: employee, reviewer, type, project, open follow-ups, date range |
| POST | `/feedback` | M/A any type within scope; anyone peer or project feedback about others | Record feedback (reviewer = author for non-admins) |
| PATCH/DELETE | `/feedback/{id}` | author, scoped managers, A | Update follow-up, soft delete |
| GET | `/feedback/trends` | scoped | Counts by type per month, rating trend |
| GET | `/feedback/timeline/{employee_id}` | scoped | Coaching timeline: feedback + 1:1s + coaching meetings |
| GET/POST | `/meetings` | scoped by attendee | Meeting notes with attendees, decisions, action items |
| GET/PATCH/DELETE | `/meetings/{id}` | attendees, scoped managers, A | |

## Dashboards (module 7)

| Method | Path | Who | Returns |
|---|---|---|---|
| GET | `/dashboards/executive` | M, A | Team size, active projects, task completion, health mix, workload distribution, upcoming deadlines, risks |
| GET | `/dashboards/manager` | M, A | For a manager's scope: team list, overdue, workload, feedback summary, open follow-ups |
| GET | `/dashboards/employee` | any | My tasks, my projects, recent feedback, development goals |
| GET | `/dashboards/workload` | M, A | Allocation % and weighted task points per person, with overloaded/available flags |

## Search (module 10)

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `/search?q=&types=` | any (results scoped) | Full-text + partial matches across people, projects, tasks, feedback, meetings, ranked |
| GET/POST/DELETE | `/saved-searches` | own | Saved searches |

## Data, backup and recovery (modules 8–9)

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `/export/entities` | M, A | Available sheets and their columns |
| GET | `/export/{entity}?format=xlsx|csv` | M, A | Export one entity, or `all` for a multi-sheet workbook |
| GET | `/import/template/{entity}` | M, A | Blank template with an instructions sheet |
| POST | `/import/parse` | M, A | Server-side parse of an uploaded file (fallback for very large files) |
| POST | `/import/{entity}/preview` | M, A | Auto-map columns, validate, classify rows (create/update/unchanged/duplicate/error) |
| POST | `/import/{entity}/commit` | A | Apply a previewed import (takes a safety backup first) |
| GET/POST | `/backups` | A | List / create manual backup |
| GET | `/backups/{id}/download` | A | Download the zip |
| POST | `/backups/{id}/restore` | A | Restore (takes a pre-restore backup first) |
| POST | `/backups/upload-restore` | A | Restore from an uploaded backup zip |
| GET | `/recycle-bin` | M, A | Soft-deleted records (managers: their scope) |
| POST | `/recycle-bin/{type}/{id}/restore` | M, A | Restore |
| DELETE | `/recycle-bin/{type}/{id}` | A | Purge permanently |
| GET | `/versions/{type}/{id}` | M, A | Version history with snapshots |
| POST | `/versions/{type}/{id}/revert/{version_id}` | M, A | Revert to a version |
| GET | `/audit-log` | A all; M scope; E own | Filter by entity, action, user, text |

## AI assistant

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `/assistant/status` | any | Whether Claude is configured, available reports |
| POST | `/assistant/ask` | any (answers scoped) | `{question, history?}` → markdown answer + sources |
| POST | `/assistant/report` | any (scoped) | `{type: weekly|monthly|development|project_health|workload|performance, person?}` → markdown report + data |

## System

`GET /api/health` returns `{"status": "ok"}` after a database round trip (use for container health checks).
