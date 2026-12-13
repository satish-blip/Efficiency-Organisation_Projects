# User guide

## Keyboard shortcuts

| Keys | Action |
|---|---|
| `Ctrl/⌘ K` | Command palette and global search |
| `/` | Search |
| `N` or `Q` | Quick add task |
| `?` | Shortcut help |
| `[` | Collapse / expand sidebar |
| `F` | Focus mode (`Esc` exits, `Space` starts/pauses the Pomodoro) |
| `Shift D` | Toggle dark mode |
| `G` then `D` `P` `T` `C` `L` `O` `N` `R` `A` `S` | Go to Dashboard, Projects, Tasks, Calendar, Timeline, Goals, Notes, Reports, Analytics, Settings |
| `Ctrl/⌘ Enter` | Save in the task editor |
| `Ctrl/⌘ B` / `I` | Bold / italic in the notes editor |

## Adding tasks fast

- **Add a task bar**: the Dashboard, Tasks page and every project page have an "Add a task" line.
  Type and press **Enter**. On a project page the task goes into that project.
- **Quick add** (`N`, or **New task**): type a task, press **Enter**, and the box stays open for
  the next one (turn off **Keep open after adding** if you prefer). `Ctrl/⌘ Enter` adds and closes.
  The buttons set the project, due date, priority, estimate and sprint for everything you add, so
  a run of tasks for one project takes one click. On a project page the project is already chosen.
- **Many at once**: paste a list (from email, notes or a spreadsheet column), or press
  **Shift+Enter** between tasks. Each line becomes a task; bullets and numbers are removed and
  `- [x]` lines are added as done. You see the list before you add it.
- **Suggestions**: type `@` for projects or `#` for tags, then pick with the arrow keys and Tab.
- **Undo**: tasks added from Quick add are listed with **Open** and **Undo** buttons.
- **Table rows**: "+ Add task" at the end of each group understands the same shortcuts.
- **Full form**: **More details** opens it with what you typed. New tasks show only the essentials;
  **+ Notes** and **+ Attachments** add those. **Create & add another** (`Ctrl/⌘ Shift Enter`) keeps
  the project, status, dates and tags for the next one. **Duplicate** copies an existing task.

## Quick add syntax

Type naturally and Orbit picks out the details (the "Understood" line shows what it found):

```
Draft abstract @conference #writing !high ~1h30m next fri // start from the outline
```

| Token | Meaning |
|---|---|
| `@name` | Project (matches the start of a project name; use `-` for spaces) |
| `#tag` | Tag |
| `!critical` `!high` `!medium` `!low`, `!1`…`!4`, `!!!` (critical), `!!` (high) | Priority |
| `~30m`, `~2h`, `~1h30m`, `~1.5h` | Estimate |
| `today`, `tomorrow`, `mon`…`sun`, `next fri`, `next week`, `next month` | Due date |
| `in 3 days`, `in 2 weeks`, `15 jan`, `jan 15`, `15/1`, `2027-01-15`, `eow`, `eom` | More due dates |
| `every day`, `every week`, `every 2 weeks`, `every monday`, `every month` | Repeat |
| `*sprint`, `*milestone`, `*doing`, `*review`, `*done` | Sprint, milestone, status |
| `// text` | Description |

## Finding your way

- The Dashboard leads with **Up next**: tick the circle to mark a task done (with Undo). Stats sit
  below, and charts are under **Insights and charts** (opens on click; Orbit remembers).
- The Tasks page shows the common filters (status, priority, project); **More filters** adds
  category, tags, owner, dates and completion. When grouped by project, the table drops the
  repeated Project column.
- **New project** asks only for the essentials; the rest is one click away.

## Smart prioritisation

Each task has three 1–5 ratings: **Importance** (how much it matters to your goals), **Impact** (how
much it changes the outcome) and **Urgency** (how soon it must happen).

```
Priority Score = Importance × Impact × Urgency      (1 to 125)

Critical  ≥ 64   (e.g. 4 × 4 × 4)
High      ≥ 27   (e.g. 3 × 3 × 3)
Medium    ≥ 8    (e.g. 2 × 2 × 2)
Low       < 8
```

