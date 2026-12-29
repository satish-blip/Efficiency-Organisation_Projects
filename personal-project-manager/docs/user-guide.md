# User guide

## Keyboard shortcuts

| Keys | Action |
|---|---|
| `Ctrl` / `⌘` alone | Show the shortcut of everything in sight, on any page, in a dialog or while writing. Let go and type the letters to use it. Filled badges always work; outlined letters are given for the moment and can differ next time. `Esc`, a click or `Ctrl/⌘` again hides them, or they go after 10 seconds. Switch off in **Settings → Appearance → Shortcuts on screen** |
| `Ctrl/⌘ K` | Command palette and global search |
| `/` | Search |
| `N` or `Q` | Quick add task |
| `?` | Shortcut help |
| `[` | Collapse / expand sidebar |
| `F` | Focus mode (`Esc` exits, `Space` starts/pauses the Pomodoro) |
| `Shift D` | Toggle dark mode |
| `G` then `D` `Y` `I` `P` `T` `C` `L` `O` `N` `R` `S` `H` `X` `V` | Go to Home, Today, Briefing, Projects, Tasks, Calendar, Timeline, Goals, Notes, Review, Settings, Help!, Flowcharts, Passwords |
| `Ctrl/⌘ Enter` | Save in the task editor |
| `Ctrl/⌘ B` / `I` / `U` | Bold / italic / underline in a note |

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

Type naturally and SS picks out the details (the "Understood" line shows what it found):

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
  below, and charts are under **Insights and charts** (opens on click; SS remembers).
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
or year**. SS names the project after its period (for example "Monthly reporting · Dec 2026")
and, when the next period starts, creates the next one by itself: same details, the same tasks
reset to Todo, and every date moved on one period. Dependencies and goal links are carried over.

- **Create the next one** can be set to happen a few days or weeks before the period starts.
- **Stop after** ends the series on a date. **Stop repeating** on the project page ends it now.
- **Create next now** on the project page makes the next period straight away.
- If the start date is in the past, saving creates the periods that have already begun.
- SS checks when it opens, every hour while open and when you come back to it, so periods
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

## Completed: what got done, for reporting

**Tasks → Completed** lists every task you ticked off, newest first, with the date it was completed
and whether it was on time. Pick a period (this or last week, month or quarter, this year, all time,
or your own dates), and narrow it by project or search. **Export to Excel** downloads exactly that
list as a CSV file that opens in Excel, Numbers or Sheets, with completion dates. Tasks imported
without a completion date only show under **All time**. The same view opens from **Review → Period
review → Completed**. **Settings → Data & backups → Tasks CSV** also has a `completedDate` column.
It has a `goal` column too, for tasks that sit straight in a goal. When you import a sheet, columns you
leave out keep what the task already had.

## Calendar: drag to change dates

- Drag a task to another day to move it (with anything that comes after it). Drag its edges to
  change its start and due dates.
- Drag a project deadline to move the project's end, and the projects that start after it.
- In week and day views, My day blocks appear at their times. Drag or resize them to replan.
  Dropping a task onto a time plans it on My day for that time.
- Click a day or a time to add a task there.
- **Import / export**: drop an `.ics` file from Outlook, Google Calendar or Apple Calendar to see your
  meetings on Calendar and Today. They are read-only and never become tasks. Export saves your time
  blocks, milestones and deadlines (and your routine, if you like) as an `.ics` file.

Charts in Analytics and Reports are read-only summaries, so they have no drag editing.

## Drag and drop

Almost everything can be picked up and dropped somewhere useful. Only the places where you type
(titles, notes, descriptions) are left alone. Every drop says what it did and offers **Undo**.

**The drop dock.** Start dragging a task anywhere and a dock appears at the top of the screen:
**Today**, **Tomorrow**, **Next week** (sets the due date, keeping the start the same distance
before it), **My day** (the next free slot today), **Focus** (adds it to the sprint), **Copy** and
**Done**. Dragging a project shows **Active**, **On hold**, **Completed**, **Copy** and
**Merge**.

| Where | Pick up | Drop it on |
|---|---|---|
| Sidebar | Projects | **My day** or **Focus mode** (a task); a project (a task moves into it, a note links to it) |
| Tasks table | A row, by the grip at its left | Another group: it takes that status, priority or project |
| Board | Cards | Another column, or a new place in the same one |
| Dashboard, Focus mode, Briefing | Any task in a list | The dock, the sidebar, or Focus mode's **Up next** list (it plans the task for today) |
| Projects | Project cards or rows | The dock, a goal, or another project to merge the two; cards also take tasks and notes dropped on them |
| Goals | A goal, by the grip on its card | Another goal: **Move to this place** or **Merge into** it |
| Goals | Projects (from the strip at the top or from another goal) | A goal to link it, or the strip to unlink it |
| Notes | Notes in the list | A project in the sidebar; the bar above an open note takes a project or task to link it |
| My day | Tasks in **To place** and cards on the day | A time, the tray, or the dock |
| Calendar | Tasks in **To schedule** (no date, or overdue) | A day sets its due date; a time in week or day view also plans it on My day |
| Timeline | Bars, their edges, and the dot after each bar | Drag the dot onto another bar to make that one come after it |
| Files | Files from your computer | A task's **Attachments**, a note (images), or **Import** in Settings |

