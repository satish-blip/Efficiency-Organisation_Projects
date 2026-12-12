# 2. Data model

PostgreSQL 16, managed with SQLAlchemy 2.x models (`backend/app/models.py`) and Alembic migrations
(`backend/alembic/versions`). Enumerations are stored as `VARCHAR` with `CHECK` constraints rather than native
PostgreSQL enums, so adding a value is a one-line migration.

## 2.1 ER diagram

```mermaid
erDiagram
    TEAMS ||--o{ TEAMS : "parent team"
    TEAMS ||--o{ EMPLOYEES : "has members"
    EMPLOYEES ||--o{ EMPLOYEES : "manages (primary line)"
    EMPLOYEES ||--o{ REPORTING_LINES : "is employee in"
    EMPLOYEES ||--o{ REPORTING_LINES : "is matrix manager in"

    EMPLOYEES ||--o{ PROJECTS : "is project manager of"
    PROJECTS ||--o{ PROJECT_MEMBERS : "staffed by"
    EMPLOYEES ||--o{ PROJECT_MEMBERS : "allocated to"
    PROJECTS ||--o{ MILESTONES : has
    PROJECTS ||--o{ DELIVERABLES : has
    MILESTONES |o--o{ DELIVERABLES : groups
    EMPLOYEES |o--o{ DELIVERABLES : owns

    EMPLOYEES |o--o{ TASKS : "assigned"
    PROJECTS |o--o{ TASKS : contains

    MEETINGS ||--o{ MEETING_ATTENDEES : has
    EMPLOYEES ||--o{ MEETING_ATTENDEES : attends
    MEETINGS ||--o{ ACTION_ITEMS : produces
    EMPLOYEES |o--o{ ACTION_ITEMS : owns
    PROJECTS |o--o{ MEETINGS : "discussed in"

    EMPLOYEES ||--o{ FEEDBACK : receives
    EMPLOYEES |o--o{ FEEDBACK : gives
    PROJECTS |o--o{ FEEDBACK : "context"
    MEETINGS |o--o{ FEEDBACK : "recorded in"

    EMPLOYEES |o--o| USERS : "login for"
    USERS ||--o{ AUDIT_LOG : performs
    USERS |o--o{ ENTITY_VERSIONS : "changed by"
    USERS ||--o{ SAVED_SEARCHES : owns
    USERS |o--o{ BACKUPS : "created by"

    EMPLOYEES {
        int id PK
        varchar name
        varchar job_title
        int manager_id FK
        int team_id FK
        varchar_array skills
        text responsibilities
        text notes
    }
    REPORTING_LINES {
        int id PK
        int employee_id FK
        int manager_id FK
        varchar relationship_type "dotted|functional|project"
    }
    PROJECTS {
        int id PK
        varchar name
        varchar client
        date start_date
        date end_date
        varchar status
        varchar priority
        int project_manager_id FK
    }
    PROJECT_MEMBERS {
        int project_id FK
        int employee_id FK
        varchar role
        smallint allocation_pct "0-100"
    }
    TASKS {
        int id PK
        varchar name
        int assignee_id FK
        int project_id FK
        varchar priority
        date due_date
        smallint progress "0-100"
        varchar status
    }
    FEEDBACK {
        int id PK
        date date
        int employee_id FK
        int reviewer_id FK
        varchar feedback_type
        smallint rating "1-5"
        varchar follow_up_status
    }
    MEETINGS {
        int id PK
        date date
        varchar meeting_type
        varchar title
        text notes
        text decisions
    }
    USERS {
        int id PK
        varchar username UK
        varchar role "admin|manager|employee"
        int employee_id FK
        varchar microsoft_oid UK
    }
```

## 2.2 Common columns

| Mixin | Columns | Applies to |
|---|---|---|
| `Timestamped` | `created_at`, `updated_at` (timestamptz), `version` (int, incremented on each update) | all business tables and `users` |
| `SoftDelete` | `deleted_at` (timestamptz, indexed), `deleted_by_id` → `users.id` | teams, employees, projects, tasks, meetings, feedback |

Soft-deleted rows are excluded from every query by default and appear in the Recycle Bin until restored or purged.

## 2.3 Tables

### Directory

| Table | Column | Type | Notes |
|---|---|---|---|
| **teams** | id | serial PK | |
| | name | varchar(120) | unique (case-insensitive) among non-deleted teams |
| | description | text | |
| | parent_team_id | FK teams, SET NULL | optional team hierarchy |
| **employees** | id | serial PK | internal surrogate key only, not an HR "Employee ID" |
| | name | varchar(160) | required |
| | job_title | varchar(160) | |
| | manager_id | FK employees, SET NULL | primary reporting line; `CHECK manager_id <> id`; cycles rejected in the API |
| | team_id | FK teams, SET NULL | |
| | skills | varchar(80)[] | |
| | responsibilities | text | "Areas of responsibility" |
| | notes | text | |
| **reporting_lines** | employee_id, manager_id | FK employees, CASCADE | matrix / dotted-line relationships; unique per (employee, manager, type); not self |
| | relationship_type | `dotted` \| `functional` \| `project` | |
| | note | varchar(255) | |

