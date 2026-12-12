# 1. Architecture

## 1.1 System architecture

```mermaid
flowchart LR
    subgraph Browser
        UI["Next.js app<br/>React 19 · Tailwind · React Flow · Recharts · SheetJS"]
    end

    subgraph Web["Frontend server (Next.js, Node 20+)"]
        SSR["App Router pages<br/>(static shell + client data fetching)"]
        RW["/api/* rewrite proxy"]
    end

    subgraph API["Backend (FastAPI, Python 3.12+)"]
        R["Routers<br/>auth · directory · projects · tasks · feedback/meetings<br/>dashboards · search · data · admin · assistant"]
        S["Services<br/>hierarchy · analytics · audit · excel · backup · storage · ai"]
        SCH["APScheduler<br/>daily backup job"]
    end

    DB[("PostgreSQL 16")]
    ST[("Backup storage<br/>local disk · S3 · Azure Blob")]
    ENTRA["Microsoft Entra ID<br/>(OIDC)"]
    CLAUDE["Claude API<br/>(optional)"]

    UI -->|HTTPS, same-origin cookie| SSR
    UI -->|fetch /api/*| RW --> R
    R --> S --> DB
    SCH --> S
    S --> ST
    R -->|auth code + PKCE| ENTRA
    S -->|read-only tool calls| CLAUDE
```

Key decisions:

* **Same origin.** The browser only ever talks to the Next.js server. `/api/*` is rewritten to the FastAPI
  backend, so the session cookie is first-party, `SameSite=Lax`, `HttpOnly`, and no CORS is needed in production.
* **Thin frontend, rich API.** All permission checks, scoping, analytics (workload, project health,
  feedback trends) and report generation live in the backend. The frontend never decides what a user may see.
* **One database.** PostgreSQL holds everything, including the audit log and version history. Full-text search
  uses PostgreSQL `tsvector`, so there is no separate search engine to run.
* **Optional integrations degrade gracefully.** Without Microsoft settings the login page shows only local
  login; without an Anthropic API key the assistant uses its built-in rule engine; without S3/Azure settings
  backups go to local disk.

## 1.2 Backend architecture

```mermaid
flowchart TB
    subgraph routers["app/api (HTTP layer)"]
        auth & users & directory & projects & tasks & feedback & dashboards & search & admin & data & assistant
    end
    subgraph core["app/core"]
        security["security.py<br/>bcrypt, JWT, password policy"]
        deps["deps.py<br/>Principal, get_principal, require_admin/manager"]
    end
    subgraph services["app/services (domain logic)"]
        hierarchy["hierarchy.py<br/>recursive CTEs, cycle checks, tree"]
        analytics["analytics.py<br/>workload, health, trends"]
        audit["audit.py<br/>diff, log, versions, soft delete/restore"]
        excel["excel.py<br/>specs, auto-map, preview, commit, export"]
        backup["backup.py<br/>zip snapshot, restore, retention, schedule"]
        storage["storage.py<br/>Local / S3 / Azure"]
        ai["ai/<br/>tools · reports · assistant"]
    end
    models["app/models.py · SQLAlchemy 2.x"]
    schemas["app/schemas.py · Pydantic v2"]

    routers --> deps --> security
    routers --> schemas
    routers --> services --> models
```

Layering rules:

1. **Routers** validate input (Pydantic), resolve the `Principal`, enforce permissions, call services, and
   serialise output. They never build SQL for cross-cutting concerns.
2. **Services** hold the business rules and are reused across routers, the scheduler and the AI tools.
   For example, `analytics.workload()` feeds the dashboards, the workload API, the Excel export and the assistant.
3. **Every write** goes through `audit.record_change()` (or `soft_delete`/`restore`), which writes an `audit_log`
   row with a field-level diff and an `entity_versions` snapshot. This is what powers version history and revert.
4. **Scope** is computed once per request: `Principal.scope` is `None` (admin: everything), or the set of
   employee ids the user may see (manager: themselves plus their direct, indirect and matrix reports;
   employee: themselves).

## 1.3 Frontend architecture

| Concern | Approach |
|---|---|
| Routing | Next.js App Router, one folder per module under `src/app` |
| Data | `src/lib/api.ts`: a typed `api()` wrapper over `fetch` plus a small `useApi()` hook (loading, error, reload). A 401 redirects to `/login`. |
| Session | `SessionProvider` loads `/api/auth/me` once; `useSession()` exposes the user and role helpers (`isAdmin`, `isManager`). |
| Lookups | `useLookups()` caches employees, teams and projects for pickers; `invalidateLookups()` after writes. |
| UI kit | `src/components/ui.tsx`: Badge, Avatar, Card, Stat, Modal, Tabs, Toast, Progress etc. Plain Tailwind, no component library. |
| Shell | `src/components/shell.tsx`: sidebar, command palette (⌘K), keyboard shortcuts, dark mode, mobile nav. |
| Charts | Recharts with a colour-blind-validated palette (`components/charts.tsx`); status colours always paired with labels. |
| Org chart | React Flow (`@xyflow/react`) with a `d3-hierarchy` tree layout; drag a card onto another to change manager. |
| Excel | SheetJS parses files in the browser; rows are sent as JSON to the preview endpoint, so uploads never hit disk on the server. |

## 1.4 Folder structure

```
team-management-system/
├── README.md                    setup, configuration, operations
├── docker-compose.yml           postgres + backend + frontend
├── .env.example
├── docs/                        this documentation
├── backend/
│   ├── Dockerfile
│   ├── alembic.ini · alembic/   migrations (0001_initial_schema)
│   ├── requirements*.txt · pyproject.toml
│   ├── app/
│   │   ├── main.py              app factory, lifespan (bootstrap admin, scheduler), middleware
│   │   ├── config.py            settings (TMS_* environment variables)
│   │   ├── db.py · models.py · schemas.py
│   │   ├── seed.py              demo data (python -m app.seed)
│   │   ├── core/                security.py, deps.py
│   │   ├── api/                 one router per module
│   │   └── services/            hierarchy, analytics, audit, excel, backup, storage, ai/
│   └── tests/                   pytest against a real PostgreSQL database
└── frontend/
    ├── Dockerfile
    ├── next.config.ts           /api rewrite, security headers, standalone output
    └── src/
        ├── app/                 pages: /, people, org, projects, tasks, feedback, meetings,
        │                        assistant, search, data, recovery, admin, login
        ├── components/          shell, ui kit, charts, forms per module
        └── lib/                 api client, types, formatting
```

## 1.5 Deployment

The reference deployment is `docker compose up` on a single VM (see the project README). For a small team this is
enough: PostgreSQL, one backend container (uvicorn, 2 workers) and one Next.js container. The scheduler uses a
PostgreSQL advisory lock, so running more than one backend replica never produces duplicate backups.

For a cloud deployment, the same images run on Azure Container Apps / App Service or AWS ECS with a managed
PostgreSQL (Azure Database for PostgreSQL, Amazon RDS) and Blob/S3 for backups. Put the frontend behind HTTPS and set
`TMS_COOKIE_SECURE=true`.