## Deleting, and bringing it back

Every goal, project and note has a bin: on its card or row, on a project's page, and on each card in
the Planner. Tasks have **Delete** in their form, and in the bar when several are selected.

- Sundial always asks first and says what happens around it. Deleting a goal keeps its projects,
  tasks and notes; deleting a project keeps its tasks, notes and logged time.
- `Ctrl/⌘ Z` straight after, or **Undo** in the message, brings it all back, links included. If you are
  typing in a box, `Ctrl/⌘ Z` undoes the typing instead; click outside it first.
- Undo works until Sundial is closed or reloaded. After that, use a restore point (see Backups).
- **Delete everything** in Settings is the one delete that Undo can't reverse. It has its own warning.

## Merging goals or projects

Drop one goal on another and pick **Merge into**, or drop one project on another. The **Merge** button
on a goal card or a project page does the same without dragging. Sundial shows the result before it
changes anything:

- **Tasks** from both are together, and each keeps its own dates.
- **The timeline** runs from the earlier start to the later end. If one goal is ongoing, so is the result.
- **Names:** the one you keep gives its name, and you can type another. Both descriptions are kept.
- **Notes**, linked projects or goals, sub-projects and logged time come along.

**Undo** in the message, or `Ctrl/⌘ Z`, puts both back.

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

## Passwords

Press **G V**, or **Passwords** in the menu. The first time, choose a master password (**Suggest** gives you five easy words) and save the recovery key it shows you. The key stays there until you tick **I have saved my recovery key**, even if you leave the page. Keep it out of Notes, which are not encrypted. Without either of them, nobody can open your logins, us included.

- **Add** a login with **New login**, or bring them all over with **⋯ > Import from a CSV file**. Chrome, Edge, Safari, Firefox, 1Password, Bitwarden and LastPass can all export one. Delete the CSV file afterwards: anyone can read it.
- **Copy** a password with one click. It leaves the clipboard after 30 seconds.
- **Weak** and **Used 2 times** mark the passwords to change first.
- **Generator** makes memorable words, random characters or a PIN. If a site limits the length, set **Site's limit**.
- **It locks** after 5 minutes without a key or click (change this in Settings), when the computer sleeps, on a reload, and with **Lock**.
- **Two devices** in one Sync Folder that each set up Passwords keep both sets. Type the other device's master password once to open them together.

How it is protected, and what it cannot protect against: [passwords.md](passwords.md).

## Flowcharts

Press **G X**, or **Flowcharts** in the menu. Start from an example or a blank canvas, or press **Import** for a file from Flow Studio, the standalone app with the same editor.

- **Add a step:** double-click the canvas and type its name. Drag from the dot on a step to add the next one, already joined.
- **Put people on it:** click the step and type a name under **People**. Your Team comes first; other names can be added. Select several steps, or a group, to do them together. **View > Legend and people** shows one person's steps.
- **Group:** select steps and press **Ctrl/⌘ G**. Drag steps in and out. The small arrow folds the group into one card.
- **Tidy up** lines everything out: left to right, top to bottom, or a lane per group.
- **Variables** holds the numbers your steps share. **What if** tries other values without changing the flowchart.
- **Versions** keeps a copy, shows what changed since, and goes back to it.
- **Export > Flowchart file** makes a file that opens in Sundial and in Flow Studio. There are also Excel, pictures, Mermaid and notes for an AI coding agent.

- **Find:** **Ctrl/⌘ F** looks through the open flowchart. **Search options** keep it to names, one type, one status or one person.

Flowcharts are saved as you go and are part of your backups.

For everything else, press **How to use** on the Flowcharts page, or read [the full guide](flowcharts.md): every kind of step, variables, arrows, exports, and an example to build along.

## Finances

Settings → Finances adds a page for your money (`G J`). It is off until you switch it on, and switching it off again keeps your records.

**The lock.** The first time, you choose a master password and get a recovery key. Everything on the page is encrypted with them on your device: the database, backups, restore points and the Sync Folder hold nothing readable. Sundial cannot reset the password, so keep the recovery key somewhere safe. It stays on screen until you say you have saved it. The page locks itself after five minutes without a key or a click (Settings → Finances changes that). *Finance choices* changes the password, makes a new recovery key, or erases everything.

