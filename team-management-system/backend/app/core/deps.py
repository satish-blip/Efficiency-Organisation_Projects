"""Request dependencies: the authenticated principal and role-based access control (RBAC).

Access model
------------
* **admin**    - full access to everything, including users, backups, restore and audit log.
* **manager**  - read the whole directory/org chart and project list; read & write people, tasks,
                 feedback and meetings inside their *scope* (self + direct/indirect + matrix reports).
* **employee** - read the directory/org chart and project list; read their own profile, tasks,
                 feedback received and meetings attended; update progress on their own tasks;
                 give peer feedback.
"""
from __future__ import annotations

from dataclasses import dataclass, field

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.config import get_settings
from app.core.security import decode_access_token
from app.db import get_db
from app.models import Role, User
from app.services.hierarchy import management_scope


@dataclass
class Principal:
    user: User
    role: Role
    employee_id: int | None
    scope: set[int] | None = field(default=None)  # None = unrestricted (admin)
    ip: str | None = None

    @property
    def is_admin(self) -> bool:
        return self.role == Role.admin

    @property
    def is_manager(self) -> bool:
        return self.role == Role.manager

    def can_see_employee(self, employee_id: int | None) -> bool:
        return self.scope is None or (employee_id is not None and employee_id in self.scope)

    def can_manage_employee(self, employee_id: int | None) -> bool:
        if self.is_admin:
            return True
        if self.is_manager:
            return employee_id is not None and employee_id in (self.scope or set())
        return False


def _token_from_request(request: Request) -> str | None:
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        return auth[7:].strip()
    return request.cookies.get(get_settings().cookie_name)


def get_principal(request: Request, db: Session = Depends(get_db)) -> Principal:
    token = _token_from_request(request)
    payload = decode_access_token(token) if token else None
    if not payload:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not authenticated")
    user = db.get(User, int(payload["sub"]))
    if not user or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Account disabled")
    scope: set[int] | None
    if user.role == Role.admin:
        scope = None
    elif user.role == Role.manager and user.employee_id:
        scope = management_scope(db, user.employee_id)
    else:
        scope = {user.employee_id} if user.employee_id else set()
    return Principal(user=user, role=user.role, employee_id=user.employee_id, scope=scope,
                     ip=request.client.host if request.client else None)


def require_roles(*roles: Role):
    def checker(p: Principal = Depends(get_principal)) -> Principal:
        if p.role not in roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "You do not have permission for this action")
        return p
    return checker


require_admin = require_roles(Role.admin)
require_manager = require_roles(Role.admin, Role.manager)


def forbid(msg: str = "You do not have permission for this action") -> HTTPException:
    return HTTPException(status.HTTP_403_FORBIDDEN, msg)
