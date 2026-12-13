# Roadmap

Ideas for future versions, roughly in priority order.

## Next

- **Optional sync:** end-to-end encrypted sync through a user-owned store (WebDAV, OneDrive or
  Google Drive app folder) so data follows you across devices without a central server.
- **Subtasks and checklists on tasks** with roll-up progress.
- **Scheduled reminders:** per-task reminder times delivered through the service worker
  (Notification Triggers / periodic background sync where supported).
- **Calendar import/export:** `.ics` feed of due dates and milestones; import from Outlook/Google.
- **Undo history** for every change, not only deletes.

## Later

- **AI assistant (opt-in):** weekly review drafts, task breakdown from a goal, smart scheduling
  that fills free time with the highest-scoring work, natural-language search.
- **Resource view:** capacity planning by week against estimated hours.
- **Baseline vs actual** on the Gantt chart and slippage reporting.
- **Custom fields** and per-project status workflows.
- **Habit tracking** for recurring personal goals with streaks.
- **Spaced repetition** for learning projects (flashcards generated from notes).
- **OKRs:** key results with numeric targets that feed goal completion.

## Platform

- Unit tests for `lib/` (priority, metrics, critical path, CSV, quick add) with Vitest, and
  Playwright end-to-end tests for the main flows.
- Code-split vendor chunks further to reduce first load.
- Localisation (dates already follow the browser locale) and RTL layout.
- Accessibility audit (WCAG 2.2 AA) including screen-reader announcements for drag and drop.
