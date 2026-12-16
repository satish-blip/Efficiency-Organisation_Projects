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
| `G` then `D` `Y` `I` `P` `T` `C` `L` `O` `N` `R` `S` `H` | Go to Home, Today, Briefing, Projects, Tasks, Calendar, Timeline, Goals, Notes, Review, Settings, Help! |
| `Ctrl/⌘ Enter` | Save in the task editor |
| `Ctrl/⌘ B` / `I` | Bold / italic in the notes editor |

## Adding tasks fast

- **Add a task bar**: Home, Tasks page and every project page have an "Add a task" line.
  Type and press **Enter**. On a project page the task goes into that project.
- **Quick add** (`N`, or **New task**): type a task and press **Enter** to add it and close.
  `Ctrl/⌘ Enter` adds it and keeps the box open for the next one (or turn on **Keep open**).
  Three rows of one-click buttons set the project (your three most-used projects, plus
  **Other project…**), the due date and the priority for everything you add. A task with a
  project, a date and a priority takes five clicks at most. Estimates are typed (`~2h`) or set
  under **More details**. On a project page the project is already chosen.
- **Fixing a task**: click it. Every task opens short (title, description, status, project, due,
  priority); **More details** holds the rest and lists what is set there.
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

## Dependencies: work that moves together

A dependency says "this comes after that". When the earlier item moves, everything after it moves
by the same number of days, and a message offers **Undo**. Turn this off in Settings
(**Move dependent work together**) if you prefer to move each item yourself.

Ways to add dependencies:

- **Task editor**: **Comes after** picks the tasks this one waits for, **Comes before** picks the
  tasks that wait for this one. If the dates clash, a button offers to schedule it right after.
- **Quick add**: paste or type several lines and switch on **Do these in order**. Each task then
  comes after the one above it.
- **Task table**: select two or more tasks and press **Chain in order** (top to bottom).
- **Project editor**: **Starts after** picks projects this one follows. When an earlier project's
  end date moves, the later projects and their open tasks move too. Changing a project's start
  can also move its own open tasks (a switch appears when it applies).

Done tasks and completed or cancelled projects never move.

## Timeline: drag to change dates

The timeline draws finish-to-start arrows between tasks and between projects, and marks the
critical path (tasks with zero slack, per project, over open work) in red.

Everything on it can be changed by dragging, and the change is saved to the task or project:

- Drag a **bar** to move it. A project bar moves the project with its open tasks and whatever
  comes after it.
- Drag the **left edge** to change the start date, the **right edge** to change the end or due
  date. Moving a project's end also moves the projects that start after it.
- Click a bar to open it.

Each project shows as a summary bar (its start and end dates, or the span of its tasks) with its
tasks underneath. A project with no dates at all is listed as "no dates". Switch to **Projects
only** for a one-line-per-project roadmap.

## My day

**My day** (`G` `Y`) lays the day out from 6:00 to 23:00, split into morning, afternoon and
evening, with each task as a card showing its project's icon and colour.

- **To place** on the left lists the tasks due that day and overdue ones (or **All open** with
  search). Drag one onto the day, or press **+** to put it in the next free slot. Nothing overlaps:
  if only a shorter gap is left, the block is shortened to fit.
- Drag a card to another time, drag its bottom edge to change how long it takes, or drag it back
  onto the list to take it off the day. Times snap to 15 minutes.
- Each card can be ticked off, started as a focus session, or removed from the day.
- Double-click an empty time to add a new task there. Use the arrows or the date box to plan
  another day.

A planned block has its own length, so planning two hours on a 20-hour task does not change the
task's estimate. Without a set length a block lasts the estimate, up to two hours.

## Board

**Board** (`G` `B`) is the Kanban view of all tasks: drag cards between To do, In progress,
Review and Done, or within a column to reorder them (mouse, touch or keyboard). The filters work
as on the Tasks page. The Done column shows the 12 most recent and can show the rest.

## Calendar: drag to change dates

- Drag a task to another day to move it (with anything that comes after it). Drag its edges to
  change its start and due dates.
- Drag a project deadline to move the project's end, and the projects that start after it.
- In week and day views, My day blocks appear at their times. Drag or resize them to replan.
  Dropping a task onto a time plans it on My day for that time.
- Click a day or a time to add a task there.

Charts in Analytics and Reports are read-only summaries, so they have no drag editing.

## Drag and drop

Almost everything can be picked up and dropped somewhere useful. Only the places where you type
(titles, notes, descriptions) are left alone. Every drop says what it did and offers **Undo**.

**The drop dock.** Start dragging a task anywhere and a dock appears at the top of the screen:
**Today**, **Tomorrow**, **Next week** (sets the due date, keeping the start the same distance
before it), **My day** (the next free slot today), **Focus** (adds it to the sprint), **Copy** and
**Done**. Dragging a project shows **Active**, **On hold**, **Completed** and **Copy**.

