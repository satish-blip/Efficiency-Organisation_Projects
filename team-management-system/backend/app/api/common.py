from typing import TypeVar

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Base, Employee, Project

M = TypeVar("M", bound=Base)


def get_or_404(db: Session, model: type[M], obj_id: int, include_deleted: bool = False) -> M:
    obj = db.get(model, obj_id)
    if obj is None or (not include_deleted and getattr(obj, "deleted_at", None) is not None):
        raise HTTPException(404, f"{model.__name__} not found")
    return obj


def ensure_employee(db: Session, employee_id: int | None, field: str = "employee") -> None:
    if employee_id is not None:
        e = db.get(Employee, employee_id)
        if not e or e.deleted_at:
            raise HTTPException(400, f"Unknown {field} (id {employee_id})")


def ensure_project(db: Session, project_id: int | None) -> None:
    if project_id is not None:
        pr = db.get(Project, project_id)
        if not pr or pr.deleted_at:
            raise HTTPException(400, f"Unknown project (id {project_id})")


def names(db: Session, ids) -> dict[int, str]:
    ids = {i for i in ids if i}
    if not ids:
        return {}
    return dict(db.execute(select(Employee.id, Employee.name).where(Employee.id.in_(ids))).all())
