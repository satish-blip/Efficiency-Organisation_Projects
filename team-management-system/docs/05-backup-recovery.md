# 5. Backup and recovery

Three independent layers protect the data:

| Layer | Protects against | Granularity | Who |
|---|---|---|---|
| Soft delete + Recycle Bin | accidental deletes | one record | managers (scope), admins |
| Version history + revert | accidental or wrong edits | one record, any past version | managers (scope), admins |
| Backups + restore | bad imports, mass mistakes, server loss | whole database | admins |

## 5.1 Soft delete and recycle bin

People, teams, projects, tasks, meetings and feedback have `deleted_at` / `deleted_by_id`. Deleting sets these
columns, writes an audit entry and a version snapshot, and hides the row everywhere. **Recovery → Recycle bin**
lists deleted records; *Restore* clears the flags; *Purge* (admin only) removes the row permanently.
Deleting a person first moves their direct reports to the person's own manager, and that change is versioned too.

## 5.2 Version history

Every write stores a full JSON snapshot in `entity_versions` and a diff in `audit_log`. The UI shows the
timeline for any record with changed fields highlighted; **Revert** applies an old snapshot as a new version
(so the revert itself can be undone).

## 5.3 Backups

```mermaid
flowchart LR
    T["Scheduler 01:00 daily<br/>(advisory lock)"] --> C
    M["Admin: Back up now"] --> C
    I["Before every import commit"] --> C
    R["Before every restore"] --> C
    C["create_backup()"] --> Z["tms-backup-YYYYMMDD-HHMMSS-kind.zip<br/>manifest.json · data.json · workbook.xlsx"]
    Z --> S{"Storage<br/>TMS_BACKUP_STORAGE"}
    S --> L["Local folder"]
    S --> S3["Amazon S3"]
    S --> AZ["Azure Blob"]
    C --> CAT[("backups table:<br/>kind, size, sha256, counts")]
```

**Contents of a backup zip**

* `manifest.json`: format version, timestamp, kind, record counts, SHA-256 of `data.json`.
* `data.json`: every business table (teams, people, reporting lines, projects, members, milestones, deliverables,
  tasks, meetings, attendees, action items, feedback), including soft-deleted rows, so a restore is exact.
  Login accounts, the audit log and version history are deliberately not part of a restore: restoring data never
  locks anyone out or rewrites the history of who changed what.
* `workbook.xlsx`: the same data as a human-readable Excel workbook, one sheet per entity, so a backup is useful
  even without the application.

**Schedule and retention** (configurable):

| Kind | When | Kept |
|---|---|---|
| daily | every day at `TMS_BACKUP_HOUR` | 7 (`TMS_BACKUP_KEEP_DAILY`) |
| weekly | Sundays | 5 |
| monthly | 1st of the month | 12 |
| manual | on demand | until deleted |
| pre-import / pre-restore | automatically | last 10 of each |

The scheduler runs inside the backend; a PostgreSQL advisory lock guarantees that only one process does the
work when several workers or replicas run.

## 5.4 Restore

1. Admin chooses a backup in **Data → Backups** (or uploads a backup zip from another environment).
2. The checksum in the manifest is verified.
3. A **pre-restore** backup of the current state is taken.
4. In one transaction: the business tables are cleared in reverse dependency order and reloaded in dependency
   order (self-references such as `manager_id` are applied in a second pass); ID sequences are reset.
5. The restore is written to the audit log.

If anything fails the transaction rolls back and the database is unchanged.

## 5.5 Disaster recovery

* Point the backup storage at S3 or Azure Blob so copies live off the server.
* For managed PostgreSQL, also keep the provider's point-in-time recovery enabled; application backups add
  record-level readability and portability on top.
* Recovery on a new server: deploy, run migrations, sign in as the bootstrap admin, **Data → Backups → Restore
  from file**. Recovery time is minutes for a team-sized database.
* Test a restore into a staging environment at least quarterly.
