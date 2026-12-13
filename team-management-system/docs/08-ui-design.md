# 8. UI design

## 8.1 Principles

* **Calm, dense, fast** in the style of Linear and Notion: neutral surfaces, one accent colour, compact tables,
  no decorative chrome. Everything important is one click or one keystroke away.
* **Dark mode** is a first-class theme (system default, toggle with `Shift+D`), with its own validated chart colours.
* **Status is never colour alone**: health, workload and priority badges always carry a text label.
* **Responsive**: sidebar collapses to a top bar with a drawer on small screens; tables scroll horizontally;
  the org chart supports touch pan and zoom.
* **Print-friendly** reports and profiles (print CSS hides navigation).

## 8.2 Navigation and shortcuts

| Shortcut | Action |
|---|---|
| `⌘K` / `Ctrl+K` or `/` | Command palette: search people, projects, tasks, meetings, feedback; jump to any page |
| `g` then `d` `e` `o` `p` `t` `f` `m` `a` | Dashboard, People, Org chart, Projects, Tasks, Feedback, Meeting notes, Assistant |
| `g` then `i` `r` (managers) · `u` (admins) | Import/Export, Recycle bin & history, Admin |
| `Shift+D` | Toggle dark mode |
| `?` | Show shortcut help |
| `Esc` | Close dialog or palette |

Sidebar items are role-aware: employees do not see Import/Export or Recovery; only admins see Admin.

## 8.2a Fast data entry

Entering work should take one line, not one form. Both versions share the same quick-add rules
(`frontend/src/lib/quickAdd.ts` and `parseQuick` in `web/index.html`):

| Type | Sets | Examples |
|---|---|---|
| `@name` | Assignee (full, first or last name, or the start of one; `@me` = you) | `@Aisha`, `@Satish Kumar`, `@me` |
| `#project` | Project (start of the name or of any word in it) | `#IFRS`, `#motor` |
| `!word` | Priority | `!` or `!high`, `!!` = critical, `!low`, `!1` to `!4` |
| `~word` | Status | `~blocked`, `~waiting`, `~doing`, `~done` |
| a date at the end, or after `due` / `by` / `^` | Due date | `fri`, `tomorrow`, `next week`, `eom`, `in 3d`, `2w`, `20 dec`, `20/12` |

Anything not recognised stays in the task name, and a preview shows what was understood before saving.
Pasting several lines (bullets and numbering are stripped) adds one task per line.

* **Quick-add bar** on Tasks, the dashboard and project and person pages (the page sets the default project or assignee).
  **Enter** adds and keeps the cursor in the box for the next one; **Shift+Enter** starts a new line.
* **Forms** show only the fields most people fill; the rest sit under "More details". Choices with a handful of options
  are one-tap chips instead of drop-downs, dates have shortcut chips (Today, Tomorrow, Friday, Next week…),
  and new-record forms have **Save & add another**. **Ctrl/⌘+Enter** saves.
* **Smart defaults** (single-file version): "Who are you?" in Settings makes you the default reviewer and attendee,
  adds a "Mine" filter and `@me`; meeting titles name themselves from the type and attendees; writing a feedback
  follow-up opens it; a project's manager joins its team; list views and filters are remembered.
* **No confirmation pop-ups** in the single-file version: deletes, completes and bulk adds happen at once with an
  Undo bar.

## 8.3 Wireframes

### Application shell and executive dashboard

