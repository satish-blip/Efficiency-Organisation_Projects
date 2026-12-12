"""Load demo data for an actuarial / analytics team.

Usage:  python -m app.seed            (refuses to run if employees already exist)
        python -m app.seed --force    (wipes business data first)
Demo logins (password for all: Demo-Password-1):
    admin (Admin) · priya (Manager, Head of Actuarial) · satish (Manager) · aisha (Employee)
"""
from __future__ import annotations

import random
import sys
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import delete, func, select

from app.core.security import hash_password
from app.db import SessionLocal
from app.models import (
    ActionItem,
    Base,
    Deliverable,
    Employee,
    Feedback,
    FeedbackType,
    FollowUpStatus,
    Meeting,
    MeetingAttendee,
    MeetingType,
    Milestone,
    MilestoneStatus,
    Priority,
    Project,
    ProjectMember,
    ProjectStatus,
    RelationshipType,
    ReportingLine,
    Role,
    Task,
    TaskStatus,
    Team,
    User,
)

PASSWORD = "Demo-Password-1"

PEOPLE = [
    # name, title, manager, team, skills
    ("Priya Raman", "Head of Actuarial & Analytics", None, "Leadership", ["Strategy", "IFRS 17", "Pricing"]),
    ("Satish Kumar", "Actuarial Manager - Reserving", "Priya Raman", "Reserving", ["Reserving", "IFRS 17", "Python"]),
    ("Elena Petrova", "Analytics Manager", "Priya Raman", "Analytics", ["Machine Learning", "SQL", "Power BI"]),
    ("James O'Connor", "Pricing Manager", "Priya Raman", "Pricing", ["Pricing", "GLMs", "Emblem"]),
    ("Aisha Bello", "Senior Actuarial Analyst", "Satish Kumar", "Reserving", ["Chain Ladder", "ResQ", "Excel VBA"]),
    ("Tom Fischer", "Actuarial Analyst", "Satish Kumar", "Reserving", ["Python", "Reserving"]),
    ("Mei Lin", "Actuarial Student", "Aisha Bello", "Reserving", ["R", "Excel"]),
    ("Rahul Mehta", "Senior Data Scientist", "Elena Petrova", "Analytics", ["Python", "ML Ops", "Azure"]),
    ("Sofia Rossi", "Data Analyst", "Elena Petrova", "Analytics", ["SQL", "Power BI", "dbt"]),
    ("Daniel Okafor", "Data Engineer", "Rahul Mehta", "Analytics", ["Spark", "Azure", "Airflow"]),
    ("Hannah Becker", "Pricing Analyst", "James O'Connor", "Pricing", ["GLMs", "Python"]),
    ("Lucas Martin", "Pricing Analyst", "James O'Connor", "Pricing", ["Emblem", "Radar"]),
    ("Grace Liu", "Capital Modelling Lead", "Priya Raman", "Capital", ["Solvency II", "Igloo", "Risk"]),
    ("Omar Haddad", "Capital Analyst", "Grace Liu", "Capital", ["Igloo", "Python"]),
]

PROJECTS = [
    ("IFRS 17 Year-End Close", "Group Finance", ProjectStatus.in_progress, Priority.critical, "Satish Kumar", -60, 25),
    ("Q4 Reserving Review", "Internal", ProjectStatus.in_progress, Priority.high, "Aisha Bello", -30, 20),
    ("Motor Pricing Refresh", "Retail Motor", ProjectStatus.in_progress, Priority.high, "James O'Connor", -45, 40),
    ("Claims Fraud Model", "Claims", ProjectStatus.in_progress, Priority.medium, "Rahul Mehta", -90, -5),
    ("Solvency II ORSA 2026", "Risk Committee", ProjectStatus.not_started, Priority.high, "Grace Liu", 10, 120),
    ("Data Platform Migration", "IT", ProjectStatus.on_hold, Priority.medium, "Daniel Okafor", -120, 60),
    ("Management Dashboard", "Executive Team", ProjectStatus.in_progress, Priority.medium, "Sofia Rossi", -20, 35),
    ("Home Pricing Review", "Retail Home", ProjectStatus.completed, Priority.medium, "Hannah Becker", -200, -40),
]

