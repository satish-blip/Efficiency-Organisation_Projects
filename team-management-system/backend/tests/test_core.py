from datetime import date, timedelta

from fastapi.testclient import TestClient

from app.main import app
from tests.conftest import emp_id


# --------------------------------------------------------------------------- auth
def test_login_failure_and_lockout():
    c = TestClient(app)
    for _ in range(5):
        assert c.post("/api/auth/login", json={"username": "aisha", "password": "wrong"}).status_code == 401
    r = c.post("/api/auth/login", json={"username": "aisha", "password": "Demo-Password-1"})
    assert r.status_code == 429


def test_unauthenticated_is_rejected():
    assert TestClient(app).get("/api/employees").status_code == 401


def test_me(satish):
    me = satish.get("/api/auth/me").json()
    assert me["user"]["role"] == "manager" and me["employee"]["name"] == "Satish Kumar"


# --------------------------------------------------------------------------- directory & hierarchy
def test_directory_has_no_hr_fields(admin):
    e = admin.get("/api/employees").json()[0]
    for forbidden in ("salary", "email", "phone", "address", "employee_number", "joining_date"):
        assert forbidden not in e


def test_profile_answers_core_questions(admin):
    p = admin.get(f"/api/employees/{emp_id(admin, 'Mei Lin')}").json()
    assert p["employee"]["job_title"] == "Actuarial Student"
    assert [m["name"] for m in p["reporting_chain"]] == ["Aisha Bello", "Satish Kumar", "Priya Raman"]
    assert "active_tasks" in p and "feedback" in p and "current_projects" in p


def test_cycle_prevention(admin):
    priya, mei = emp_id(admin, "Priya Raman"), emp_id(admin, "Mei Lin")
    r = admin.put(f"/api/employees/{priya}/manager", json={"manager_id": mei})
    assert r.status_code == 400 and "loop" in r.json()["detail"]


def test_manager_change_updates_tree(admin):
    tom, elena = emp_id(admin, "Tom Fischer"), emp_id(admin, "Elena Petrova")
    assert admin.put(f"/api/employees/{tom}/manager", json={"manager_id": elena}).status_code == 200
    graph = admin.get("/api/hierarchy/graph").json()
    assert {"source": elena, "target": tom, "type": "primary"} in graph["edges"]
    assert any(e["type"] == "dotted" for e in graph["edges"])  # matrix line from seed


def test_delete_employee_reassigns_reports_and_restores(admin):
    aisha, satish, mei = (emp_id(admin, n) for n in ("Aisha Bello", "Satish Kumar", "Mei Lin"))
    assert admin.delete(f"/api/employees/{aisha}").status_code == 204
    assert admin.get(f"/api/employees/{mei}").json()["employee"]["manager_id"] == satish
    assert admin.get(f"/api/employees/{aisha}").status_code == 404
    bin_ = admin.get("/api/recycle-bin").json()
    assert any(i["entity_type"] == "employee" and i["id"] == aisha for i in bin_)
    assert admin.post(f"/api/recycle-bin/employee/{aisha}/restore").status_code == 200
    assert admin.get(f"/api/employees/{aisha}").status_code == 200


def test_version_history_and_revert(admin):
    tom = emp_id(admin, "Tom Fischer")
    admin.patch(f"/api/employees/{tom}", json={"job_title": "Senior Analyst"})
    versions = admin.get(f"/api/versions/employee/{tom}").json()
    assert versions[0]["snapshot"]["job_title"] == "Senior Analyst"
    created = admin.post("/api/employees", json={"name": "Temp Person", "job_title": "Original"}).json()
    admin.patch(f"/api/employees/{created['id']}", json={"job_title": "Changed"})
    first = admin.get(f"/api/versions/employee/{created['id']}").json()[-1]
    assert admin.post(f"/api/versions/employee/{created['id']}/revert/{first['id']}").status_code == 200
    assert admin.get(f"/api/employees/{created['id']}").json()["employee"]["job_title"] == "Original"


