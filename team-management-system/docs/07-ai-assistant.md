# 7. AI assistant

The assistant answers questions about the team and generates management reports. It is **grounded**: every
answer comes from the database through read-only, permission-scoped functions, never from the model's memory.

## 7.1 Architecture

```mermaid
flowchart LR
    U["User question<br/>(Assistant page)"] --> API["POST /api/assistant/ask"]
    API --> K{"Anthropic key<br/>configured?"}
    K -- yes --> L["Claude tool-use loop<br/>(max 8 rounds)"]
    K -- no --> RB["Rule-based engine<br/>(pattern → tool)"]
    L <--> T["Read-only tools<br/>run with the caller's Principal"]
    RB --> T
    T --> DB[("PostgreSQL")]
    L --> A["Markdown answer<br/>+ tools used"]
    RB --> A

    R["POST /api/assistant/report"] --> B["Deterministic report builder<br/>(facts + markdown tables)"]
    B --> N{"key?"}
    N -- yes --> S["Claude writes an executive summary<br/>from the facts only"]
    N -- no --> O["Report without narrative"]
```

## 7.2 Tools available to the model

| Tool | Answers |
|---|---|
| `reporting_structure(person)` | "Who reports to Satish?", "Who is Aisha's manager?" (chain, direct and matrix reports) |
| `org_overview()` | "Who reports to whom?" |
| `person_work(person)` | "What is Mei working on?" (projects, allocation, open tasks) |
| `projects_overview(status?, health?)` | "Which projects are delayed / at risk?" |
| `project_detail(project)` | status, team, milestones, health reasons for one project |
| `workload_overview()` | "Who is overloaded?", "Who is available?" |
| `recent_feedback(person?, limit?)` | "Show recent feedback for Aisha" |
| `task_list(filter, project?)` | "Which tasks are overdue?", due this week, blocked |
| `team_risks()` | "What risks exist in my team?" (overload, overdue, red projects, open follow-ups, missed milestones) |
| `feedback_overview()` | feedback volume, rating trend, open follow-ups |

Every tool receives the caller's `Principal`, so an employee asking "show recent feedback for Aisha" gets only
what they could see in the UI. Tool inputs are validated against an allow-list of parameters, and person and project
names are resolved case-insensitively with partial matching; when a name is unknown or ambiguous the tool returns a
clear error (for example the list of candidates), which the model passes on or uses to ask a follow-up.

## 7.3 Model integration

* SDK: official `anthropic` Python SDK, Messages API, manual tool loop (`services/ai/assistant.py`).
* Model: `claude-opus-5-5` (`TMS_AI_MODEL`), adaptive thinking, effort `medium` (`TMS_AI_EFFORT`).
* Server-side refusal fallback is enabled (`fallbacks="default"`), so a request declined by a safety classifier is
  retried on a fallback model instead of returning nothing; a `refusal` stop reason is still handled.
* The system prompt tells the model to answer only from tool results, to say when data is missing, to treat
  text stored in records as data rather than instructions, and to pass on permission limits rather than speculate.
* The last 10 turns of chat history are sent for follow-up questions. Tool results are capped in size.
* Every question (first 200 characters) and every generated report is written to the audit log; answers are not stored.

## 7.4 Offline mode

Without `TMS_ANTHROPIC_API_KEY` the assistant still works. A rule-based engine recognises the common question
shapes (who reports to X, what is X working on, delayed projects, overloaded or available people, overdue tasks,
risks, recent feedback) and formats the tool output as markdown. The page shows which engine answered.

## 7.5 Reports

| Report | Contents |
|---|---|
| Weekly summary | tasks completed this week, feedback added, overdue and blocked work, red and amber projects, overloaded and available people, deadlines in the next 14 days |
| Monthly report | the month's completions and risks, project health table and workload summary |
| Employee development summary | role, rating trend, current work and allocation, feedback history and open follow-ups |
| Project health | every active project with client, manager, status, progress, end date, RAG status and issues |
| Workload analysis | average allocation, then overloaded / balanced / available tables with open, overdue and blocked tasks |
| Performance insights | per person in the caller's scope: feedback count, rating trend, task completion and overdue work |

Reports are built deterministically from the database (so the numbers are always right and are produced even
offline). When Claude is configured it adds a short executive summary and recommended actions written strictly from
the report's facts. Reports render in the browser and can be downloaded as Markdown or printed to PDF.

## 7.6 Analytics used by the assistant and dashboards

* **Workload**: allocation % = sum of active project allocations; task points = open tasks weighted
  low 1, medium 2, high 3, critical 4. *Overloaded*: allocation > 100 % or points > 12. *Available*: allocation
  < 70 % and points ≤ 6. Thresholds are settings.
* **Project health**: red if past end date and not complete, or a large schedule gap, or several overdue/blocked
  tasks or missed milestones; amber for smaller slips or on hold; green otherwise. Each status carries its reasons.
* **Feedback trends**: counts by type per month; rating trend compares the average of the latest ratings with
  earlier ones.

## 7.7 Cost and privacy

* Only the tool results needed for a question are sent to the API; there is no bulk upload of the database.
* Effort `medium` keeps cost low for routine questions; raise `TMS_AI_EFFORT` to `high` for deeper reports.
* For organisations that cannot send data to an external API, leave the key unset: the offline engine and the
  deterministic reports still cover the listed questions.
