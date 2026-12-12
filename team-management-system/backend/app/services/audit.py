"""Audit trail, version history and soft delete helpers shared by every module."""
from __future__ import annotations

import enum
from datetime import UTC, date, datetime
from typing import Any

from sqlalchemy import inspect, select
from sqlalchemy.orm import Session

from app.models import SOFT_DELETE_MODELS, AuditLog, Base, EntityVersion

ENTITY_NAMES = {cls: name for name, cls in SOFT_DELETE_MODELS.items()}
_SKIP = {"created_at", "updated_at", "version"}


def _jsonable(v: Any) -> Any:
    if isinstance(v, enum.Enum):
        return v.value
    if isinstance(v, (datetime, date)):
        return v.isoformat()
    if isinstance(v, (list, tuple)):
        return [_jsonable(x) for x in v]
    return v


def snapshot(obj: Base) -> dict[str, Any]:
    return {c.key: _jsonable(getattr(obj, c.key)) for c in inspect(obj).mapper.column_attrs}


def diff(before: dict[str, Any] | None, after: dict[str, Any]) -> dict[str, Any]:
    if before is None:
        return {k: [None, v] for k, v in after.items() if k not in _SKIP and v not in (None, [], "")}
    return {k: [before.get(k), v] for k, v in after.items() if k not in _SKIP and before.get(k) != v}


def entity_name(obj: Base) -> str:
    return ENTITY_NAMES.get(type(obj), type(obj).__tablename__)


def log(db: Session, principal, action: str, entity_type: str | None = None, entity_id: int | None = None,
        summary: str | None = None, changes: dict | None = None) -> None:
    user = getattr(principal, "user", None)
    db.add(AuditLog(user_id=user.id if user else None, username=user.username if user else "system",
                    action=action, entity_type=entity_type, entity_id=entity_id,
                    summary=(summary or "")[:500] or None, changes=changes,
                    ip_address=getattr(principal, "ip", None)))


def record_change(db: Session, principal, action: str, obj: Base, before: dict | None = None,
                  summary: str | None = None) -> None:
    """Write a version snapshot and an audit-log entry for ``obj`` (call after flush)."""
    db.flush()
    after = snapshot(obj)
    name = entity_name(obj)
    label = getattr(obj, "name", None) or getattr(obj, "title", None) or f"#{obj.id}"
    changes = diff(before, after)
    if action == "update" and not changes:
        return
    if name in SOFT_DELETE_MODELS:
        db.add(EntityVersion(entity_type=name, entity_id=obj.id, version=getattr(obj, "version", 1) or 1,
                             action=action, snapshot=after,
                             changed_by_id=principal.user.id if getattr(principal, "user", None) else None))
    log(db, principal, action, name, obj.id, summary or f"{action.title()} {name} '{label}'", changes)


def apply_changes(obj: Base, data: dict[str, Any]) -> bool:
    changed = False
    for k, v in data.items():
        if getattr(obj, k) != v:
            setattr(obj, k, v)
            changed = True
    if changed and hasattr(obj, "version"):
        obj.version = (obj.version or 1) + 1
    return changed


def soft_delete(db: Session, principal, obj: Base) -> None:
    before = snapshot(obj)
    obj.deleted_at = datetime.now(UTC)
    obj.deleted_by_id = principal.user.id if getattr(principal, "user", None) else None
    obj.version = (obj.version or 1) + 1
    record_change(db, principal, "delete", obj, before)


def restore(db: Session, principal, obj: Base) -> None:
    before = snapshot(obj)
    obj.deleted_at = None
    obj.deleted_by_id = None
    obj.version = (obj.version or 1) + 1
    record_change(db, principal, "restore", obj, before)


def versions(db: Session, entity_type: str, entity_id: int) -> list[EntityVersion]:
    return list(db.scalars(select(EntityVersion).where(EntityVersion.entity_type == entity_type,
                                                       EntityVersion.entity_id == entity_id)
                           .order_by(EntityVersion.id.desc())))
