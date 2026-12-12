"""Reporting-hierarchy queries (recursive CTEs over employees.manager_id)."""
from __future__ import annotations

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.models import Employee, ReportingLine

_SUBTREE_SQL = text(
    """
    WITH RECURSIVE sub(id, depth) AS (
        SELECT id, 0 FROM employees WHERE id = :root AND deleted_at IS NULL
        UNION ALL
        SELECT e.id, sub.depth + 1 FROM employees e JOIN sub ON e.manager_id = sub.id
        WHERE e.deleted_at IS NULL AND sub.depth < 64
    )
    SELECT id FROM sub
    """
)

_CHAIN_SQL = text(
    """
    WITH RECURSIVE chain(id, manager_id, depth) AS (
        SELECT id, manager_id, 0 FROM employees WHERE id = :emp
        UNION ALL
        SELECT e.id, e.manager_id, chain.depth + 1 FROM employees e JOIN chain ON e.id = chain.manager_id
        WHERE chain.depth < 64
    )
    SELECT id FROM chain WHERE depth > 0 ORDER BY depth
    """
)


def subtree_ids(db: Session, root_id: int, include_root: bool = True) -> set[int]:
    ids = {r[0] for r in db.execute(_SUBTREE_SQL, {"root": root_id})}
    if not include_root:
        ids.discard(root_id)
    return ids


def management_scope(db: Session, manager_employee_id: int) -> set[int]:
    """Everyone a manager can see: self, direct + indirect reports, and matrix (dotted-line) reports
    together with *their* reports."""
    scope = subtree_ids(db, manager_employee_id)
    dotted = db.scalars(select(ReportingLine.employee_id).where(ReportingLine.manager_id.in_(scope))).all()
    for emp_id in dotted:
        if emp_id not in scope:
            scope |= subtree_ids(db, emp_id)
    return scope


def reporting_chain(db: Session, employee_id: int) -> list[Employee]:
    ids = [r[0] for r in db.execute(_CHAIN_SQL, {"emp": employee_id})]
    if not ids:
        return []
    by_id = {e.id: e for e in db.scalars(select(Employee).where(Employee.id.in_(ids)))}
    return [by_id[i] for i in ids if i in by_id]


def would_create_cycle(db: Session, employee_id: int, new_manager_id: int | None) -> bool:
    if new_manager_id is None:
        return False
    if new_manager_id == employee_id:
        return True
    return new_manager_id in subtree_ids(db, employee_id)


def build_tree(employees: list[Employee]) -> list[dict]:
    """Nest a flat employee list into a forest (roots = no manager or manager outside the list)."""
    ids = {e.id for e in employees}
    nodes = {e.id: {"id": e.id, "name": e.name, "job_title": e.job_title, "team_id": e.team_id,
                    "manager_id": e.manager_id, "children": []} for e in employees}
    roots = []
    for e in sorted(employees, key=lambda x: x.name.lower()):
        node = nodes[e.id]
        if e.manager_id in ids:
            nodes[e.manager_id]["children"].append(node)
        else:
            roots.append(node)
    return roots