| Where | Pick up | Drop it on |
|---|---|---|
| Sidebar | Projects | **My day** or **Focus mode** (a task); a project (a task moves into it, a note links to it) |
| Tasks table | A row, by the grip at its left | Another group: it takes that status, priority or project |
| Board | Cards | Another column, or a new place in the same one |
| Dashboard, Focus mode, Briefing | Any task in a list | The dock, the sidebar, or Focus mode's **Up next** list (it plans the task for today) |
| Projects | Project cards or rows | The dock, or a goal; cards also take tasks and notes dropped on them |
| Goals | Projects (from the strip at the top or from another goal) | A goal to link it, or the strip to unlink it |
| Notes | Notes in the list | A project in the sidebar; the bar above an open note takes a project or task to link it |
| My day | Tasks in **To place** and cards on the day | A time, the tray, or the dock |
| Calendar | Tasks in **To schedule** (no date, or overdue) | A day sets its due date; a time in week or day view also plans it on My day |
| Timeline | Bars, their edges, and the dot after each bar | Drag the dot onto another bar to make that one come after it |
| Files | Files from your computer | A task's **Attachments**, a note (images), or **Import** in Settings |

## Confetti

Finishing a task (anywhere: a tick, the Board's Done column, the dock) sets off a short burst of
confetti, and so does marking a project **Completed** from the dock. It never appears in
Minimalistic Mode or when your device asks for reduced motion, and **Celebrate finished tasks**
in Settings turns it off.

## Copying projects and tasks

- **A project with its tasks**: **Copy** on the project page, or drag the project onto **Copy** in
  the dock. Choose a name and a start date: every task's dates move with it, links between its
  tasks are kept, and every task starts again as To do (finished ones too, unless you leave them
  out). Good for work that comes round again, like next quarter's report.
- **Tasks**: **Duplicate** in the task editor, drag a task onto **Copy** in the dock, or select
  several in the table and press **Copy** (the copies are then selected, ready to move or edit).

## Reminders on your computer

Give any task or project a reminder under **Remind me** in its editor: one click for **In 1 hour**,
**Tomorrow 9:00**, **Day before, 9:00** or **On the day, 9:00**, or pick any date and time. Tasks
with a reminder show a small bell.

When it is time, a notification appears on your computer (click it to open the task or project)
and a message appears in Orbit. The first reminder you set asks your browser to allow
notifications. Reminders are checked while Orbit is open, in a tab or as an installed app (it can
sit minimised); one that came due while Orbit was closed shows when you next open it. Browsers
cannot wake a closed web page, so install Orbit (the install button in Settings) and leave it
running for reminders through the day.

## Daily briefing

**Briefing** (`G` `I`, or **Today's briefing** on the dashboard) is a short read of the day:

- **Your plan for today**: open work ranked by what is overdue, due today or soon, already on My
  day, in progress, in Focus, important, or holding up other tasks. It fills the hours you set in
  Settings (**Hours to plan each day**, 6 by default) and says why each task is there. **Put on My
  day** plans them all into free slots; the rest is under "did not fit today". Tasks waiting on
  unfinished work, in review, or in paused projects are left out of the plan.
- **Waiting on something**: tasks in review, tasks waiting for another task, and projects that are
  blocked, waiting or on hold.
- **Coming up this week**: task deadlines and project end dates in the next seven days.
- **Projects at risk**: active projects with overdue Critical or High tasks, further behind than
  their dates allow (20 points or more), or past their end date. Each says which.
- The tiles: **Planned** is the hours already placed on Today (the same number Today shows);
  **Suggested** is the plan below, which goes on Today when you press **Plan on Today**.
- **Reminders today**.

With notifications on, the briefing also arrives as a notification each morning at the time set
under **Morning briefing** in Settings (8:30 by default). Clicking it opens the Briefing.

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

**Backup folder** (Chrome and Edge on a computer): **Settings → Data & backups → Choose folder**.
Orbit then saves `orbit-backup-YYYY-MM-DD.json` there a few seconds after every change (one file
a day, the newest 14 kept). Pick a OneDrive, Google Drive, Dropbox or iCloud Drive folder and the
backups reach the cloud too. After a browser restart the browser may ask again: press **Allow** on
the "Backups to your folder are paused" message. Safari, Firefox and phones can't write to a
folder; there Orbit reminds you once a week to download a JSON backup.

Orbit writes a snapshot to LocalStorage a few seconds after every change, plus an hourly restore
point (five kept). Use **Settings → Data & backups** to export JSON/CSV, import, restore a
snapshot, or make storage persistent so the browser does not evict it.
