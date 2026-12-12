"""Excel import/export round trips and backup/restore."""
import io

from openpyxl import load_workbook

from tests.conftest import emp_id


def _sheet_rows(content: bytes, sheet: str) -> list[dict]:
    ws = load_workbook(io.BytesIO(content), data_only=True)[sheet]
    rows = list(ws.iter_rows(values_only=True))
    return [dict(zip(rows[0], r, strict=False)) for r in rows[1:]]


def test_full_export_has_all_sheets(admin):
    r = admin.get("/api/export/all")
    assert r.status_code == 200
    wb = load_workbook(io.BytesIO(r.content))
    for s in ("Employees", "Hierarchy", "Projects", "Project Members", "Tasks", "Feedback", "Meeting Notes"):
        assert s in wb.sheetnames
    csv = admin.get("/api/export/tasks?format=csv")
    assert csv.headers["content-type"].startswith("text/csv") and b"Task Name" in csv.content


def test_export_reimport_is_unchanged(admin):
    for entity, sheet in (("employees", "Employees"), ("projects", "Projects"), ("tasks", "Tasks"),
                          ("feedback", "Feedback"), ("meetings", "Meeting Notes"), ("project_members", "Project Members")):
        rows = _sheet_rows(admin.get(f"/api/export/{entity}").content, sheet)
        for r in rows:  # simulate SheetJS JSON (dates as ISO strings)
            for k, v in r.items():
                if hasattr(v, "isoformat"):
                    r[k] = v.date().isoformat() if hasattr(v, "date") else v.isoformat()
        pv = admin.post(f"/api/import/{entity}/preview", json={"rows": rows}).json()
        s = pv["summary"]
        assert s["unchanged"] == len(rows) and s["error"] == 0, (entity, [r for r in pv["rows"] if r["action"] != "unchanged"][:3])


def test_smart_import_mapping_validation_and_commit(admin):
    rows = [
        {"Full name": "New Analyst", "Position": "Analyst", "Reports To": "Satish Kumar", "Department": "Reserving",
         "Skill set": "Python; SQL"},
        {"Full name": "New Grad", "Position": "Graduate", "Reports To": "New Analyst", "Department": "New Team"},
        {"Full name": "Tom Fischer", "Position": "Senior Actuarial Analyst", "Reports To": "Satish Kumar",
         "Department": "Reserving"},
        {"Full name": "New Analyst", "Position": "Dup"},
        {"Full name": "Ghost", "Reports To": "Nobody Known"},
        {"Full name": "", "Position": "No name"},
    ]
    pv = admin.post("/api/import/employees/preview", json={"rows": rows}).json()
    assert pv["mapping"] == {"Full name": "name", "Position": "job_title", "Reports To": "manager_id",
                             "Department": "team_id", "Skill set": "skills"}
    actions = [r["action"] for r in pv["rows"]]
    assert actions == ["create", "create", "update", "duplicate", "error", "error"]
    assert any("will be created" in w for w in pv["rows"][1]["warnings"])
    assert pv["rows"][2]["changes"]["job_title"][1] == "Senior Actuarial Analyst"

    res = admin.post("/api/import/employees/commit", json={"rows": rows}).json()
    assert res["created"] == 2 and res["updated"] == 1 and res["skipped"] == 3
    assert res["safety_backup"].endswith("pre-import.zip")
    grad = admin.get(f"/api/employees/{emp_id(admin, 'New Grad')}").json()
    assert grad["employee"]["manager_name"] == "New Analyst" and grad["employee"]["team_name"] == "New Team"


def test_missing_required_columns(admin):
    pv = admin.post("/api/import/tasks/preview", json={"rows": [{"Description": "x"}]}).json()
    assert pv["missing_columns"] == ["Task Name"] and pv["can_import"] is False
    assert admin.post("/api/import/tasks/commit", json={"rows": [{"Description": "x"}]}).status_code == 400


def test_invalid_values_reported(admin):
    rows = [{"Task Name": "A", "Status": "Flying", "Due Date": "not a date", "Progress %": "150", "Assignee": "Zed"}]
    row = admin.post("/api/import/tasks/preview", json={"rows": rows}).json()["rows"][0]
    assert row["action"] == "error" and len(row["errors"]) == 4


def test_hierarchy_import(admin):
    rows = [{"Employee": "Tom Fischer", "Manager": "Elena Petrova", "Relationship": "Primary"},
            {"Employee": "Sofia Rossi", "Manager": "Satish Kumar", "Relationship": "Dotted Line"},
            {"Employee": "Priya Raman", "Manager": "Mei Lin", "Relationship": "Primary"}]
    pv = admin.post("/api/import/hierarchy/preview", json={"rows": rows}).json()
    assert [r["action"] for r in pv["rows"]] == ["update", "create", "error"]
    admin.post("/api/import/hierarchy/commit", json={"rows": rows})
    tom = admin.get(f"/api/employees/{emp_id(admin, 'Tom Fischer')}").json()
    assert tom["employee"]["manager_name"] == "Elena Petrova"


def test_manager_cannot_commit_import(satish):
    assert satish.post("/api/import/employees/commit", json={"rows": [{"Name": "X"}]}).status_code == 403


def test_backup_and_restore(admin):
    b = admin.post("/api/backups").json()
    assert b["record_counts"]["employees"] == 14
    tom = emp_id(admin, "Tom Fischer")
    admin.delete(f"/api/employees/{tom}")
    admin.post("/api/employees", json={"name": "After Backup"})
    r = admin.post(f"/api/backups/{b['id']}/restore").json()
    assert r["record_counts"]["employees"] == 14 and r["safety_backup"]
    names = [e["name"] for e in admin.get("/api/employees").json()]
    assert "Tom Fischer" in names and "After Backup" not in names
    # sequences reset correctly: new inserts still work
    assert admin.post("/api/employees", json={"name": "Post Restore"}).status_code == 201
    download = admin.get(f"/api/backups/{b['id']}/download")
    assert download.status_code == 200 and download.content[:2] == b"PK"
    up = admin.post("/api/backups/upload-restore", files={"file": ("b.zip", download.content, "application/zip")})
    assert up.status_code == 200


def test_manager_export_is_scoped(admin, satish):
    everyone = {r["Employee"] for r in _sheet_rows(admin.get("/api/export/feedback").content, "Feedback")}
    mine = {r["Employee"] for r in _sheet_rows(satish.get("/api/export/feedback").content, "Feedback")}
    assert mine and mine < everyone
    assert "Priya Raman" not in mine  # Satish's own manager is outside his scope
    tasks = _sheet_rows(satish.get("/api/export/all").content, "Tasks")
    assert all(r["Assignee"] != "Priya Raman" for r in tasks)
