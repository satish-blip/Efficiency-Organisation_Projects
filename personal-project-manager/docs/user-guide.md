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

## Quick add syntax

Type naturally and Orbit picks out the details:

```
Draft abstract @conference #writing !high ~2h friday *sprint
```

| Token | Meaning |
|---|---|
| `@name` | Project (matches the start of a project name; use `-` for spaces) |
| `#tag` | Tag |
| `!critical` `!high` `!medium` `!low` (or `!p1`…`!p4`) | Manual priority |
| `~2h`, `~30m` | Estimate |
| `today`, `tomorrow`, `mon`…`sun`, `next week`, `2026-03-01` | Due date |
| `*sprint` | Add to the current sprint |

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

## Dependencies and the timeline

Add dependencies in the task editor (**Depends on**). The timeline draws finish-to-start arrows and
marks the critical path (tasks with zero slack, per project, over open work) in red. Drag a bar to
move it, drag its right edge to change the due date, click it to open the task.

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