### Projects

| Table | Key columns | Notes |
|---|---|---|
| **projects** | name, client, description, start_date, end_date, status (`not_started`, `in_progress`, `on_hold`, `completed`), priority (`low`…`critical`), project_manager_id → employees | `CHECK end_date >= start_date` |
| **project_members** | project_id, employee_id, role, allocation_pct, start_date, end_date | unique (project, employee); `CHECK allocation_pct BETWEEN 0 AND 100` |
| **milestones** | project_id, name, due_date, status (`pending`, `done`, `missed`) | |
| **deliverables** | project_id, milestone_id, owner_id, name, due_date, done | |

### Work, feedback and meetings

| Table | Key columns | Notes |
|---|---|---|
| **tasks** | name, description, assignee_id, project_id, priority, due_date, progress, status (`not_started`, `in_progress`, `blocked`, `waiting`, `completed`), completed_at | `CHECK progress BETWEEN 0 AND 100`; `completed` forces progress 100 |
| **feedback** | date, employee_id, reviewer_id, feedback_type (`manager`, `project`, `peer`, `development`, `coaching`), comments, rating, follow_up_actions, follow_up_status (`none`, `open`, `in_progress`, `done`), project_id, meeting_id | `CHECK rating BETWEEN 1 AND 5` |
| **meetings** | date, meeting_type (`one_on_one`, `project_review`, `team_meeting`, `coaching`), title, notes, decisions, project_id | |
| **meeting_attendees** | (meeting_id, employee_id) PK | |
| **action_items** | meeting_id, description, owner_id, due_date, done | |

### System

| Table | Purpose |
|---|---|
| **users** | Login accounts: username (unique), display_name, password_hash (bcrypt, null for Microsoft-only users), role, employee_id (unique link to the directory), microsoft_oid (unique), is_active, failed_logins, locked_until, last_login_at |
| **audit_log** | Append-only trail: at, user_id, username, action (`create`, `update`, `delete`, `restore`, `revert`, `purge`, `login`, `login_failed`, `import`, `backup`, `restore_backup` …), entity_type, entity_id, summary, changes (JSONB diff `{field: [old, new]}`), ip_address |
| **entity_versions** | Full JSONB snapshot of a record after every change, keyed by (entity_type, entity_id, version) |
| **saved_searches** | Per-user saved queries and filters |
| **backups** | Catalogue of backup files: kind, filename, storage, size, sha256, record_counts, created_by |

## 2.4 Foreign key behaviour

* Deleting (purging) an **employee** sets `manager_id`, `assignee_id`, `reviewer_id`, `owner_id` and
  `project_manager_id` references to NULL, and cascades to their project memberships, matrix lines and meeting
  attendance. In normal use employees are soft-deleted, and the API first reassigns their direct reports to
  their own manager so nobody becomes orphaned.
* Deleting a **project** cascades to members, milestones and deliverables; tasks, meetings and feedback keep
  their history with `project_id` set to NULL.
* `employees.deleted_by_id → users.id` and `users.employee_id → employees.id` form a cycle; the former is
  created with `use_alter` so migrations and restores can order the tables.

## 2.5 Indexes

| Index | Purpose |
|---|---|
| `ix_employees_manager_id`, `ix_employees_team_id` | hierarchy walks (recursive CTE) and team filters |
| `ix_employees_name_lower`, `ix_projects_name_lower` | case-insensitive name lookups used by import matching |
| `ix_tasks_assignee_status`, `ix_tasks_project_status` | My Tasks / Team Tasks / project task lists |
| `ix_tasks_open_due` (partial: not completed, not deleted) | overdue and due-this-week dashboards |
| `ix_feedback_employee_date` | feedback timeline and rating trends |
| `ix_audit_entity`, `ix_audit_log_at` | audit browsing and per-record history |
| `ix_versions_entity` | version history |
| `*_deleted_at` | recycle bin and "alive" filters |
| GIN `to_tsvector(...)` on employees, projects, tasks, meetings, feedback | full-text search |

Note: the search endpoint currently builds its `tsvector` expression per entity at query time and combines it with
`ILIKE` matches for partial words. For a team of tens to low hundreds of people this is fast; if data grows into
the hundreds of thousands of rows, align the query expressions exactly with the GIN index expressions (or add
generated `tsvector` columns) so PostgreSQL can use the indexes.

## 2.6 Hierarchy queries

Subtrees and reporting chains use recursive CTEs (`services/hierarchy.py`), for example:

```sql
WITH RECURSIVE sub(id) AS (
    SELECT id FROM employees WHERE id = :root AND deleted_at IS NULL
  UNION
    SELECT e.id FROM employees e JOIN sub ON e.manager_id = sub.id WHERE e.deleted_at IS NULL
)
SELECT id FROM sub;
```

`would_create_cycle(employee, new_manager)` walks up from the proposed manager; a change that would make someone
their own indirect manager is rejected with HTTP 400 ("would create a reporting loop").
