"""Module 3 - Project Management."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.api.common import ensure_employee, get_or_404, names
from app.api.serial import tasks_out
from app.core.deps import Principal, forbid, get_principal, require_manager
from app.db import get_db
from app.models import Deliverable, Milestone, Project, ProjectMember, ProjectStatus, Task
from app.schemas import (
    DeliverableIn,
    DeliverableOut,
    MemberIn,
    MemberOut,
    MilestoneIn,
    MilestoneOut,
    ProjectCreate,
    ProjectDetail,
    ProjectOut,
    ProjectUpdate,
)
from app.services import audit
from app.services.analytics import projects_with_health

router = APIRouter(prefix="/projects", tags=["projects"])


def can_edit_project(p: Principal, pr: Project) -> bool:
    if p.is_admin:
        return True
    if p.is_manager:
        return pr.project_manager_id is None or p.can_manage_employee(pr.project_manager_id)
    return p.employee_id is not None and pr.project_manager_id == p.employee_id


@router.get("", response_model=list[ProjectOut])
def list_projects(q: str | None = None, status: ProjectStatus | None = None, client: str | None = None,
                  employee_id: int | None = None, manager_id: int | None = None, health: str | None = None,
                  db: Session = Depends(get_db), _: Principal = Depends(get_principal)):
    stmt = select(Project).where(Project.deleted_at.is_(None))
    if q:
        stmt = stmt.where(or_(Project.name.ilike(f"%{q}%"), Project.client.ilike(f"%{q}%")))
    if status:
        stmt = stmt.where(Project.status == status)
    if client:
        stmt = stmt.where(Project.client.ilike(client))
    if manager_id:
        stmt = stmt.where(Project.project_manager_id == manager_id)
    if employee_id:
        stmt = stmt.where(Project.id.in_(select(ProjectMember.project_id).where(ProjectMember.employee_id == employee_id)))
    out = projects_with_health(db, list(db.scalars(stmt.order_by(Project.start_date.desc().nullslast(), Project.name))))
    if health:
        out = [o for o in out if o["health"] == health]
    return out


def _detail(db: Session, pr: Project) -> ProjectDetail:
    base = projects_with_health(db, [pr])[0]
    en = names(db, [m.employee_id for m in pr.members])
    return ProjectDetail(
        **base,
        members=[MemberOut(id=m.id, project_id=m.project_id, employee_id=m.employee_id,
                           employee_name=en.get(m.employee_id), role=m.role, allocation_pct=m.allocation_pct,
                           start_date=m.start_date, end_date=m.end_date) for m in pr.members],
        milestones=[MilestoneOut.model_validate(m) for m in pr.milestones],
        deliverables=[DeliverableOut.model_validate(d) for d in pr.deliverables])


@router.get("/{project_id}")
def get_project(project_id: int, db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    pr = get_or_404(db, Project, project_id)
    tasks = list(db.scalars(select(Task).where(Task.project_id == pr.id, Task.deleted_at.is_(None))
                            .order_by(Task.due_date.asc().nullslast())))
    return {"project": _detail(db, pr), "tasks": tasks_out(db, tasks), "can_edit": can_edit_project(p, pr)}


@router.post("", response_model=ProjectDetail, status_code=201)
def create_project(body: ProjectCreate, db: Session = Depends(get_db), p: Principal = Depends(require_manager)):
    ensure_employee(db, body.project_manager_id, "project manager")
    data = body.model_dump(exclude={"members"})
    pr = Project(**data)
    for m in body.members:
        ensure_employee(db, m.employee_id)
        pr.members.append(ProjectMember(**m.model_dump()))
    db.add(pr)
    audit.record_change(db, p, "create", pr)
    db.commit()
    return _detail(db, pr)


@router.patch("/{project_id}", response_model=ProjectDetail)
def update_project(project_id: int, body: ProjectUpdate, db: Session = Depends(get_db),
                   p: Principal = Depends(get_principal)):
    pr = get_or_404(db, Project, project_id)
    if not can_edit_project(p, pr):
        raise forbid()
    data = body.model_dump(exclude_unset=True)
    if "project_manager_id" in data:
        ensure_employee(db, data["project_manager_id"], "project manager")
    sd, ed = data.get("start_date", pr.start_date), data.get("end_date", pr.end_date)
    if sd and ed and ed < sd:
        raise HTTPException(400, "End date must be on or after start date")
    before = audit.snapshot(pr)
    if audit.apply_changes(pr, data):
        audit.record_change(db, p, "update", pr, before)
    db.commit()
    return _detail(db, pr)


@router.delete("/{project_id}", status_code=204)
def delete_project(project_id: int, db: Session = Depends(get_db), p: Principal = Depends(require_manager)):
    pr = get_or_404(db, Project, project_id)
    if not can_edit_project(p, pr):
        raise forbid()
    audit.soft_delete(db, p, pr)
    db.commit()


# --------------------------------------------------------------------------- members / milestones / deliverables
def _editable(db: Session, p: Principal, project_id: int) -> Project:
    pr = get_or_404(db, Project, project_id)
    if not can_edit_project(p, pr):
        raise forbid()
    return pr


def _touch(db: Session, p: Principal, pr: Project, summary: str):
    pr.version += 1
    audit.log(db, p, "update", "project", pr.id, summary)


@router.put("/{project_id}/members", response_model=ProjectDetail)
def set_members(project_id: int, body: list[MemberIn], db: Session = Depends(get_db),
                p: Principal = Depends(get_principal)):
    """Replace the member list (upsert by employee)."""
    pr = _editable(db, p, project_id)
    existing = {m.employee_id: m for m in pr.members}
    wanted = {}
    for m in body:
        ensure_employee(db, m.employee_id)
        wanted[m.employee_id] = m
    for emp_id, m in existing.items():
        if emp_id not in wanted:
            pr.members.remove(m)
    for emp_id, m in wanted.items():
        if emp_id in existing:
            for k, v in m.model_dump().items():
                setattr(existing[emp_id], k, v)
        else:
            pr.members.append(ProjectMember(**m.model_dump()))
    _touch(db, p, pr, f"Updated team members of '{pr.name}' ({len(wanted)} people)")
    db.commit()
    db.refresh(pr)
    return _detail(db, pr)


@router.post("/{project_id}/milestones", response_model=MilestoneOut, status_code=201)
def add_milestone(project_id: int, body: MilestoneIn, db: Session = Depends(get_db),
                  p: Principal = Depends(get_principal)):
    pr = _editable(db, p, project_id)
    m = Milestone(project_id=pr.id, **body.model_dump())
    db.add(m)
    _touch(db, p, pr, f"Added milestone '{m.name}' to '{pr.name}'")
    db.commit()
    return m


@router.patch("/{project_id}/milestones/{milestone_id}", response_model=MilestoneOut)
def update_milestone(project_id: int, milestone_id: int, body: MilestoneIn, db: Session = Depends(get_db),
                     p: Principal = Depends(get_principal)):
    pr = _editable(db, p, project_id)
    m = get_or_404(db, Milestone, milestone_id)
    if m.project_id != pr.id:
        raise HTTPException(404, "Milestone not found")
    for k, v in body.model_dump().items():
        setattr(m, k, v)
    _touch(db, p, pr, f"Updated milestone '{m.name}'")
    db.commit()
    return m


@router.delete("/{project_id}/milestones/{milestone_id}", status_code=204)
def delete_milestone(project_id: int, milestone_id: int, db: Session = Depends(get_db),
                     p: Principal = Depends(get_principal)):
    pr = _editable(db, p, project_id)
    m = get_or_404(db, Milestone, milestone_id)
    if m.project_id != pr.id:
        raise HTTPException(404, "Milestone not found")
    _touch(db, p, pr, f"Removed milestone '{m.name}'")
    db.delete(m)
    db.commit()


@router.post("/{project_id}/deliverables", response_model=DeliverableOut, status_code=201)
def add_deliverable(project_id: int, body: DeliverableIn, db: Session = Depends(get_db),
                    p: Principal = Depends(get_principal)):
    pr = _editable(db, p, project_id)
    ensure_employee(db, body.owner_id, "owner")
    d = Deliverable(project_id=pr.id, **body.model_dump())
    db.add(d)
    _touch(db, p, pr, f"Added deliverable '{d.name}' to '{pr.name}'")
    db.commit()
    return d


@router.patch("/{project_id}/deliverables/{deliverable_id}", response_model=DeliverableOut)
def update_deliverable(project_id: int, deliverable_id: int, body: DeliverableIn, db: Session = Depends(get_db),
                       p: Principal = Depends(get_principal)):
    pr = _editable(db, p, project_id)
    d = get_or_404(db, Deliverable, deliverable_id)
    if d.project_id != pr.id:
        raise HTTPException(404, "Deliverable not found")
    for k, v in body.model_dump().items():
        setattr(d, k, v)
    _touch(db, p, pr, f"Updated deliverable '{d.name}'")
    db.commit()
    return d


@router.delete("/{project_id}/deliverables/{deliverable_id}", status_code=204)
def delete_deliverable(project_id: int, deliverable_id: int, db: Session = Depends(get_db),
                       p: Principal = Depends(get_principal)):
    pr = _editable(db, p, project_id)
    d = get_or_404(db, Deliverable, deliverable_id)
    if d.project_id != pr.id:
        raise HTTPException(404, "Deliverable not found")
    _touch(db, p, pr, f"Removed deliverable '{d.name}'")
    db.delete(d)
    db.commit()
