# Efficiency-Organisation_Projects

Organisation & efficiency tools for everyday team work. Each tool lives in its own folder with its own
README, documentation and setup instructions.

**Live site:** https://satish-blip.github.io/Efficiency-Organisation_Projects/ (GitHub Pages, served straight from
the `main` branch; [`index.html`](index.html) is the landing page that links to every tool).

## Design themes

Every tool offers ten design themes (five from each style-guide set) next to its own original look, chosen in the tool's
settings (or the 🎨 button on the landing page and SAS course) and remembered in your browser. See
[`shared/design-themes/`](shared/design-themes/) for the tokens and how to regenerate them.

## Minimalistic Mode

Every tool has a **Minimalistic Mode** switch in its header (or `Alt+M`), built for ADHD-friendly focus: one clear next
step, calm colours, no motion, secondary options tucked behind **Advanced options**, drafts kept while you type, and
Undo instead of pop-ups. It works with every design theme and with light and dark, and one switch applies to all tools
in the same browser. With it off, every tool looks and works as before. See
[`shared/minimal-mode/`](shared/minimal-mode/) for how it is built and tested.

## Tools

| Tool | Folder | Live app | What it does | Stack |
|---|---|---|---|---|
| Team Management System | [`team-management-system/`](team-management-system/) | [Open](https://satish-blip.github.io/Efficiency-Organisation_Projects/team-management-system/web/) (single HTML page, data stays in your browser) | Team operating system: directory, org chart, projects, tasks, feedback, meeting notes, dashboards, Excel import/export, backups and an AI assistant | Next.js, FastAPI, PostgreSQL; browser version is one static HTML file |
| Learn SAS in 3 Hours | [`learn-sas-in-3-hours/`](learn-sas-in-3-hours/) | [Launch App](https://satish-blip.github.io/Efficiency-Organisation_Projects/learn-sas-in-3-hours/) · [A4 Cheat Sheet](https://satish-blip.github.io/Efficiency-Organisation_Projects/learn-sas-in-3-hours/cheatsheet.html) | Interactive 2–3 hour SAS data manipulation course with in-browser SAS engine, PDV & Join simulators, 10 insurance exercises, assessment, and 1-page A4 printable cheat sheet | Static HTML, CSS, JavaScript (GitHub Pages) |
| Sundial: Personal Project & Goal Manager (formerly Orbit / SS) | [`personal-project-manager/`](personal-project-manager/) | [Open](https://satish-blip.github.io/Efficiency-Organisation_Projects/personal-project-manager/app/) · [Download offline HTML](https://satish-blip.github.io/Efficiency-Organisation_Projects/personal-project-manager/download/orbit-standalone.html) · [Mac app](personal-project-manager/desktop/README.md) | Personal projects, tasks (table + Kanban), calendar, Gantt timeline with critical path, goals, Markdown notes, time tracking, Pomodoro focus mode, reports and analytics; installable PWA, data stays in your browser | React, TypeScript, Vite, Tailwind, Dexie (IndexedDB), Chart.js, FullCalendar |
| Communication & Influence Plan | [`communication-skills/`](communication-skills/) | [Open PDF](https://satish-blip.github.io/Efficiency-Organisation_Projects/communication-skills/actuarial-communication-plan.pdf) | 14-slide, 6-month communication development playbook for actuarial pricing professionals: influence foundations, self-assessment, phased roadmap, seven pillar playbooks, milestone tracker and a 1-page meeting quick-reference card | PDF slide pack |
| 5 Website Design Style Guides | [`design-style-guides/`](design-style-guides/) | [Launch Visual Gallery](https://satish-blip.github.io/Efficiency-Organisation_Projects/design-style-guides/) | Interactive visual representations of 5 brand design systems (Chrono Swiss, Marginalia Boardroom, Phosphor & Putty, Travertine & Moss, Specimen Lab 04) with live quirks, swatches & 390px preview | Static HTML, CSS, JavaScript (GitHub Pages) |
| Jupyter Buckets | [`jupyter-buckets/`](jupyter-buckets/) | [Project Hub](https://satish-blip.github.io/Efficiency-Organisation_Projects/jupyter-buckets/) · [Interactive Studio UI Demo](https://satish-blip.github.io/Efficiency-Organisation_Projects/jupyter-buckets/examples/studio-ui-demo.html) | Non-destructive Installs, Imports, and Declarations buckets + Split-View Studio UI built on top of Jupyter Notebook 7 & JupyterLab 4 | Python (`ast`, Jupyter Server), HTML/JS, Docker |
| Flow Studio (formerly Actuarial Flow Studio) | [`actuarial-flow-studio/`](actuarial-flow-studio/) | [Open Studio](https://satish-blip.github.io/Efficiency-Organisation_Projects/actuarial-flow-studio/app/) · [Download offline HTML](https://satish-blip.github.io/Efficiency-Organisation_Projects/actuarial-flow-studio/download/actuarial-flow-studio-standalone.html) | Visual designer for workflows, processes and dependencies: nested groups and swimlanes, shared variables with live formulas, automatic layout, versions with differences, presentation view; exports to JSON, Excel, SVG, PNG, Mermaid, CSV and notes for AI coding agents. The same editor is Sundial's Flowcharts page | React, TypeScript, Vite |
| Plumbline | [`plumbline/`](plumbline/) | [Open](https://satish-blip.github.io/Efficiency-Organisation_Projects/plumbline/dist/) · [Download offline HTML](https://satish-blip.github.io/Efficiency-Organisation_Projects/plumbline/download/plumbline-standalone.html) | Scores expert judgement on questions with known answers, pools it, blends it with loss experience and prices a high-excess layer, showing how much of the price is judgement; practice questions, decision ledger, live-formula Excel and audit trail. It has five design themes | Preact, TypeScript, esbuild |
| Near Miss | [`near-miss/`](near-miss/) | [Open](https://satish-blip.github.io/Efficiency-Organisation_Projects/near-miss/dist/) · [Download offline HTML](https://satish-blip.github.io/Efficiency-Organisation_Projects/near-miss/download/near-miss-standalone.html) | Moves real hurricanes since 1900 by as much as forecasts are typically wrong and shows what a property schedule and layer nearly lost; finds the nearest version that pays, compares the burn as it happened with the rewound burn, live-formula Excel and audit trail. Wind only, not a technical price. It has five design themes | Preact, TypeScript, esbuild |
| Level Pitch | [`level-pitch/`](level-pitch/) | [Open](https://satish-blip.github.io/Efficiency-Organisation_Projects/level-pitch/dist/) · [Download offline HTML](https://satish-blip.github.io/Efficiency-Organisation_Projects/level-pitch/download/level-pitch-standalone.html) | Compares two cricketers from different eras by on-levelling every innings to a chosen year, the way premiums are brought to current rates. 11,857 men's internationals from 1877 to December 2026, with every assumption switchable, error bars, a stress test, all-time tables and live-formula Excel. It has its own look, in day and night | Preact, TypeScript, esbuild |

## Adding a new tool

1. Create a folder at the repository root named after the tool in `kebab-case`.
2. Give it a `README.md` covering purpose, setup and configuration, and put design notes in a `docs/` folder.
3. Keep the tool self-contained (its own dependencies, Dockerfiles and tests).
4. If it can run in the browser, put a static entry page in the folder (for example `<tool>/web/index.html`);
   GitHub Pages serves it as soon as it is on `main`.
5. Give it the design-theme picker and the Minimalistic Mode toggle (see `shared/design-themes/` and `shared/minimal-mode/`).
6. Add a row to the table above and a card to the landing page [`index.html`](index.html).

## Licence

Released under the [MIT License](LICENSE) unless a tool's folder states otherwise.
