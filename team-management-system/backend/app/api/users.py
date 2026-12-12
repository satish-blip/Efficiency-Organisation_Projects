from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.common import get_or_404
from app.core.deps import Principal, require_admin
from app.core.security import hash_password, validate_password_strength
from app.db import get_db
from app.models import Employee, Role, User
from app.schemas import UserCreate, UserOut, UserUpdate
from app.services import audit

router = APIRouter(prefix="/users", tags=["users"])


@router.get("", response_model=list[UserOut])
def list_users(db: Session = Depends(get_db), _: Principal = Depends(require_admin)):
    return db.scalars(select(User).order_by(User.username)).all()


def _check_employee(db: Session, employee_id: int | None, user_id: int | None = None):
    if employee_id is None:
        return
    if not db.get(Employee, employee_id):
        raise HTTPException(400, "Employee not found")
    other = db.scalar(select(User).where(User.employee_id == employee_id))
    if other and other.id != user_id:
        raise HTTPException(409, f"Employee is already linked to user '{other.username}'")


@router.post("", response_model=UserOut, status_code=201)
def create_user(body: UserCreate, db: Session = Depends(get_db), p: Principal = Depends(require_admin)):
    if db.scalar(select(User).where(func.lower(User.username) == body.username.lower())):
        raise HTTPException(409, "Username already exists")
    if body.password and (err := validate_password_strength(body.password)):
        raise HTTPException(400, err)
    _check_employee(db, body.employee_id)
    user = User(username=body.username.strip(), display_name=body.display_name, role=body.role,
                employee_id=body.employee_id, password_hash=hash_password(body.password) if body.password else None)
    db.add(user)
    db.flush()
    audit.log(db, p, "create", "user", user.id, f"Created user {user.username} ({user.role.value})")
    db.commit()
    return user


@router.patch("/{user_id}", response_model=UserOut)
def update_user(user_id: int, body: UserUpdate, db: Session = Depends(get_db), p: Principal = Depends(require_admin)):
    user = get_or_404(db, User, user_id)
    data = body.model_dump(exclude_unset=True)
    if "password" in data:
        pw = data.pop("password")
        if pw:
            if err := validate_password_strength(pw):
                raise HTTPException(400, err)
            user.password_hash = hash_password(pw)
    if "employee_id" in data:
        _check_employee(db, data["employee_id"], user.id)
    if user.id == p.user.id and (data.get("role") not in (None, Role.admin) or data.get("is_active") is False):
        raise HTTPException(400, "You cannot demote or disable your own account")
    for k, v in data.items():
        setattr(user, k, v)
    audit.log(db, p, "update", "user", user.id, f"Updated user {user.username}",
              {k: str(v) for k, v in data.items()})
    db.commit()
    return user
