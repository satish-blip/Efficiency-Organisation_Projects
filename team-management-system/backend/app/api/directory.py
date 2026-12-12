"""Module 1 (Team Directory) and Module 2 (Organisational Hierarchy)."""
from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.common import ensure_employee, get_or_404, names
from app.api.serial import feedback_out, tasks_out
from app.core.deps import Principal, forbid, get_principal, require_admin, require_manager
from app.db import get_db
from app.models import (
    Employee,
    Feedback,
    Project,
    ProjectMember,
    ProjectStatus,
    ReportingLine,
    Task,
    TaskStatus,
    Team,
)
from app.schemas import (
    EmployeeCreate,
    EmployeeOut,
    EmployeeUpdate,
    ManagerChange,
    ReportingLineIn,
    ReportingLineOut,
    TeamIn,
    TeamOut,
)
from app.services import audit
from app.services.analytics import rating_trend, workload
from app.services.hierarchy import build_tree, reporting_chain, would_create_cycle

router = APIRouter(tags=["directory"])


# --------------------------------------------------------------------------- teams
@router.get("/teams", response_model=list[TeamOut])
def list_teams(db: Session = Depends(get_db), _: Principal = Depends(get_principal)):
    counts = dict(db.execute(select(Employee.team_id, func.count()).where(Employee.deleted_at.is_(None))
                             .group_by(Employee.team_id)).all())
    teams = db.scalars(select(Team).where(Team.deleted_at.is_(None)).order_by(Team.name)).all()
    return [TeamOut(id=t.id, name=t.name, description=t.description, parent_team_id=t.parent_team_id,
                    member_count=counts.get(t.id, 0)) for t in teams]


def _unique_team(db: Session, name: str, exclude: int | None = None):
    q = select(Team).where(func.lower(Team.name) == name.lower(), Team.deleted_at.is_(None))
    t = db.scalar(q)
    if t and t.id != exclude:
        raise HTTPException(409, f"A team called '{name}' already exists")


@router.post("/teams", response_model=TeamOut, status_code=201)
def create_team(body: TeamIn, db: Session = Depends(get_db), p: Principal = Depends(require_manager)):
    _unique_team(db, body.name)
    t = Team(**body.model_dump())
    db.add(t)
    audit.record_change(db, p, "create", t)
    db.commit()
    return TeamOut(id=t.id, name=t.name, description=t.description, parent_team_id=t.parent_team_id)


@router.patch("/teams/{team_id}", response_model=TeamOut)
def update_team(team_id: int, body: TeamIn, db: Session = Depends(get_db), p: Principal = Depends(require_manager)):
    t = get_or_404(db, Team, team_id)
    _unique_team(db, body.name, t.id)
    before = audit.snapshot(t)
    if audit.apply_changes(t, body.model_dump()):
        audit.record_change(db, p, "update", t, before)
    db.commit()
    return TeamOut(id=t.id, name=t.name, description=t.description, parent_team_id=t.parent_team_id)


@router.delete("/teams/{team_id}", status_code=204)
def delete_team(team_id: int, db: Session = Depends(get_db), p: Principal = Depends(require_admin)):
    audit.soft_delete(db, p, get_or_404(db, Team, team_id))
    db.commit()


# --------------------------------------------------------------------------- employees
def _employee_out(db: Session, e: Employee, p: Principal, report_counts: dict | None = None,
                  team_names: dict | None = None, mgr_names: dict | None = None) -> EmployeeOut:
    if report_counts is None:
        report_counts = {e.id: db.scalar(select(func.count()).where(Employee.manager_id == e.id,
                                                                     Employee.deleted_at.is_(None)))}
    team_names = team_names if team_names is not None else (
        {e.team_id: db.get(Team, e.team_id).name} if e.team_id and db.get(Team, e.team_id) else {})
    mgr_names = mgr_names if mgr_names is not None else names(db, [e.manager_id])
    return EmployeeOut(
        id=e.id, name=e.name, job_title=e.job_title, manager_id=e.manager_id, manager_name=mgr_names.get(e.manager_id),
        team_id=e.team_id, team_name=team_names.get(e.team_id), skills=e.skills or [],
        responsibilities=e.responsibilities,
        # Private notes are only visible to people who manage this employee.
        notes=e.notes if p.can_manage_employee(e.id) else None,
        direct_report_count=report_counts.get(e.id, 0), version=e.version, updated_at=e.updated_at)