# --------------------------------------------------------------------------- RBAC
def test_employee_scope(aisha, admin):
    me = emp_id(admin, "Aisha Bello")
    tasks = aisha.get("/api/tasks?view=all").json()
    # Aisha sees her own tasks and tasks on her projects only
    assert tasks and all(t["assignee_id"] == me or t["project_id"] for t in tasks)
    other = emp_id(admin, "Hannah Becker")
    prof = aisha.get(f"/api/employees/{other}").json()
    assert prof["can_view_details"] is False and "feedback" not in prof
    assert aisha.get("/api/dashboards/executive").status_code == 403
    assert aisha.post("/api/employees", json={"name": "X"}).status_code == 403
    assert aisha.get("/api/backups").status_code == 403


def test_employee_can_update_own_task_progress_only(aisha, admin):
    me = emp_id(admin, "Aisha Bello")
    t = next(t for t in aisha.get("/api/tasks?view=mine").json() if t["status"] != "completed")
    assert aisha.patch(f"/api/tasks/{t['id']}", json={"progress": 60}).json()["progress"] == 60
    assert aisha.patch(f"/api/tasks/{t['id']}", json={"assignee_id": emp_id(admin, 'Tom Fischer')}).status_code == 403
    assert t["assignee_id"] == me


def test_manager_scope(satish, admin):
    hannah = emp_id(admin, "Hannah Becker")  # Pricing team, not Satish's
    r = satish.post("/api/feedback", json={"date": date.today().isoformat(), "employee_id": hannah,
                                           "feedback_type": "manager", "comments": "x"})
    assert r.status_code == 403
    r = satish.post("/api/feedback", json={"date": date.today().isoformat(), "employee_id": hannah,
                                           "feedback_type": "peer", "comments": "Great help on GLMs"})
    assert r.status_code == 201 and r.json()["reviewer_name"] == "Satish Kumar"
    tom = emp_id(admin, "Tom Fischer")
    assert satish.post("/api/feedback", json={"date": date.today().isoformat(), "employee_id": tom,
                                              "feedback_type": "coaching", "comments": "Good"}).status_code == 201
    # matrix report (Rahul, dotted line to Satish) is inside Satish's scope
    rahul = emp_id(admin, "Rahul Mehta")
    assert satish.get(f"/api/employees/{rahul}").json()["can_view_details"] is True


# --------------------------------------------------------------------------- projects & tasks
def test_project_crud_members_and_health(admin):
    tom = emp_id(admin, "Tom Fischer")
    today = date.today()
    p = admin.post("/api/projects", json={
        "name": "Late Project", "client": "ACME", "status": "in_progress", "priority": "high",
        "start_date": (today - timedelta(days=50)).isoformat(), "end_date": (today - timedelta(days=1)).isoformat(),
        "members": [{"employee_id": tom, "allocation_pct": 50}]}).json()
    admin.post("/api/tasks", json={"name": "Overdue", "project_id": p["id"], "assignee_id": tom,
                                  "due_date": (today - timedelta(days=3)).isoformat()})
    proj = admin.get(f"/api/projects/{p['id']}").json()["project"]
    assert proj["health"] == "red" and proj["members"][0]["allocation_pct"] == 50
    assert admin.post("/api/projects", json={"name": "Bad", "start_date": "2026-02-01",
                                            "end_date": "2026-01-01"}).status_code == 422


def test_task_status_progress_rules(admin):
    t = admin.post("/api/tasks", json={"name": "T1"}).json()
    t = admin.patch(f"/api/tasks/{t['id']}", json={"progress": 40}).json()
    assert t["status"] == "in_progress"
    t = admin.patch(f"/api/tasks/{t['id']}", json={"status": "completed"}).json()
    assert t["progress"] == 100 and t["completed_at"]
    assert admin.delete(f"/api/tasks/{t['id']}").status_code == 204
    assert admin.post(f"/api/recycle-bin/task/{t['id']}/restore").status_code == 200


