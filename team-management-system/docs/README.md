# Team Management System: design documentation

| # | Document | Covers |
|---|---|---|
| 1 | [Architecture](01-architecture.md) | System architecture diagram, backend and frontend architecture, folder structure, deployment |
| 2 | [Data model](02-data-model.md) | ER diagram, table definitions, foreign keys, indexes, constraints |
| 3 | [API design](03-api.md) | REST endpoints, conventions, error format, permissions per endpoint |
| 4 | [Security](04-security.md) | Authentication (local + Microsoft Entra ID), RBAC, audit trail, hardening |
| 5 | [Backup & recovery](05-backup-recovery.md) | Automatic backups, retention, restore, soft delete, recycle bin, version history |
| 6 | [Excel import/export](06-excel-import-export.md) | Smart import pipeline, column mapping, validation, templates, export |
| 7 | [AI assistant](07-ai-assistant.md) | Question answering, report generation, Claude integration, offline mode |
| 8 | [UI design](08-ui-design.md) | Design principles, navigation, wireframes and screen designs, keyboard shortcuts |

All diagrams are [Mermaid](https://mermaid.js.org/) and render directly on GitHub.

## Scope reminder

This is a **team operating system**, not an HR system. It deliberately stores only:
Name, Job Title, Manager, Team, and optionally Skills, Areas of Responsibility and Notes.
It never stores Employee IDs, salary, employment type, joining date, address, email, phone,
payroll or any other HR data. Login accounts (`users`) hold a username and are linked to a
directory entry, nothing more.