@router.get("/employees", response_model=list[EmployeeOut])
def list_employees(q: str | None = None, team_id: int | None = None, manager_id: int | None = None,
                   skill: str | None = None, in_scope: bool = False,
                   db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    stmt = select(Employee).where(Employee.deleted_at.is_(None))
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(Employee.name.ilike(like), Employee.job_title.ilike(like)))
    if team_id:
        stmt = stmt.where(Employee.team_id == team_id)
    if manager_id:
        stmt = stmt.where(Employee.manager_id == manager_id)
    if skill:
        stmt = stmt.where(func.array_to_string(Employee.skills, ",").ilike(f"%{skill}%"))
    if in_scope and p.scope is not None:
        stmt = stmt.where(Employee.id.in_(p.scope or {-1}))
    emps = db.scalars(stmt.order_by(Employee.name)).all()
    counts = dict(db.execute(select(Employee.manager_id, func.count()).where(Employee.deleted_at.is_(None))
                             .group_by(Employee.manager_id)).all())
    teams = dict(db.execute(select(Team.id, Team.name)).all())
    all_names = dict(db.execute(select(Employee.id, Employee.name)).all())
    return [_employee_out(db, e, p, counts, teams, all_names) for e in emps]


@router.get("/employees/{employee_id}")
def employee_profile(employee_id: int, db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    """Profile answering: who is this person, what do they do, who do they report to, what are they working on."""
    e = get_or_404(db, Employee, employee_id)
    today = date.today()
    can_detail = p.can_see_employee(e.id)
    chain = reporting_chain(db, e.id)
    reports = db.scalars(select(Employee).where(Employee.manager_id == e.id, Employee.deleted_at.is_(None))
                         .order_by(Employee.name)).all()
    matrix_up = db.execute(select(ReportingLine, Employee.name).join(Employee, Employee.id == ReportingLine.manager_id)
                           .where(ReportingLine.employee_id == e.id)).all()
    matrix_down = db.execute(select(ReportingLine, Employee.name).join(Employee, Employee.id == ReportingLine.employee_id)
                             .where(ReportingLine.manager_id == e.id)).all()
    memberships = db.execute(select(ProjectMember, Project).join(Project, Project.id == ProjectMember.project_id)
                             .where(ProjectMember.employee_id == e.id, Project.deleted_at.is_(None))
                             .order_by(Project.start_date.desc().nullslast())).all()
    current, past = [], []
    for m, pr in memberships:
        item = {"project_id": pr.id, "name": pr.name, "client": pr.client, "status": pr.status, "role": m.role,
                "allocation_pct": m.allocation_pct, "start_date": m.start_date or pr.start_date,
                "end_date": m.end_date or pr.end_date}
        ended = pr.status == ProjectStatus.completed or (m.end_date and m.end_date < today)
        (past if ended else current).append(item)
    managed = db.execute(select(Project.id, Project.name, Project.status).where(
        Project.project_manager_id == e.id, Project.deleted_at.is_(None))).all()

    result = {
        "employee": _employee_out(db, e, p),
        "reporting_chain": [{"id": m.id, "name": m.name, "job_title": m.job_title} for m in chain],
        "direct_reports": [{"id": r.id, "name": r.name, "job_title": r.job_title} for r in reports],
        "matrix_managers": [{"id": rl.manager_id, "name": n, "type": rl.relationship_type, "line_id": rl.id}
                            for rl, n in matrix_up],
        "matrix_reports": [{"id": rl.employee_id, "name": n, "type": rl.relationship_type, "line_id": rl.id}
                           for rl, n in matrix_down],
        "current_projects": current, "past_projects": past,
        "managed_projects": [{"id": i, "name": n, "status": s} for i, n, s in managed],
        "can_edit": p.can_manage_employee(e.id) or p.employee_id == e.id,
        "can_view_details": can_detail,
    }
    if can_detail:
        tasks = db.scalars(select(Task).where(Task.assignee_id == e.id, Task.deleted_at.is_(None),
                                              Task.status != TaskStatus.completed)
                           .order_by(Task.due_date.asc().nullslast())).all()
        result["active_tasks"] = tasks_out(db, list(tasks))
        fb = db.scalars(select(Feedback).where(Feedback.employee_id == e.id, Feedback.deleted_at.is_(None))
                        .order_by(Feedback.date.desc())).all()
        result["feedback"] = feedback_out(db, list(fb))
        result["rating_trend"] = rating_trend(db, e.id)
        result["workload"] = (workload(db, {e.id}) or [None])[0]
    return result


def _validate_refs(db: Session, data: dict, employee_id: int | None = None):
    if "manager_id" in data:
        ensure_employee(db, data["manager_id"], "manager")
        if employee_id and would_create_cycle(db, employee_id, data["manager_id"]):
            raise HTTPException(400, "That manager change would create a reporting loop")
    if data.get("team_id"):
        get_or_404(db, Team, data["team_id"])


@router.post("/employees", response_model=EmployeeOut, status_code=201)
def create_employee(body: EmployeeCreate, db: Session = Depends(get_db), p: Principal = Depends(require_manager)):
    data = body.model_dump()
    _validate_refs(db, data)
    if not p.is_admin and not p.can_manage_employee(data.get("manager_id")):
        raise forbid("Managers can only add people inside their own team structure")
    e = Employee(**data)
    db.add(e)
    audit.record_change(db, p, "create", e)
    db.commit()
    return _employee_out(db, e, p)


SELF_EDITABLE = {"skills", "responsibilities"}


@router.patch("/employees/{employee_id}", response_model=EmployeeOut)
def update_employee(employee_id: int, body: EmployeeUpdate, db: Session = Depends(get_db),
                    p: Principal = Depends(get_principal)):
    e = get_or_404(db, Employee, employee_id)
    data = body.model_dump(exclude_unset=True)
    if not p.can_manage_employee(e.id):
        if not (p.employee_id == e.id and set(data) <= SELF_EDITABLE):
            raise forbid()
    if "manager_id" in data and not p.is_admin:
        if e.id == p.employee_id:
            raise forbid("You cannot change your own manager")
        if not p.can_manage_employee(data["manager_id"]):
            raise forbid("New manager must be inside your team structure")
    _validate_refs(db, data, e.id)
    if "skills" in data:
        data["skills"] = EmployeeCreate(name="x", skills=data["skills"] or []).skills
    before = audit.snapshot(e)
    if audit.apply_changes(e, data):
        audit.record_change(db, p, "update", e, before)
    db.commit()
    return _employee_out(db, e, p)


@router.put("/employees/{employee_id}/manager", response_model=EmployeeOut)
def change_manager(employee_id: int, body: ManagerChange, db: Session = Depends(get_db),
                   p: Principal = Depends(require_manager)):
    """Used by drag-and-drop on the org chart."""
    return update_employee(employee_id, EmployeeUpdate(manager_id=body.manager_id), db, p)


@router.delete("/employees/{employee_id}", status_code=204)
def delete_employee(employee_id: int, db: Session = Depends(get_db), p: Principal = Depends(require_manager)):
    e = get_or_404(db, Employee, employee_id)
    if not p.can_manage_employee(e.id) or e.id == p.employee_id:
        raise forbid()
    # Direct reports move up to the departing person's manager so nobody becomes orphaned.
    for r in db.scalars(select(Employee).where(Employee.manager_id == e.id, Employee.deleted_at.is_(None))):
        before = audit.snapshot(r)
        audit.apply_changes(r, {"manager_id": e.manager_id})
        audit.record_change(db, p, "update", r, before, f"Reassigned {r.name} after {e.name} was deleted")
    audit.soft_delete(db, p, e)
    db.commit()


# --------------------------------------------------------------------------- hierarchy
@router.get("/hierarchy/tree")
def hierarchy_tree(team_id: int | None = None, root_id: int | None = None, db: Session = Depends(get_db),
                   _: Principal = Depends(get_principal)):
    emps = list(db.scalars(select(Employee).where(Employee.deleted_at.is_(None))))
    if team_id:
        emps = [e for e in emps if e.team_id == team_id]
    roots = build_tree(emps)
    if root_id:
        def find(nodes):
            for n in nodes:
                if n["id"] == root_id:
                    return n
                if (hit := find(n["children"])) is not None:
                    return hit
            return None
        node = find(roots)
        roots = [node] if node else []
    return roots


@router.get("/hierarchy/graph")
def hierarchy_graph(db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    """Flat nodes + edges (primary and matrix) for the interactive org chart."""
    emps = db.execute(select(Employee.id, Employee.name, Employee.job_title, Employee.manager_id, Employee.team_id,
                             Team.name).outerjoin(Team, Team.id == Employee.team_id)
                      .where(Employee.deleted_at.is_(None))).all()
    ids = {e[0] for e in emps}
    counts = dict(db.execute(select(Employee.manager_id, func.count()).where(Employee.deleted_at.is_(None))
                             .group_by(Employee.manager_id)).all())
    wl = {w["employee_id"]: w for w in workload(db, ids)}
    nodes = [{"id": i, "name": n, "job_title": jt, "manager_id": m if m in ids else None, "team_id": t, "team": tn,
              "direct_reports": counts.get(i, 0), "workload_status": wl.get(i, {}).get("status"),
              "allocation_pct": wl.get(i, {}).get("allocation_pct"), "open_tasks": wl.get(i, {}).get("open_tasks")}
             for i, n, jt, m, t, tn in emps]
    edges = [{"source": n["manager_id"], "target": n["id"], "type": "primary"} for n in nodes if n["manager_id"]]
    edges += [{"source": rl.manager_id, "target": rl.employee_id, "type": rl.relationship_type.value, "id": rl.id}
              for rl in db.scalars(select(ReportingLine)) if rl.manager_id in ids and rl.employee_id in ids]
    return {"nodes": nodes, "edges": edges, "can_edit": p.is_admin or p.is_manager}


@router.get("/reporting-lines", response_model=list[ReportingLineOut])
def list_lines(employee_id: int | None = Query(None), db: Session = Depends(get_db),
               _: Principal = Depends(get_principal)):
    q = select(ReportingLine)
    if employee_id:
        q = q.where(or_(ReportingLine.employee_id == employee_id, ReportingLine.manager_id == employee_id))
    return db.scalars(q).all()


@router.post("/reporting-lines", response_model=ReportingLineOut, status_code=201)
def add_line(body: ReportingLineIn, db: Session = Depends(get_db), p: Principal = Depends(require_manager)):
    ensure_employee(db, body.employee_id)
    ensure_employee(db, body.manager_id, "manager")
    if body.employee_id == body.manager_id:
        raise HTTPException(400, "A person cannot report to themselves")
    if not (p.can_manage_employee(body.employee_id) or p.can_manage_employee(body.manager_id)):
        raise forbid()
    if db.scalar(select(ReportingLine).where(ReportingLine.employee_id == body.employee_id,
                                             ReportingLine.manager_id == body.manager_id,
                                             ReportingLine.relationship_type == body.relationship_type)):
        raise HTTPException(409, "That reporting line already exists")
    rl = ReportingLine(**body.model_dump())
    db.add(rl)
    db.flush()
    audit.log(db, p, "create", "reporting_line", rl.id,
              f"Added {body.relationship_type.value} line {body.employee_id} -> {body.manager_id}")
    db.commit()
    return rl


@router.delete("/reporting-lines/{line_id}", status_code=204)
def delete_line(line_id: int, db: Session = Depends(get_db), p: Principal = Depends(require_manager)):
    rl = get_or_404(db, ReportingLine, line_id)
    if not (p.can_manage_employee(rl.employee_id) or p.can_manage_employee(rl.manager_id)):
        raise forbid()
    audit.log(db, p, "delete", "reporting_line", rl.id, f"Removed line {rl.employee_id} -> {rl.manager_id}",
              {"employee_id": rl.employee_id, "manager_id": rl.manager_id, "type": rl.relationship_type.value})
    db.delete(rl)
    db.commit()
