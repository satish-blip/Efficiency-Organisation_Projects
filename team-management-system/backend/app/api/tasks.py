"""Module 4 - Work Management."""
from __future__ import annotations

from datetime import UTC, date, datetime, timedelta

from fastapi import APIRouter, Depends, Query
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.api.common import ensure_employee, ensure_project, get_or_404
from app.api.serial import tasks_out
from app.core.deps import Principal, forbid, get_principal
from app.db import get_db
from app.models import Project, ProjectMember, Task, TaskStatus
from app.schemas import TaskCreate, TaskOut, TaskUpdate
from app.services import audit

router = APIRouter(prefix="/tasks", tags=["tasks"])
EMPLOYEE_EDITABLE = {"status", "progress", "description"}


def visible_tasks_filter(p: Principal):
    if p.scope is None:
        return None
    conds = [Task.assignee_id.in_(p.scope or {-1})]
    if p.employee_id:
        conds.append(Task.project_id.in_(select(ProjectMember.project_id).where(ProjectMember.employee_id == p.employee_id)))
        conds.append(Task.project_id.in_(select(Project.id).where(Project.project_manager_id == p.employee_id)))
    return or_(*conds)


def can_edit_task(p: Principal, t: Task, db: Session) -> bool:
    if p.is_admin or p.can_manage_employee(t.assignee_id):
        return True
    if p.employee_id and t.project_id:
        pr = db.get(Project, t.project_id)
        if pr and pr.project_manager_id == p.employee_id:
            return True
    return False


@router.get("", response_model=list[TaskOut])
def list_tasks(view: str = "all", assignee_id: int | None = None, project_id: int | None = None,
               status: TaskStatus | None = None, include_completed: bool = True, overdue: bool = False,
               due_within_days: int | None = None, q: str | None = None,
               db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    """view: all | mine | team (everyone in my scope)."""
    stmt = select(Task).where(Task.deleted_at.is_(None))
    if (f := visible_tasks_filter(p)) is not None:
        stmt = stmt.where(f)
    if view == "mine":
        stmt = stmt.where(Task.assignee_id == (p.employee_id or -1))
    elif view == "team" and p.scope is not None:
        stmt = stmt.where(Task.assignee_id.in_(p.scope or {-1}))
    if assignee_id:
        stmt = stmt.where(Task.assignee_id == assignee_id)
    if project_id:
        stmt = stmt.where(Task.project_id == project_id)
    if status:
        stmt = stmt.where(Task.status == status)
    if not include_completed or overdue or due_within_days is not None:
        stmt = stmt.where(Task.status != TaskStatus.completed)
    today = date.today()
    if overdue:
        stmt = stmt.where(Task.due_date < today)
    if due_within_days is not None:
        stmt = stmt.where(Task.due_date >= today, Task.due_date <= today + timedelta(days=due_within_days))
    if q:
        stmt = stmt.where(or_(Task.name.ilike(f"%{q}%"), Task.description.ilike(f"%{q}%")))
    return tasks_out(db, list(db.scalars(stmt.order_by(Task.due_date.asc().nullslast(), Task.id))))


@router.get("/{task_id}", response_model=TaskOut)
def get_task(task_id: int, db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    t = get_or_404(db, Task, task_id)
    f = visible_tasks_filter(p)
    if f is not None and not db.scalar(select(Task.id).where(Task.id == t.id, f)):
        raise forbid()
    return tasks_out(db, [t])[0]


def _normalise(data: dict, t: Task | None = None) -> dict:
    status = data.get("status", t.status if t else TaskStatus.not_started)
    if status == TaskStatus.completed:
        data["progress"] = 100
        if not t or t.status != TaskStatus.completed:
            data["completed_at"] = datetime.now(UTC)
    elif t and t.status == TaskStatus.completed and "status" in data:
        data["completed_at"] = None
        if data.get("progress", t.progress) == 100:
            data["progress"] = 90
    elif data.get("progress") == 100 and "status" not in data:
        data["status"] = TaskStatus.completed
        data["completed_at"] = datetime.now(UTC)
    elif data.get("progress", 0) > 0 and status == TaskStatus.not_started:
        data["status"] = TaskStatus.in_progress
    return data


@router.post("", response_model=TaskOut, status_code=201)
def create_task(body: TaskCreate, db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    ensure_employee(db, body.assignee_id, "assignee")
    ensure_project(db, body.project_id)
    if not p.is_admin:
        allowed = p.can_manage_employee(body.assignee_id) or (body.assignee_id == p.employee_id and p.employee_id)
        if not allowed and body.project_id:
            pr = db.get(Project, body.project_id)
            allowed = pr is not None and pr.project_manager_id == p.employee_id
        if not allowed:
            raise forbid("You can only create tasks for yourself or people you manage")
    t = Task(**_normalise(body.model_dump()))
    db.add(t)
    audit.record_change(db, p, "create", t)
    db.commit()
    return tasks_out(db, [t])[0]


@router.patch("/{task_id}", response_model=TaskOut)
def update_task(task_id: int, body: TaskUpdate, db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    t = get_or_404(db, Task, task_id)
    data = body.model_dump(exclude_unset=True)
    if not can_edit_task(p, t, db):
        if not (p.employee_id and t.assignee_id == p.employee_id and set(data) <= EMPLOYEE_EDITABLE):
            raise forbid()
    if "assignee_id" in data:
        ensure_employee(db, data["assignee_id"], "assignee")
        if not p.is_admin and data["assignee_id"] != t.assignee_id and not (
                p.can_manage_employee(data["assignee_id"]) or data["assignee_id"] == p.employee_id):
            raise forbid("You can only assign tasks to people you manage")
    if "project_id" in data:
        ensure_project(db, data["project_id"])
    before = audit.snapshot(t)
    if audit.apply_changes(t, _normalise(data, t)):
        audit.record_change(db, p, "update", t, before)
    db.commit()
    return tasks_out(db, [t])[0]


@router.delete("/{task_id}", status_code=204)
def delete_task(task_id: int, db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    t = get_or_404(db, Task, task_id)
    if not can_edit_task(p, t, db):
        raise forbid()
    audit.soft_delete(db, p, t)
    db.commit()


@router.post("/bulk-status", response_model=list[TaskOut])
def bulk_status(ids: list[int], status: TaskStatus = Query(...), db: Session = Depends(get_db),
                p: Principal = Depends(get_principal)):
    out = []
    for tid in ids:
        out.append(update_task(tid, TaskUpdate(status=status), db, p))
    return out

