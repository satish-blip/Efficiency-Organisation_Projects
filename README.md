# Efficiency-Organisation_Projects

Organisation & efficiency tools for everyday team work. Each tool lives in its own folder with its own
README, documentation and setup instructions.

**Live site:** https://satish-blip.github.io/Efficiency-Organisation_Projects/ (a landing page that links to the
browser version of every tool, deployed by [`.github/workflows/pages.yml`](.github/workflows/pages.yml) on each push to `main`).

## Tools

| Tool | Folder | What it does | Open in browser | Full stack |
|---|---|---|---|---|
| Team Management System | [`team-management-system/`](team-management-system/) | Team operating system: directory, org chart, projects, tasks, feedback, meeting notes, dashboards, Excel import/export, backups and an AI assistant | [Open](https://satish-blip.github.io/Efficiency-Organisation_Projects/team-management-system/web/) (single HTML page, data in your browser) | Next.js, FastAPI, PostgreSQL |

## Adding a new tool

1. Create a folder at the repository root named after the tool in `kebab-case`.
2. Give it a `README.md` covering purpose, setup and configuration, and put design notes in a `docs/` folder.
3. Keep the tool self-contained (its own dependencies, Dockerfiles and tests).
4. Optionally add a browser version as `<tool>/web/index.html` (static, no build step). The Pages workflow
   publishes every `*/web/` folder automatically.
5. Add a row to the table above and a card to the landing page [`index.html`](index.html).

## Licence

Released under the [MIT License](LICENSE) unless a tool's folder states otherwise.
