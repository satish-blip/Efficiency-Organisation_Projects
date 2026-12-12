"""Module 9 - Backup & recovery.

A backup is a single ``.zip`` containing:

* ``manifest.json`` - format version, timestamp, record counts, SHA-256 of data.json;
* ``data.json``     - every business table, row by row, including soft-deleted rows (lossless restore);
* ``workbook.xlsx`` - the same data as a human-readable Excel workbook (Excel import/export format).

Automatic backups run daily, plus weekly (Sundays) and monthly (1st of month) copies with separate
retention. Every import and every restore first takes a safety backup.
"""
from __future__ import annotations

import enum
import hashlib
import io
import json
import logging
import zipfile
from datetime import UTC, date, datetime
from typing import Any

from sqlalchemy import Table, delete, insert, select, text, update
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import (
    ActionItem,
    Backup,
    Deliverable,
    Employee,
    Feedback,
    Meeting,
    MeetingAttendee,
    Milestone,
    Project,
    ProjectMember,
    ReportingLine,
    Task,
    Team,
)
from app.services import audit
from app.services.excel import EXPORT_ORDER, build_workbook
from app.services.storage import get_storage

log = logging.getLogger("tms.backup")
FORMAT_VERSION = 1
# Insert order respects foreign keys; restore deletes in reverse.
TABLES: list[Table] = [m.__table__ for m in (Team, Employee, ReportingLine, Project, ProjectMember, Milestone,
                                             Deliverable, Task, Meeting, MeetingAttendee, ActionItem, Feedback)]
SELF_REFS = {"employees": "manager_id", "teams": "parent_team_id"}


def _default(o: Any):
    if isinstance(o, (datetime, date)):
        return o.isoformat()
    if isinstance(o, enum.Enum):
        return o.value
    raise TypeError(type(o))


def dump_data(db: Session) -> dict:
    data = {}
    for t in TABLES:
        data[t.name] = [dict(r._mapping) for r in db.execute(select(t).order_by(*t.primary_key.columns))]
    return data


def create_backup(db: Session, kind: str = "manual", principal=None, note: str | None = None) -> Backup:
    data = dump_data(db)
    data_json = json.dumps(data, default=_default, ensure_ascii=False).encode()
    sha = hashlib.sha256(data_json).hexdigest()
    counts = {k: len(v) for k, v in data.items()}
    now = datetime.now(UTC)
    manifest = {"format_version": FORMAT_VERSION, "app": "team-management-system", "created_at": now.isoformat(),
                "kind": kind, "sha256": sha, "record_counts": counts}
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("manifest.json", json.dumps(manifest, indent=2))
        z.writestr("data.json", data_json)
        z.writestr("workbook.xlsx", build_workbook(db, EXPORT_ORDER, include_deleted=False))
    payload = buf.getvalue()
    storage = get_storage()
    name = f"tms-backup-{now.strftime('%Y%m%d-%H%M%S')}-{kind}.zip"
    storage.save(name, payload)
    b = Backup(kind=kind, filename=name, storage=storage.kind, size_bytes=len(payload), sha256=sha,
               record_counts=counts, created_by_id=getattr(getattr(principal, "user", None), "id", None), note=note)
    db.add(b)
    db.flush()
    audit.log(db, principal, "backup", "backup", b.id, f"{kind.title()} backup {name} ({len(payload)//1024} KB)")
    return b


def read_backup(payload: bytes) -> tuple[dict, dict]:
    with zipfile.ZipFile(io.BytesIO(payload)) as z:
        manifest = json.loads(z.read("manifest.json"))
        raw = z.read("data.json")
    if manifest.get("format_version") != FORMAT_VERSION:
        raise ValueError("Unsupported backup format version")
    if hashlib.sha256(raw).hexdigest() != manifest.get("sha256"):
        raise ValueError("Backup file is corrupted (checksum mismatch)")
    return manifest, json.loads(raw)


def _coerce(table: Table, row: dict) -> dict:
    out = {}
    for col in table.columns:
        if col.name not in row:
            continue
        v = row[col.name]
        if v is not None and isinstance(v, str):
            try:
                py = col.type.python_type
            except NotImplementedError:
                py = None
            if py is datetime:
                v = datetime.fromisoformat(v)
            elif py is date:
                v = date.fromisoformat(v)
        out[col.name] = v
    return out


def restore_data(db: Session, data: dict, principal=None) -> dict:
    """Replace all business data with the backup contents (one transaction)."""
    user_ids = {r[0] for r in db.execute(text("SELECT id FROM users"))}
    for t in reversed(TABLES):
        db.execute(delete(t))
    counts = {}
    for t in TABLES:
        rows = [_coerce(t, r) for r in data.get(t.name, [])]
        self_ref = SELF_REFS.get(t.name)
        deferred = []
        for r in rows:
            if "deleted_by_id" in r and r["deleted_by_id"] not in user_ids:
                r["deleted_by_id"] = None
            if self_ref and r.get(self_ref) is not None:
                deferred.append((r["id"], r[self_ref]))
                r[self_ref] = None
        if rows:
            db.execute(insert(t), rows)
        for rid, ref in deferred:
            db.execute(update(t).where(t.c.id == rid).values({self_ref: ref}))
        counts[t.name] = len(rows)
        if "id" in t.c and t.c.id.autoincrement:
            db.execute(text(f"SELECT setval(pg_get_serial_sequence('{t.name}', 'id'), "
                            f"COALESCE((SELECT MAX(id) FROM {t.name}), 0) + 1, false)"))
    return counts


def restore_backup(db: Session, backup: Backup, principal=None) -> dict:
    payload = get_storage().load(backup.filename)
    manifest, data = read_backup(payload)
    safety = create_backup(db, "pre-restore", principal, note=f"Automatic copy before restoring backup #{backup.id}")
    counts = restore_data(db, data, principal)
    audit.log(db, principal, "restore", "backup", backup.id,
              f"Restored backup {backup.filename} (safety copy {safety.filename})", counts)
    return {"restored_from": backup.filename, "safety_backup": safety.filename, "record_counts": counts}


def apply_retention(db: Session) -> int:
    s = get_settings()
    keep = {"daily": s.backup_keep_daily, "weekly": s.backup_keep_weekly, "monthly": s.backup_keep_monthly,
            "pre-import": 10, "pre-restore": 10}
    storage = get_storage()
    removed = 0
    for kind, n in keep.items():
        old = db.scalars(select(Backup).where(Backup.kind == kind).order_by(Backup.created_at.desc()).offset(n)).all()
        for b in old:
            try:
                storage.delete(b.filename)
            except Exception:  # noqa: BLE001 - file may already be gone
                log.warning("Could not delete backup file %s", b.filename)
            db.delete(b)
            removed += 1
    return removed


def run_scheduled(session_factory) -> None:
    """Entry point for the scheduler: daily copy, plus weekly on Sunday and monthly on the 1st."""
    db: Session = session_factory()
    try:
        # Advisory lock so only one worker process runs the job.
        if not db.scalar(text("SELECT pg_try_advisory_xact_lock(424242)")):
            return
        today = date.today()
        kinds = ["daily"] + (["weekly"] if today.weekday() == 6 else []) + (["monthly"] if today.day == 1 else [])
        for k in kinds:
            already = db.scalar(select(Backup.id).where(Backup.kind == k, Backup.created_at >= datetime.combine(
                today, datetime.min.time(), tzinfo=UTC)))
            if not already:
                create_backup(db, k)
        apply_retention(db)
        db.commit()
    except Exception:  # noqa: BLE001
        log.exception("Scheduled backup failed")
        db.rollback()
    finally:
        db.close()