```
┌──────────────┬─────────────────────────────────────────────────────────────────────┐
│ ◆ Team OS    │  Dashboard                                    [⌘K Search…]  ◐  ☰   │
│              ├─────────────────────────────────────────────────────────────────────┤
│ ▣ Dashboard  │ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐    │
│ ☺ People     │ │Team size │ │Active    │ │Tasks done│ │Overdue   │ │Overloaded│    │
│ ⌬ Org chart  │ │   14     │ │projects 6│ │  72 %    │ │   5      │ │   2      │    │
│ ▤ Projects   │ └──────────┘ └──────────┘ └──────────┘ └──────────┘ └──────────┘    │
│ ✓ Tasks      │ ┌────────────────────────────────┐ ┌──────────────────────────────┐ │
│ ✉ Feedback   │ │ Project health                 │ │ Workload (allocation %)      │ │
│ ✎ Meetings   │ │ ● On track 3 ● At risk 2 ● Off 1│ │ Aisha  ████████████ 120 ⚠   │ │
│ ✦ Assistant  │ │ name · PM · progress · health  │ │ Mei    ███████       70      │ │
│ ─────────    │ │ …                              │ │ …                            │ │
│ ⇅ Import/Exp │ └────────────────────────────────┘ └──────────────────────────────┘ │
│ ♻ Recovery   │ ┌────────────────────────────────┐ ┌──────────────────────────────┐ │
│ ⛨ Admin      │ │ Upcoming deadlines (14 days)   │ │ Risks                        │ │
│              │ │ date · item · owner · project  │ │ • 2 people overloaded …      │ │
│ Satish K. ⎋  │ └────────────────────────────────┘ └──────────────────────────────┘ │
└──────────────┴─────────────────────────────────────────────────────────────────────┘
```

Managers land on the **Manager dashboard** (their team's workload, overdue tasks, open follow-ups, recent
feedback); employees land on **My work** (my tasks by due date, my projects, recent feedback).

### Org chart

```
┌───────────────────────────────────────────────────────────────────────────────┐
│ Org chart   [Org chart|Tree|By manager|By team]   [Find person…]   [+][-][⤢]   │
├───────────────────────────────────────────────────────────────────────────────┤
│                         ┌─────────────────┐                                   │
│                         │ PR Priya Raman  │                                   │
│                         │ Head of Analytics│                                  │
│                         └────────┬────────┘                                   │
│              ┌───────────────────┼───────────────────┐                        │
│      ┌───────┴───────┐   ┌───────┴───────┐   ┌───────┴───────┐                │
│      │ SK Satish K.  │   │ ..            │   │ ..            │                │
│      │ Manager · 4 ▾ │   │               │   │               │                │
│      └───────┬───────┘   └───────────────┘   └───────────────┘                │
│        ┌─────┴─────┐            ┆ dotted line = matrix reporting             │
│      [Aisha]    [Mei] ┄┄┄┄┄┄┄┄┄┄┘                              ┌──────────┐   │
│                                                                │ minimap  │   │
│  Drag a card onto another person to change their manager       └──────────┘   │
└───────────────────────────────────────────────────────────────────────────────┘
```

Click a card for a popover (title, team, reports, workload, open profile). `▾` expands or collapses a subtree.
Dropping a card asks for confirmation, then calls `PUT /employees/{id}/manager`; loops are refused.

### Person profile

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ ← People   (AB) Aisha Bello                              [Edit] [History] [⋯]│
│            Senior Analyst · Reserving · reports to Satish Kumar              │
│            Skills: [Python] [IFRS 17] [Reserving]                             │
├──────────────────────────────────────────────────────────────────────────────┤
│ [Overview] [Tasks] [Projects] [Feedback] [Meetings]                          │
│ ┌──────────────────────────┐ ┌───────────────────────────────────────────┐   │
│ │ Workload  120 % ⚠ Over   │ │ Reporting chain: Priya › Satish › Aisha   │   │
│ │ 9 open tasks · 2 overdue │ │ Direct reports: —  Matrix: Data Platform  │   │
│ └──────────────────────────┘ └───────────────────────────────────────────┘   │
│ Areas of responsibility / Notes                                              │
│ Rating trend chart · recent feedback · coaching timeline                     │
└──────────────────────────────────────────────────────────────────────────────┘
```

### Projects (Dashboard · Kanban · Gantt)

```
[Dashboard|Kanban|Gantt]  [Status ▾] [Search…]                    [+ New project]

Kanban:  Not started │ In progress        │ On hold   │ Completed
         ┌────────┐  │ ┌────────────────┐ │           │
         │ IFRS17 │  │ │ Pricing review │ │           │
         │ ● Green│  │ │ ● Amber · 45 % │ │           │
         └────────┘  │ └────────────────┘ │           │