TASK_TEMPLATES = ["Prepare data extract", "Reconcile to ledger", "Run model", "Peer review results",
                  "Draft committee paper", "Update assumptions", "Validate outputs", "Document methodology",
                  "Stakeholder walkthrough", "Sign-off pack"]

FEEDBACK = [
    (FeedbackType.manager, 4, "Strong ownership of the reserving close; clear communication with Finance.",
     "Lead the next quarterly review end-to-end"),
    (FeedbackType.project, 5, "Excellent model documentation - auditors had no follow-up questions.", None),
    (FeedbackType.peer, 4, "Always willing to help debug Python code and explain the approach.", None),
    (FeedbackType.development, None, "Working towards Fellowship exams; needs protected study time in March.",
     "Agree study leave plan"),
    (FeedbackType.coaching, 3, "Presentations are thorough but too detailed for the committee audience.",
     "Practise a 5-slide executive summary"),
    (FeedbackType.manager, 2, "Several deadlines slipped this month without early warning.",
     "Weekly check-in on deliverables"),
]


def run(force: bool = False) -> None:
    rnd = random.Random(42)
    today = date.today()
    with SessionLocal() as db:
        if db.scalar(select(func.count()).select_from(Employee)):
            if not force:
                print("Data already present - use --force to replace it.")
                return
            for t in reversed(Base.metadata.sorted_tables):
                if t.name not in ("users", "audit_log", "entity_versions", "backups", "saved_searches"):
                    db.execute(delete(t))
            db.execute(delete(User).where(User.username.in_(["priya", "satish", "aisha"])))
            db.flush()

        teams = {n: Team(name=n) for n in sorted({p[3] for p in PEOPLE})}
        db.add_all(teams.values())
        db.flush()
        emps: dict[str, Employee] = {}
        for name, title, _mgr, team, skills in PEOPLE:
            emps[name] = Employee(name=name, job_title=title, team_id=teams[team].id, skills=skills,
                                  responsibilities=f"{team} deliverables and stakeholder management")
            db.add(emps[name])
        db.flush()
        for name, _t, mgr, _team, _s in PEOPLE:
            emps[name].manager_id = emps[mgr].id if mgr else None
        db.add(ReportingLine(employee_id=emps["Rahul Mehta"].id, manager_id=emps["Satish Kumar"].id,
                             relationship_type=RelationshipType.dotted, note="Reserving analytics workstream"))
        db.add(ReportingLine(employee_id=emps["Omar Haddad"].id, manager_id=emps["Satish Kumar"].id,
                             relationship_type=RelationshipType.project, note="IFRS 17 support"))

        people = list(emps.values())
        projects = []
        for name, client, status, prio, pm, start_off, end_off in PROJECTS:
            pr = Project(name=name, client=client, status=status, priority=prio, project_manager_id=emps[pm].id,
                         start_date=today + timedelta(days=start_off), end_date=today + timedelta(days=end_off),
                         description=f"{name} for {client}.")
            team = [emps[pm]] + rnd.sample([p for p in people if p.id != emps[pm].id], 3)
            for i, m in enumerate(team):
                pr.members.append(ProjectMember(employee_id=m.id, role="Lead" if i == 0 else "Analyst",
                                                allocation_pct=rnd.choice([20, 30, 40, 50, 60])))
            span = (pr.end_date - pr.start_date).days
            for j, frac in enumerate((0.33, 0.66, 1.0)):
                due = pr.start_date + timedelta(days=int(span * frac))
                pr.milestones.append(Milestone(name=["Data ready", "Draft results", "Sign-off"][j], due_date=due,
                                               status=MilestoneStatus.done if due < today and rnd.random() < 0.7
                                               else MilestoneStatus.pending))
            pr.deliverables.append(Deliverable(name=f"{name} report", due_date=pr.end_date, owner_id=emps[pm].id))
            db.add(pr)
            projects.append((pr, team))
        db.flush()

        for pr, team in projects:
            for k in range(rnd.randint(5, 9)):
                due = pr.start_date + timedelta(days=rnd.randint(0, max((pr.end_date - pr.start_date).days, 1)))
                if pr.status == ProjectStatus.completed:
                    st = TaskStatus.completed
                else:
                    st = rnd.choices(list(TaskStatus), weights=[3, 4, 1, 1, 4])[0]
                prog = 100 if st == TaskStatus.completed else rnd.choice([0, 10, 25, 50, 75]) if st != TaskStatus.not_started else 0
                db.add(Task(name=f"{TASK_TEMPLATES[k % len(TASK_TEMPLATES)]} - {pr.name}", project_id=pr.id,
                            assignee_id=rnd.choice(team).id, priority=rnd.choice(list(Priority)), due_date=due,
                            status=st, progress=prog,
                            completed_at=datetime.now(UTC) - timedelta(days=rnd.randint(0, 20))
                            if st == TaskStatus.completed else None))
        # Make one person clearly overloaded
        for i in range(6):
            db.add(Task(name=f"Ad-hoc analysis request {i + 1}", assignee_id=emps["Aisha Bello"].id,
                        priority=Priority.high, due_date=today + timedelta(days=i - 2),
                        status=TaskStatus.in_progress, progress=30))

        for e in people:
            if e.manager_id is None:
                continue
            for k in range(rnd.randint(1, 4)):
                ftype, rating, comment, follow = FEEDBACK[rnd.randrange(len(FEEDBACK))]
                reviewer = e.manager_id if ftype in (FeedbackType.manager, FeedbackType.coaching,
                                                     FeedbackType.development) else rnd.choice(people).id
                if reviewer == e.id:
                    reviewer = e.manager_id
                db.add(Feedback(date=today - timedelta(days=rnd.randint(5, 300)), employee_id=e.id,
                                reviewer_id=reviewer, feedback_type=ftype, comments=comment, rating=rating,
                                follow_up_actions=follow,
                                follow_up_status=FollowUpStatus.open if follow and k == 0 else
                                FollowUpStatus.done if follow else FollowUpStatus.none))

        sat, ai = emps["Satish Kumar"], emps["Aisha Bello"]
        m = Meeting(date=today - timedelta(days=3), meeting_type=MeetingType.one_on_one,
                    title="1-on-1: Satish / Aisha", notes="Discussed workload - ad-hoc requests are crowding out "
                    "the Q4 review. Aisha is keen to lead the next review.",
                    decisions="Route ad-hoc requests through Satish for prioritisation.")
        m.attendees = [MeetingAttendee(employee_id=sat.id), MeetingAttendee(employee_id=ai.id)]
        m.action_items = [ActionItem(description="Re-prioritise ad-hoc request queue", owner_id=sat.id,
                                     due_date=today + timedelta(days=4)),
                          ActionItem(description="Draft Q4 review plan", owner_id=ai.id, due_date=today + timedelta(days=10))]
        db.add(m)
        m2 = Meeting(date=today - timedelta(days=8), meeting_type=MeetingType.project_review,
                     title="IFRS 17 close - weekly review", project_id=projects[0][0].id,
                     notes="Data extract delayed by Finance; reconciliation at risk.",
                     decisions="Escalate data delay to Group Finance.")
        m2.attendees = [MeetingAttendee(employee_id=x.id) for x in projects[0][1]]
        m2.action_items = [ActionItem(description="Escalate extract delay", owner_id=sat.id, done=True)]
        db.add(m2)

        if not db.scalar(select(User).where(User.username == "admin")):
            db.add(User(username="admin", display_name="Administrator", role=Role.admin,
                        password_hash=hash_password(PASSWORD)))
        for uname, person, role in (("priya", "Priya Raman", Role.manager), ("satish", "Satish Kumar", Role.manager),
                                    ("aisha", "Aisha Bello", Role.employee)):
            db.add(User(username=uname, display_name=person, role=role, employee_id=emps[person].id,
                        password_hash=hash_password(PASSWORD)))
        db.commit()
        print(f"Seeded {len(people)} people, {len(projects)} projects. Log in as admin / {PASSWORD}")


if __name__ == "__main__":
    run(force="--force" in sys.argv)
