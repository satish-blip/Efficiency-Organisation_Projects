# Jupyter Buckets — Living Plan & Reference Docs

This folder is the **single source of truth** for the project's vision, non-negotiable guardrails, architecture, parsing specification, and roadmap. Both humans and AI agents should start here before making changes.

---

## Document Map

| File | Purpose |
| :--- | :--- |
| [`01-vision-and-guardrails.md`](01-vision-and-guardrails.md) | Target user, open-source landscape reality check, and the **5 Critical-Analysis Guardrails** (what we refuse to over-engineer). |
| [`02-architecture.md`](02-architecture.md) | Layered architecture on top of Jupyter Server / Notebook 7 / JupyterLab 4 and how Step 1 evolves cleanly into Steps 2 & 3. |
| [`03-buckets-spec.md`](03-buckets-spec.md) | Exact parsing rules for Installs, Imports, Declarations, and Scoped Lineage, Python edge cases, and JSON API schema. |
| [`04-roadmap-and-milestones.md`](04-roadmap-and-milestones.md) | Step-by-step milestone checklist, acceptance criteria, and verification commands. |
| [`05-self-hosting-and-ecosystem.md`](05-self-hosting-and-ecosystem.md) | Local vs. Docker self-hosting, reusing Buckaroo / PyGWalker / `uv`, and `.ipynb` portability. |
| [`06-ui-master-plan.md`](06-ui-master-plan.md) | **UI Master Plan:** Zero-Node Split-View Studio architecture (Live Sidebar + Notebook 7, Focus Mode, Previewed Tidy + Undo, Constant Controls, Visual Block Inserter) and Phase C roadmap. |

---

## Agent Quick-Start Context (High-Efficiency Reference)

- **Core Principle:** Build *on top of* Jupyter Notebook 7 / JupyterLab 4. Reuse 85% of the ecosystem; build only the 15% that doesn't exist cleanly (the Buckets layer).
- **Non-Destructive Default:** Never silently move or delete user code on cell run. Buckets are a live read-only index first; any code consolidation must be explicit, previewed, and undoable.
- **Active Milestone:** **Step 1 (Ultra-Minimalist MVP)** is implemented and verified. Next milestone is **Step 2** (native JupyterLab 4 / NB7 sidebar plugin calling the existing `/jupyter-buckets/api/analyze-cells` endpoint).
- **Key Files:**
  - `jupyter_buckets/parser.py` — Pure stdlib `ast` + regex bucket engine & CLI.
  - `jupyter_buckets/server_extension.py` — Jupyter Server Tornado handlers (`/jupyter-buckets/`, `/api/notebooks`, `/api/analyze`, `/api/analyze-cells`).
  - `jupyter_buckets/static/index.html` — Zero-build live Buckets UI served by Jupyter Server.
  - `examples/messy_demo.ipynb` — Realistic test notebook covering all edge cases.
  - `tests/test_parser.py` & `tests/test_server_extension.py` — Automated `pytest` suite.
- **Verify Command:**
  ```bash
  python3 -m pytest tests -v
  ```
