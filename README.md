# Efficiency-Organisation_Projects

Organisation & efficiency tools for everyday team work. Each tool lives in its own folder with its own
README, documentation and setup instructions.

## Tools

| Tool | Folder | Live App | What it does | Stack |
|---|---|---|---|---|
| Team Management System | [`team-management-system/`](team-management-system/) | — | Team operating system: directory, org chart, projects, tasks, feedback, meeting notes, dashboards, Excel import/export, backups and an AI assistant | Next.js, FastAPI, PostgreSQL |
| Learn SAS in 3 Hours | [`learn-sas-in-3-hours/`](learn-sas-in-3-hours/) | [Launch App](https://satish-blip.github.io/Efficiency-Organisation_Projects/learn-sas-in-3-hours/) · [A4 Cheat Sheet](https://satish-blip.github.io/Efficiency-Organisation_Projects/learn-sas-in-3-hours/cheatsheet.html) | Interactive 2–3 hour SAS data manipulation course with in-browser SAS engine, PDV & Join simulators, 10 insurance exercises, assessment, and 1-page A4 printable cheat sheet | Static HTML, CSS, JavaScript (GitHub Pages) |
| 5 Website Design Style Guides | [`design-style-guides/`](design-style-guides/) | [Launch Visual Gallery](https://satish-blip.github.io/Efficiency-Organisation_Projects/design-style-guides/) | Interactive visual representations of 5 brand design systems (Chrono Swiss, Marginalia Boardroom, Phosphor & Putty, Travertine & Moss, Specimen Lab 04) with live quirks, swatches & 390px preview | Static HTML, CSS, JavaScript (GitHub Pages) |
| Jupyter Buckets | [`jupyter-buckets/`](jupyter-buckets/) | [Project Hub & Preview](https://satish-blip.github.io/Efficiency-Organisation_Projects/jupyter-buckets/) | Non-destructive Installs, Imports, and Declarations buckets + Scoped Trace built on top of Jupyter Notebook 7 & JupyterLab 4 | Python (`ast`, Jupyter Server), HTML/JS, Docker |

## Adding a new tool

1. Create a folder at the repository root named after the tool in `kebab-case`.
2. Give it a `README.md` covering purpose, setup and configuration, and put design notes in a `docs/` folder.
3. Keep the tool self-contained (its own dependencies, Dockerfiles and tests).
4. Add a row to the table above.

## Licence

Released under the [MIT License](LICENSE) unless a tool's folder states otherwise.