Gantt:   Project        │ Jan │ Feb │ Mar │ Apr │ May │
         Pricing review │   ███████████░░░░          │   ◆ milestone, | today
```

Project detail: header with RAG health and reasons; tabs for Team & allocation (editable %), Milestones,
Deliverables, Tasks (list / board / Gantt) and Meetings.

### Tasks

```
[My tasks | Team tasks | All]  [List | Board]   Due: [Overdue] [This week]   [+ Task]
┌─────────────────────────────────────────────────────────────────────────────┐
│ ☐ Reconcile Q3 reserves   Aisha   Pricing review   High   2 days overdue  60%│
│ ☐ Draft IFRS memo         Mei     IFRS17           Med    Fri             10%│
└─────────────────────────────────────────────────────────────────────────────┘
Board: Not started │ In progress │ Blocked │ Waiting │ Completed (drag to move)
```

### Feedback and development

```
[All feedback | Trends | Coaching timeline]   Person [▾]  Type [▾]  [Open follow-ups]
Trends:   stacked monthly bars by feedback type + rating trend line per person
Timeline: ● 12 Nov  Coaching   "Stakeholder updates…"   follow-up: in progress
          ● 03 Nov  1:1 meeting notes
          ● 20 Oct  Project    ★★★★☆  "Strong model validation…"
```

### Import wizard

```
Step 1 Upload  →  Step 2 Map columns  →  Step 3 Preview  →  Step 4 Import (admin)

Map:     File column        →  Field
         "Full name"        →  Name ✓ (alias)
         "Reports To"       →  Manager ✓ (alias)
         "Emp No"           →  (ignored)

Preview: [All 42] [Create 5] [Update 3] [Unchanged 32] [Duplicate 1] [Error 1]  [Download error report]
         Row 17  Error   Manager "Jon Smith" not found
         Row 4   Update  Job Title: Analyst → Senior Analyst
```

### AI assistant

```
┌──────────────────────────────────────────┬───────────────────────────────────┐
│ Ask about your team                      │ Reports                           │
│ ┌──────────────────────────────────────┐ │ [Weekly summary]                  │
│ │ You: Who is overloaded?              │ │ [Monthly report]                  │
│ │ ✦  Two people are over 100 %: …      │ │ [Development summary: person ▾]   │
│ │    | Person | Alloc | Open tasks |   │ │ [Project health]                  │
│ └──────────────────────────────────────┘ │ [Workload analysis]               │
│ Suggested: Which projects are delayed? … │ [Performance insights]            │
│ [Ask a question…                  ] [↵]  │ → rendered report · ⤓ .md · Print │
└──────────────────────────────────────────┴───────────────────────────────────┘
```

### Recovery

Tabs: **Recycle bin** (type filter, deleted by/when, Restore, Purge for admins) · **Audit log** (filter by user,
action, entity, text; expandable diffs) · per-record **Version history** dialog (timeline, changed fields, Revert).

## 8.4 Visual tokens

| Token | Light | Dark |
|---|---|---|
| Background | `#fafafa` | `#0b0b0e` |
| Panel / raised panel | `#ffffff` / `#f4f4f5` | `#131317` / `#1b1b21` |
| Border | `#e4e4e7` | `#2a2a31` |
| Text / muted | `#18181b` / `#71717a` | `#ececf1` / `#9a9aa6` |
| Accent | indigo (`--color-accent`) | indigo, softer tint |
| Chart series 1–5 | `#257de0 #f47230 #00b894 #f2a600 #ee7fac` | `#338ced #e76624 #00a888 #d28e05 #e24d8b` |
| Health / workload | green "On track" / amber "At risk" / red "Off track"; "Overloaded" / "Balanced" / "Available" | same hues, dark steps |

Chart colours were checked for colour-vision-deficiency separation; every chart also has a legend, tooltips and a
table or list view of the same numbers.
