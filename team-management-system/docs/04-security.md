# 4. Security architecture

```mermaid
sequenceDiagram
    participant B as Browser
    participant N as Next.js
    participant A as FastAPI
    participant E as Entra ID
    participant D as PostgreSQL

    alt Local login
        B->>N: POST /api/auth/login (username, password)
        N->>A: proxied
        A->>D: user, bcrypt verify, lockout counters
        A-->>B: Set-Cookie tms_session (JWT, HttpOnly, SameSite=Lax, Secure in prod)
    else Microsoft login
        B->>A: GET /api/auth/microsoft/login
        A-->>B: 302 to Entra ID (state, nonce, PKCE challenge); flow data in a signed short-lived cookie
        B->>E: sign in (MFA, conditional access apply here)
        E-->>B: 302 /api/auth/microsoft/callback?code&state
        B->>A: callback
        A->>E: token exchange with code_verifier
        A->>A: verify id_token signature (JWKS), audience, issuer, nonce
        A->>D: find user by oid, else link pre-provisioned username = UPN
        A-->>B: Set-Cookie tms_session, 302 to app
    end
    B->>N: any /api/* request with cookie
    N->>A: proxied
    A->>A: decode JWT → Principal(role, scope)
    A->>D: scoped query
```

## 4.1 Authentication

| Control | Implementation |
|---|---|
| Password storage | bcrypt (per-password salt) |
| Password policy | at least 10 characters with upper case, lower case and a digit |
| Brute force | 5 failed attempts lock the account for 15 minutes (`TMS_LOGIN_MAX_ATTEMPTS`, `TMS_LOGIN_LOCKOUT_MINUTES`); failures are audited with IP |
| Session | HS256 JWT (`sub`, `role`, expiry 12 h) in an `HttpOnly`, `SameSite=Lax` cookie; `Secure` when `TMS_COOKIE_SECURE=true`. Disabled accounts are rejected on every request, not only at login. |
| Secret | `TMS_SECRET_KEY`; the app refuses to start in `production` with the default value |
| Microsoft Entra ID | OIDC authorisation code flow with PKCE, `state` and `nonce`; `id_token` verified against the tenant's JWKS. Users are matched by Entra object id, or linked once to a pre-created account whose username equals their sign-in name. Optional `TMS_MS_AUTO_PROVISION` creates Employee-role accounts on first login. MFA and conditional access are enforced by Entra. |
| Bootstrap | `TMS_BOOTSTRAP_ADMIN_PASSWORD` creates the first admin on first start only |

### Registering the Entra ID app

1. Entra admin centre → App registrations → New registration, single tenant.
2. Redirect URI (Web): `https://<your-host>/api/auth/microsoft/callback`.
3. Certificates & secrets → new client secret.
4. Set `TMS_MS_TENANT_ID`, `TMS_MS_CLIENT_ID`, `TMS_MS_CLIENT_SECRET`, `TMS_MS_REDIRECT_URI`.
5. Pre-create users in **Admin → Users** with username = their Microsoft sign-in (e.g. `jane@contoso.com`) and the right role; or enable auto-provisioning.

## 4.2 Authorisation (RBAC)

Every request resolves a `Principal` with a role and a **scope** (set of employee ids):

| Role | Scope | Can |
|---|---|---|
| **Admin** | everything | Everything, including user accounts, import commit, backups and restore, purge, full audit log |
| **Manager** | self + direct and indirect reports + matrix (dotted-line) reports and their subtrees | Browse the whole directory, org chart and project list; manage people, tasks, feedback and meetings in scope; create projects; manage the projects they lead; export; preview imports; recycle bin, version history and revert within scope |
| **Employee** | self | Browse directory, org chart and projects; see own tasks, feedback received and meetings attended; update progress on own tasks; edit own skills and responsibilities; give peer/project feedback |

Rules worth calling out:

* Feedback about a person is visible to them, to their managers in scope and to admins; managers' private
  feedback types (manager, development, coaching) can only be recorded by someone who manages the person.
* Nobody can change their own manager; non-admin managers can only move people within their own structure.
* The AI assistant's tools run with the caller's `Principal`, so it can never reveal data the user cannot see.
* Checks live in the API layer; the UI hides controls the user cannot use but is never the enforcement point.

## 4.3 Audit trail

Every create, update, delete, restore, revert, purge, import, export, backup, restore, login, failed login,
password change, assistant question and report is written to `audit_log` with user, timestamp, IP, entity and a
field-level diff. The audit log has no update or delete endpoint. Admins see everything in **Recovery → Audit log**;
managers see entries for records in scope.

## 4.4 Data minimisation

By design the schema has **no** fields for HR data (no employee number, salary, contract type, start date,
address, personal email or phone, payroll). Import ignores unknown columns, so an HR spreadsheet dropped into
the importer does not leak those fields into the system.

## 4.5 Hardening checklist

| Area | Default / action |
|---|---|
| Transport | Terminate TLS at a reverse proxy or the platform load balancer; set `TMS_COOKIE_SECURE=true` |
| Headers | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Cache-Control: no-store` on API responses, `Permissions-Policy` on the frontend |
| CSRF | `SameSite=Lax` cookie + JSON-only write endpoints (no form posts accepted) |
| XSS | React escaping; markdown rendered without raw HTML |
| Spreadsheet injection | Exported cells beginning with `= + - @` are prefixed with `'` |
| SQL injection | SQLAlchemy parameterised queries only |
| Uploads | Parsed in memory, size-limited, never executed or stored (except backup zips, which are checksum-verified) |
| Secrets | Environment variables only; `.env` is git-ignored |
| Database | Dedicated DB user; enable encryption at rest on managed PostgreSQL |
| Backups | Stored outside the DB; use private S3/Blob containers with encryption |
| API docs | `/api/docs` can be blocked at the proxy in production if preferred |