Urgency can be suggested from the due date (overdue/today 5, ≤ 3 days 4, ≤ 7 days 3, ≤ 21 days 2,
later 1). Switch on **Manual override** in the task editor, or pick a priority in the table, to fix
a priority by hand; choose **Smart** to go back to the score.

## Metrics

| Metric | Definition |
|---|---|
| Completion rate | Done tasks ÷ all tasks |
| Weekly progress | Tasks completed this week ÷ tasks due or completed this week |
| Focus hours | Pomodoro sessions + timer sessions of 50 minutes or more, this week |
| Time tracked | All time entries this week |
| Productivity score | 40% on-time completion this week + 30% weekly progress + 30% focus hours vs your weekly target (Settings) |
| Risk | Overdue or near-due work with little progress, open dependencies and estimate overrun (0–100) |
| Velocity | Estimated hours of tasks completed per week |
| Burndown | Remaining estimated hours of a project over its timeline vs the ideal straight line |

## Time tracking

- **Timer:** top bar → timer icon → pick a task → Start. Pause, resume and stop from the top bar;
  stopping logs a time entry and adds it to the task's actual hours. A running timer survives reloads.
- **Pomodoro:** Focus mode. Completed focus sessions are logged automatically to the chosen task.
- **Manual:** task editor → Time log → minutes → Log time.

## Recurring tasks

Turn on **Recurring** in the task editor (daily, weekly or monthly, every N, optional end date).
Completing the task creates the next occurrence with shifted dates.

## Repeating projects

For work that comes round every period (month-end reporting, a weekly review, a quarterly
valuation), turn on **Repeat this project** in the project editor and pick **week, month, quarter
or year**. Orbit names the project after its period (for example "Monthly reporting · Dec 2026")
and, when the next period starts, creates the next one by itself: same details, the same tasks
reset to Todo, and every date moved on one period. Dependencies and goal links are carried over.

- **Create the next one** can be set to happen a few days or weeks before the period starts.
- **Stop after** ends the series on a date. **Stop repeating** on the project page ends it now.
- **Create next now** on the project page makes the next period straight away.
- If the start date is in the past, saving creates the periods that have already begun.
- Orbit checks when it opens, every hour while open and when you come back to it, so periods
  missed while it was closed are caught up.
- A task's own **Recurring** setting is switched off in the copies, because the whole project
  repeats.

## Dependencies and the timeline

Add dependencies in the task editor (**Depends on**). The timeline draws finish-to-start arrows and
marks the critical path (tasks with zero slack, per project, over open work) in red. Drag a bar to
move it, drag its right edge to change the due date, click it to open the task.

The Timeline page shows every project as a summary bar (its start and end dates, or the span of
its tasks) with its tasks underneath. A project with no dates at all is listed as "no dates".
Switch to **Projects only** for a one-line-per-project roadmap.

## Notes on projects and tasks

In a note, pick a **Project** and optionally a **Task** to link it; the note type follows. In a
task, **Linked notes** lists its notes and **New note for this task** starts one. A project's
**Notes** tab lists every note on the project and its tasks, newest first, with the date each was
written; the latest three also show on the project page.

## Goal quick edit

The sliders button on a goal card opens a quick editor: change the goal's title, target date and
category, and each linked project's status and progress (from tasks, or set by hand), without
opening the full form.

## Start fresh

Orbit opens with sample data so you can explore. **Start fresh** (dashboard, Settings → Data &
backups, or `Ctrl/⌘ K` → "Start fresh") removes every project, task, goal, note and time entry,
keeps a restore point, and lets you enter your name, one long-term goal and your first projects:
type names one per line and/or tick templates. New projects are linked to the goal. Preferences
(theme, Pomodoro, notifications) are kept. To bring the examples back, use **Load sample data**.

## Backups

Orbit writes a snapshot to LocalStorage a few seconds after every change, plus an hourly restore
point (five kept). Use **Settings → Data & backups** to export JSON/CSV, import, restore a
snapshot, or make storage persistent so the browser does not evict it.
