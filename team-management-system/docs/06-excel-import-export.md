# 6. Excel import / export framework

## 6.1 Supported sheets

| Entity | Key used to match existing rows | Columns |
|---|---|---|
| Employees | Name | Name*, Job Title, Manager, Team, Skills, Areas of Responsibility, Notes |
| Hierarchy | Employee + Manager + Relationship | Employee*, Manager, Relationship (blank = primary line; `dotted`, `functional`, `project` = matrix) |
| Projects | Project Name | Project Name*, Client, Description, Start Date, End Date, Status, Priority, Project Manager |
| Project Members | Project + Employee | Project*, Employee*, Role, Allocation %, Start Date, End Date |
| Milestones | Project + Milestone | Project*, Milestone*, Due Date, Status |
| Tasks | Task Name + Project | Task Name*, Description, Assignee, Project, Priority, Due Date, Progress %, Status |
| Feedback | Date + Employee + Type + Comments | Date*, Employee*, Reviewer, Feedback Type*, Comments*, Rating, Follow-up Actions, Follow-up Status, Project |
| Meeting Notes | Date + Title | Date*, Meeting Type*, Title*, Attendees, Notes, Decisions, Action Items, Project |

People, teams and projects are referenced **by name**, so spreadsheets stay human-friendly. An optional
`Record ID` column (included in exports) makes updates unambiguous when names change.

## 6.2 Import pipeline

```mermaid
flowchart LR
    F["XLSX / CSV file"] -->|SheetJS in browser| P["Rows as JSON<br/>+ chosen sheet"]
    P --> MAP["1. Auto-map columns<br/>exact → alias → fuzzy (≥0.8)"]
    MAP --> UI1["User reviews mapping,<br/>can override each column"]
    UI1 --> V["2. Validate & resolve<br/>types, enums, dates, %, names → ids"]
    V --> CL["3. Classify rows"]
    CL --> PV["Preview:<br/>create · update · unchanged · duplicate · error"]
    PV -->|Download error report| ER["errors.xlsx"]
    PV -->|Admin: Import| BK["4. Safety backup"]
    BK --> CM["5. Commit in one transaction<br/>(audited, versioned)"]
    CM --> SUM["Import summary"]
```

**1. Column mapping.** Headers are normalised (case, spaces, punctuation) and matched to the target column
name, then to a list of aliases (`Reports To` → Manager, `Assigned To` → Assignee, `% Complete` → Progress %), then
by fuzzy similarity. Unknown columns are ignored and reported. Missing required columns make every row an error
with a clear message.

**2. Validation.** Each value is coerced by column type:

| Type | Accepts |
|---|---|
| date | Excel serial dates, `YYYY-MM-DD`, `DD/MM/YYYY`, `DD-Mon-YYYY` and similar |
| enum | value or label in any case (`In Progress`, `in_progress`, `in-progress`) |
| pct | `75`, `75%`, `0.75` |
| rating | 1–5 |
| list | comma or semicolon separated skills or attendees |
| employee / project / team | name lookup, case-insensitive; teams are created on the fly |
| actions | one action item per line: `[ ] description | Owner | YYYY-MM-DD` (`[x]` marks it done) |

**3. Classification.**

* **create**: no matching record.
* **update**: a match exists and at least one field differs (the preview shows old → new).
* **unchanged**: a match exists and nothing differs, so re-importing an export changes nothing.
* **duplicate**: the same key appears more than once in the file; only the first occurrence is used.
* **error**: missing required values, invalid values, unknown people or projects, or a manager change that
  would create a loop. Each error names the row, column and problem.

**4–5. Commit.** Only admins can commit (managers can preview). A `pre-import` backup is taken, then all rows are
applied in one transaction: employees first, then manager links in a second pass so a sheet can reference
managers listed lower down. The summary reports counts by action and links to the audit entries.

## 6.3 Export

* Any single entity as XLSX or CSV, or **All data** as one workbook with a sheet per entity.
* Exports respect the caller's scope: for managers, tasks, feedback and meetings are limited to people they manage.
* Columns use the same headers as import templates, so *export → edit in Excel → import* is a supported round trip.
* Text beginning with `=`, `+`, `-` or `@` is prefixed to neutralise spreadsheet formula injection.
* Templates (`/import/template/{entity}`) include an instructions sheet listing allowed values.

## 6.4 Extending

Adding a sheet means adding one `EntitySpec` in `backend/app/services/excel.py` (columns, types, aliases, key
and an exporter function). Preview, commit, templates and export pick it up automatically.
