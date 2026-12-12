"""Module 9 (part) - Recycle bin, restore, version history and audit log."""
from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.api.common import get_or_404
from app.core.deps import Principal, forbid, get_principal, require_admin, require_manager
from app.db import get_db
from app.models import SOFT_DELETE_MODELS, AuditLog, Employee, Project, Task, User
from app.services import audit

router = APIRouter(tags=["recovery"])

# Columns that may be restored from a version snapshot (ids / bookkeeping columns are excluded).
_NOT_REVERTIBLE = {"id", "created_at", "updated_at", "version", "deleted_at", "deleted_by_id"}


def _model(entity_type: str):
    m = SOFT_DELETE_MODELS.get(entity_type)
    if not m:
        raise HTTPException(404, f"Unknown entity type '{entity_type}'")
    return m


def _can_recover(p: Principal, obj, db: Session) -> bool:
    if p.is_admin:
        return True
    if not p.is_manager:
        return False
    if isinstance(obj, Employee):
        return p.can_manage_employee(obj.manager_id) or p.can_manage_employee(obj.id)
    if isinstance(obj, Task):
        return p.can_manage_employee(obj.assignee_id)
    if isinstance(obj, Project):
        return obj.project_manager_id is None or p.can_manage_employee(obj.project_manager_id)
    emp = getattr(obj, "employee_id", None)
    return emp is not None and p.can_manage_employee(emp)


def _label(obj) -> str:
    return getattr(obj, "name", None) or getattr(obj, "title", None) or (
        (getattr(obj, "comments", "") or "")[:80]) or f"#{obj.id}"


@router.get("/recycle-bin")
def recycle_bin(entity_type: str | None = None, db: Session = Depends(get_db), p: Principal = Depends(require_manager)):
    items = []
    for name, model in SOFT_DELETE_MODELS.items():
        if entity_type and name != entity_type:
            continue
        for obj in db.scalars(select(model).where(model.deleted_at.is_not(None)).order_by(model.deleted_at.desc())):
            if _can_recover(p, obj, db):
                items.append({"entity_type": name, "id": obj.id, "label": _label(obj), "deleted_at": obj.deleted_at,
                              "deleted_by_id": obj.deleted_by_id})
    users = dict(db.execute(select(User.id, User.username)).all())
    for i in items:
        i["deleted_by"] = users.get(i.pop("deleted_by_id"))
    items.sort(key=lambda i: i["deleted_at"], reverse=True)
    return items


@router.post("/recycle-bin/{entity_type}/{entity_id}/restore")
def restore_item(entity_type: str, entity_id: int, db: Session = Depends(get_db), p: Principal = Depends(require_manager)):
    obj = get_or_404(db, _model(entity_type), entity_id, include_deleted=True)
    if obj.deleted_at is None:
        raise HTTPException(400, "This item is not deleted")
    if not _can_recover(p, obj, db):
        raise forbid()
    if isinstance(obj, Employee) and obj.manager_id:
        mgr = db.get(Employee, obj.manager_id)
        if mgr is None or mgr.deleted_at is not None:
            obj.manager_id = None  # previous manager is gone; restore at top level
    audit.restore(db, p, obj)
    db.commit()
    return {"ok": True, "entity_type": entity_type, "id": entity_id}


@router.delete("/recycle-bin/{entity_type}/{entity_id}", status_code=204)
def purge_item(entity_type: str, entity_id: int, db: Session = Depends(get_db), p: Principal = Depends(require_admin)):
    """Permanently delete an item that is already in the recycle bin (admin only)."""
    obj = get_or_404(db, _model(entity_type), entity_id, include_deleted=True)
    if obj.deleted_at is None:
        raise HTTPException(400, "Move the item to the recycle bin first")
    audit.log(db, p, "purge", entity_type, entity_id, f"Permanently deleted {entity_type} '{_label(obj)}'",
              audit.snapshot(obj))
    db.delete(obj)
    db.commit()


@router.get("/versions/{entity_type}/{entity_id}")
def version_history(entity_type: str, entity_id: int, db: Session = Depends(get_db),
                    p: Principal = Depends(require_manager)):
    obj = get_or_404(db, _model(entity_type), entity_id, include_deleted=True)
    if not _can_recover(p, obj, db):
        raise forbid()
    users = dict(db.execute(select(User.id, User.username)).all())
    return [{"id": v.id, "version": v.version, "action": v.action, "changed_at": v.changed_at,
             "changed_by": users.get(v.changed_by_id), "snapshot": v.snapshot}
            for v in audit.versions(db, entity_type, entity_id)]


@router.post("/versions/{entity_type}/{entity_id}/revert/{version_id}")
def revert(entity_type: str, entity_id: int, version_id: int, db: Session = Depends(get_db),
           p: Principal = Depends(require_manager)):
    model = _model(entity_type)
    obj = get_or_404(db, model, entity_id)
    if not _can_recover(p, obj, db):
        raise forbid()
    v = next((v for v in audit.versions(db, entity_type, entity_id) if v.id == version_id), None)
    if not v:
        raise HTTPException(404, "Version not found")
    cols = {c.key: c for c in model.__table__.columns}
    data = {}
    for k, val in v.snapshot.items():
        if k in _NOT_REVERTIBLE or k not in cols:
            continue
        enum_cls = getattr(cols[k].type, "enum_class", None)
        if enum_cls is not None and val is not None:
            data[k] = enum_cls(val)
            continue
        try:
            py = cols[k].type.python_type
        except NotImplementedError:
            py = None
        if val is not None and py is not None and py.__name__ == "date" and isinstance(val, str):
            val = datetime.fromisoformat(val).date()
        elif val is not None and py is not None and py.__name__ == "datetime" and isinstance(val, str):
            val = datetime.fromisoformat(val)
        data[k] = val
    for fk in ("manager_id", "assignee_id", "project_manager_id", "reviewer_id"):
        if data.get(fk) and not db.get(Employee, data[fk]):
            data[fk] = None
    before = audit.snapshot(obj)
    audit.apply_changes(obj, data)
    audit.record_change(db, p, "revert", obj, before, f"Reverted {entity_type} '{_label(obj)}' to version {v.version}")
    db.commit()
    return {"ok": True, "version": obj.version}


@router.get("/audit-log")
def audit_log(entity_type: str | None = None, entity_id: int | None = None, action: str | None = None,
              user: str | None = None, q: str | None = None, limit: int = 100, offset: int = 0,
              db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    """Admins see everything; managers see changes to records inside their scope; employees see their own record."""
    stmt = select(AuditLog)
    if entity_type:
        stmt = stmt.where(AuditLog.entity_type == entity_type)
    if entity_id:
        stmt = stmt.where(AuditLog.entity_id == entity_id)
    if action:
        stmt = stmt.where(AuditLog.action == action)
    if user:
        stmt = stmt.where(AuditLog.username.ilike(f"%{user}%"))
    if q:
        stmt = stmt.where(AuditLog.summary.ilike(f"%{q}%"))
    if not p.is_admin:
        stmt = stmt.where(or_(AuditLog.user_id == p.user.id,
                              (AuditLog.entity_type == "employee") & AuditLog.entity_id.in_(p.scope or {-1})))
    rows = db.scalars(stmt.order_by(AuditLog.id.desc()).limit(min(limit, 500)).offset(offset)).all()
    return [{"id": r.id, "at": r.at, "username": r.username, "action": r.action, "entity_type": r.entity_type,
             "entity_id": r.entity_id, "summary": r.summary, "changes": r.changes, "ip_address": r.ip_address}
            for r in rows]