def test_meeting_links(admin):
    sat, ai = emp_id(admin, "Satish Kumar"), emp_id(admin, "Aisha Bello")
    m = admin.post("/api/meetings", json={
        "date": date.today().isoformat(), "meeting_type": "coaching", "title": "Coaching", "attendee_ids": [sat, ai],
        "action_items": [{"description": "Read paper", "owner_id": ai}]}).json()
    admin.post("/api/feedback", json={"date": date.today().isoformat(), "employee_id": ai, "reviewer_id": sat,
                                     "feedback_type": "coaching", "comments": "Good session", "meeting_id": m["id"]})
    detail = admin.get(f"/api/meetings/{m['id']}").json()
    assert detail["meeting"]["attendee_names"] == ["Satish Kumar", "Aisha Bello"]
    assert len(detail["feedback"]) == 1 and detail["meeting"]["action_items"][0]["description"] == "Read paper"
    timeline = admin.get(f"/api/feedback/timeline/{ai}").json()
    assert any(i["kind"] == "meeting" and i["id"] == m["id"] for i in timeline["items"])


# --------------------------------------------------------------------------- dashboards, search, assistant
def test_dashboards(admin, satish, aisha):
    ex = admin.get("/api/dashboards/executive").json()
    assert ex["team_size"] == 14 and set(ex["project_health"]) == {"green", "amber", "red"}
    mg = satish.get("/api/dashboards/manager").json()
    assert {d["name"] for d in mg["direct_reports"]} == {"Aisha Bello", "Tom Fischer"}
    assert any(w["name"] == "Aisha Bello" and w["status"] == "overloaded" for w in mg["workload"])
    em = aisha.get("/api/dashboards/employee").json()
    assert em["employee"]["name"] == "Aisha Bello" and em["tasks_due"]


def test_search_respects_permissions(admin, aisha):
    r = admin.get("/api/search", params={"q": "reserving"}).json()["results"]
    assert any(x["type"] == "project" for x in r) and any(x["type"] == "employee" for x in r)
    fb = aisha.get("/api/search", params={"q": "documentation", "types": "feedback"}).json()["results"]
    me = emp_id(admin, "Aisha Bello")
    assert all(f"employee={me}" in x["url"] for x in fb)


def test_saved_searches(aisha):
    s = aisha.post("/api/saved-searches", json={"name": "IFRS", "query": "IFRS 17"}).json()
    assert [x["name"] for x in aisha.get("/api/saved-searches").json()] == ["IFRS"]
    assert aisha.delete(f"/api/saved-searches/{s['id']}").status_code == 204


def test_assistant_rule_engine(satish):
    for q, expect in [("Who reports to whom?", "people"), ("What is Satish currently working on?", "Satish Kumar"),
                      ("Which employees are overloaded?", "Aisha Bello"), ("Who does Mei Lin report to?", "Aisha Bello"),
                      ("Show all tasks for IFRS 17", "IFRS 17 Year-End Close"),
                      ("What are the biggest risks in the team?", "risks")]:
        r = satish.post("/api/assistant/ask", json={"question": q}).json()
        assert expect in r["answer"], (q, r)
        assert r["engine"] == "rules"
    rep = satish.post("/api/assistant/report", json={"report_type": "weekly_summary"}).json()
    assert rep["markdown"].startswith("# Weekly Team Summary")


def test_audit_log_records_changes(admin):
    tom = emp_id(admin, "Tom Fischer")
    admin.patch(f"/api/employees/{tom}", json={"job_title": "Lead"})
    log = admin.get("/api/audit-log", params={"entity_type": "employee", "entity_id": tom}).json()
    assert log[0]["action"] == "update" and log[0]["changes"]["job_title"][1] == "Lead"