**Payments.** Download a statement from your bank or card as Excel or CSV and drop it on the page. Sundial finds the columns, shows what it found, and checks the lines against the balance before anything is saved. When a statement covers days you already have, Sundial finds the repeated payments, leaves them out and tells you how many; *See them* lists each one. The cylinder button above the payments shows every statement you have kept, and how many repeats were left out of it. If the columns are wrong, press *Something looks wrong* and point at them. PDF statements and files locked with a password cannot be read.

**Sorting.** Sundial recognises common payees and words. The others wait in a short list, biggest first: one press on a category sorts every payment from that payee, now and in later statements. You can add your own categories.

- *One payee, several kinds of payment.* A payment app can carry a loan instalment, an electricity bill and a recharge. Sundial splits such a payee by kind of bill, and by an amount that comes back every month, so each part gets its own category.
- *See a payee's payments.* Press its name or the arrow in front of it. The list below shows only that payee, with buttons to change all of its payments, only one amount, or only one kind of bill. *Show all payments* goes back.
- *Sort many at once.* Use the buttons *Suggested*, *Every month*, *People*, *Shops* and *Under ₹500*, tick the payees, and choose one category for all of them. Suggestions are only used when you press the button.
- *Correct a payment.* Press its category, then choose whether the change is for all from this payee, only this amount, or only this payment. The tick button above the list changes several payments together.

**Reports.** *Each month* shows how much goes to one category, or to all of them, with the usual month as a line; press a bar to see its payments. *How every category moves* sets the months side by side, as amounts or as the change from the month before. *Year by year* has a simple summary and a balance sheet: money in on one side, money out on the other, and under them what you own and owe at the end of the year. Years can run from January or from April. The sheet button saves the table as an Excel file, which is not encrypted.

**Own and owe.** Accounts, deposits, funds, shares, gold, retirement money, property; loans and cards. The Overview shows your savings in three parts: ready to use, growing, and for later life.

**Plan.** How a usual month is split between needs, wants and what you keep; how many months your cushion lasts; savings goals with the monthly amount each needs; and the years ahead in today's money. These are sums, not advice, and leave out taxes.

*See an example first* fills the page with made-up numbers. One button clears them.

## Handing work over

**Hand over** is on every goal card, project page and task, and in the bar that appears when you tick
tasks in the table. It gathers everything beneath: sub-projects, tasks, subtasks, notes and attached files.

1. Check the notes. Your daily reviews, notes about people and notes that only mention the goal start unticked.
2. Press **Excel file** and send it on. **Text file** and **Copy text** are for reading or an email; they
   can't be imported.
3. The other person opens **Settings → Data & backups → Import file** (or **Import handover** on Projects),
   sees what will be added, and presses **Import**. A task can go straight into one of their projects, and
   a project into one of their goals.

Importing only adds. Anything already there stays as it is, so opening the same file twice makes no
doubles, and **Undo** takes the import out again. Your tasks become theirs. Names of other people are kept
when they use Team mode. Your reminders and time slots are not in the file.

You can correct names, statuses, priorities, dates, progress, hours, descriptions and task notes in Excel
before you send the file, and the import keeps them. New rows and changes to the Notes sheet are not
imported, and the preview says so. The file is not encrypted: anyone who has it can read it.

## Reminders on your computer

Give any task or project a reminder under **Remind me** in its editor: one click for **In 1 hour**,
**Tomorrow 9:00**, **Day before, 9:00** or **On the day, 9:00**, or pick any date and time. Tasks
with a reminder show a small bell.

When it is time, a notification appears on your computer (click it to open the task or project)
and a message appears in SS. The first reminder you set asks your browser to allow
notifications. Reminders are checked while SS is open, in a tab or as an installed app (it can
sit minimised); one that came due while SS was closed shows when you next open it. Browsers
cannot wake a closed web page, so install SS (the install button in Settings) and leave it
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

## Evening shutdown

**Shutdown** (`G` `E`, or the button on Today and Briefing) closes the day in four short steps: see
what got done, move unfinished tasks to tomorrow or back to the tray, write two lines, and look at how
tomorrow starts. The two lines are saved as a personal note tagged `#daily-review`, linked to the
projects you worked on.

## Your own routines

**Use routines** in Settings switches routines on or off everywhere. Off hides them and keeps what you made.

On **Routines** (`G` `U`), **Duplicate & edit** copies a built-in routine and **New routine** starts from
an empty day. Moving a time also moves the block beside it, so the day always adds up to 24 hours. Pick
a weekday to make that day different. Sundial saves a routine once it has at least 7 hours of sleep.

