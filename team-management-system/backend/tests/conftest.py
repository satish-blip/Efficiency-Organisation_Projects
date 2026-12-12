import os

os.environ.setdefault("TMS_DATABASE_URL", "postgresql+psycopg://tms:tms@localhost:5432/tms_test")
os.environ["TMS_BACKUP_ENABLED"] = "false"
os.environ["TMS_ANTHROPIC_API_KEY"] = ""
os.environ.setdefault("TMS_BACKUP_DIR", "/tmp/tms-test-backups")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402

from app import seed  # noqa: E402
from app.db import engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Base  # noqa: E402

PASSWORD = seed.PASSWORD


@pytest.fixture(scope="session", autouse=True)
def schema():
    with engine.begin() as conn:
        conn.execute(text("DROP SCHEMA public CASCADE; CREATE SCHEMA public"))
    Base.metadata.create_all(engine)
    yield


@pytest.fixture(autouse=True)
def data():
    with engine.begin() as conn:
        names = ", ".join(t.name for t in Base.metadata.sorted_tables)
        conn.execute(text(f"TRUNCATE {names} RESTART IDENTITY CASCADE"))
    seed.run(force=True)
    yield


def login(username: str) -> TestClient:
    c = TestClient(app)
    r = c.post("/api/auth/login", json={"username": username, "password": PASSWORD})
    assert r.status_code == 200, r.text
    return c


@pytest.fixture
def admin():
    return login("admin")


@pytest.fixture
def satish():
    return login("satish")


@pytest.fixture
def aisha():
    return login("aisha")


def emp_id(client, name):
    return next(e["id"] for e in client.get("/api/employees", params={"q": name}).json() if e["name"] == name)