## Executive Brief

**Review → Executive Brief** makes a one-page summary: project health, completed milestones, the next
14 days, top risks and, in Team mode, team load. Copy it as Markdown for Slack or email, or print it or
save it as a PDF. Personal projects are left out unless you include them.

## Writing notes

A note is a page, as in Word or OneNote: click and type.

- **Style box**: normal text or a heading. **Buttons**: bold, italic, underline, strikethrough, text
  colour, highlight, bullets, numbers, checklist, web link, link to your work, picture, table, quote,
  line, code, and clear formatting.
- Typing `- `, `1. ` or `[ ] ` at the start of a line begins a list. `Tab` moves a line in, `Shift Tab` out.
- Click in a table, link or picture and its own buttons appear: add rows, change the link, remove it.
- Paste or drop pictures (up to 2 MB each). Double-click one to see it full size.
  Right-click one to copy or save it: only the picture is copied, ready to paste in another app.
- **Export** (the down arrow at the top right): a Word document that keeps pictures, lists, tables and
  colours, or a plain text file. A picture in the text file is named, not shown.
- **The line you are on** has a light band behind it. Settings → Notes changes its colour or switches it off.
- **The notes list** shows only names. Settings → Notes adds the last edit, first lines, project or goal, and checklist.
- **Guiding text** (Settings → Appearance) shows short explanations under headings, fields and settings. It is off at
  first, which leaves more room to work.
- **Line numbers** down the left count the lines as they show on the page, as in Word, so they change
  with the width of the window. A table row counts as one line. The `#` button hides or shows them.
- **Full screen** (the arrows at the top right of a note) fills the whole window. `Esc` goes back.
- Type `[[` to link a goal, project, task or note, and `@` to mention someone.

Notes written before 2.6.0 open with their formatting, and stay as they were until you change them.

## Notes on projects and tasks

In a note, pick a **Project** and optionally a **Task** to link it; the note type follows. In a
task, **Linked notes** lists its notes and **New note for this task** starts one. A project's
**Notes** tab lists every note on the project and its tasks, newest first, with the date each was
written; the latest three also show on the project page.

At the foot of a goal card are the goal's notes. The count, a note's own button, **+2 more** and
**Add note** all open Notes showing only that goal's notes, and a new note made there belongs to the
goal. The **×** next to the goal's name above the list shows every note again.

## Goal quick edit

The sliders button on a goal card opens a quick editor: change the goal's title, target date and
category, and each linked project's status and progress (from tasks, or set by hand), without
opening the full form.

## Start fresh

SS opens with sample data so you can explore. **Start fresh** (dashboard, Settings → Data &
backups, or `Ctrl/⌘ K` → "Start fresh") removes every project, task, goal, note and time entry,
keeps a restore point, and lets you enter your name, one long-term goal and your first projects:
type names one per line and/or tick templates. New projects are linked to the goal. Preferences
(theme, Pomodoro, notifications) are kept. To bring the examples back, use **Load sample data**.

## Backups

**Backup folder** (Chrome and Edge on a computer): **Settings → Data & backups → Choose folder**.
SS then saves `orbit-backup-YYYY-MM-DD.json` there a few seconds after every change (one file
a day, the newest 14 kept). Pick a OneDrive, Google Drive, Dropbox or iCloud Drive folder and the
backups reach the cloud too. After a browser restart the browser may ask again: press **Allow** on
the "Backups to your folder are paused" message. Safari, Firefox and phones can't write to a
folder; there SS reminds you once a week to download a JSON backup.

SS writes a snapshot to LocalStorage a few seconds after every change, plus an hourly restore
point (five kept). Use **Settings → Data & backups** to export JSON/CSV, import, restore a
snapshot, or make storage persistent so the browser does not evict it.

## Sync between devices

**Settings → Data & backups → Sync between devices** keeps computers in step through a folder they share
in iCloud Drive, Google Drive, OneDrive or Dropbox. There is no account and it is off until you set it up.

1. Pick the folder on the first computer, and the same folder on the second.
2. When Sundial opens, or you come back to it, it looks for newer changes and shows them.
3. Press **Smart Merge**. For each record, the version changed last wins. A restore point is saved first,
   and **Undo** puts everything back.

Records deleted on the other device are listed, and you can untick them to keep yours. Turn on **Encrypt
with a passphrase** so the cloud service cannot read the files; use the same passphrase on every device.
It is never stored, so it cannot be recovered. Backups saved before you turned encryption on stay
readable until they are replaced or you delete them. To change the passphrase, turn encryption off on
every device first. The Mac and Windows apps ask for it once each time they start. Sync works in Chrome,
Edge and the desktop apps.
