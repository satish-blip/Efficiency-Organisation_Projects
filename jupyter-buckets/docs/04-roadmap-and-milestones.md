# 04 — Roadmap & Milestones

## Step 1 — Ultra-Minimalist MVP *(Current Milestone)*
Goal: Working, tested, zero-Node-build Jupyter Server extension + live Buckets UI + living docs + self-hostable Docker setup.

- [x] Living plan & guardrails documentation (`docs/01`–`05`)
- [x] Pure-Python `ast` bucket parser (`jupyter_buckets/parser.py`) + CLI
- [x] Jupyter Server extension (`jupyter_buckets/server_extension.py`) with path-traversal protection
- [x] Zero-build live Buckets UI (`/jupyter-buckets/`) with auto-refresh, search, warnings, scoped trace, and copyable clean snippets
- [x] Realistic `examples/messy_demo.ipynb` covering all edge cases
- [x] Automated `pytest` suite for parser & server handlers
- [x] `Dockerfile` & `docker-compose.yml` for self-hosting
- [x] GitHub Pages project hub & lightweight in-browser preview (`index.html`)

**Verification:**
```bash
python3 -m pytest tests -v
python3 -m jupyter_buckets.parser examples/messy_demo.ipynb --summary
```

---

## Step 2 — Lightweight Split-View Studio UI (UI Phases A + B) *(Complete)*
Goal: Deliver a native-feeling, zero-Node.js Split-View Studio right inside `/jupyter-buckets/` (Live Buckets Sidebar + embedded Notebook 7).

- [x] Zero-Node Split-View Studio (`/jupyter-buckets/` embeds live same-origin Notebook 7 alongside Buckets Sidebar)
- [x] Click any bucket item to scroll & flash the exact cell inside the live Notebook 7 pane
- [x] **Focus Mode** toggle (visually collapses pure-setup cells without touching code)
- [x] Opt-in **"Tidy Imports"** modal with diff preview (skips unsafe-to-hoist imports) + automatic `.buckets-bak` **1-click Undo**
- [x] **Live Constant Controls** for literal `UPPER_CASE` constants in the Declarations tab
- [x] **Scoped Lineage Margin Rails** (blue upstream / green downstream highlights on live Notebook 7 cells)
- [x] **Install Package UI Box** + Starter Pack chips + **"+ Visual Block"** inserter (Load CSV/Excel, Buckaroo, PyGWalker, Recipes)

---

## Step 3 — Optional Phase C Enhancements (Flow Map, Error Hints & Turnkey Docker)
Goal: Add optional visual power-ups while keeping the core lightweight.

- [ ] Grouped Pipeline Flow Map (grouped by Markdown `#` headings + single-symbol filter)
- [ ] Minimal error banner for top 5 beginner errors (`ModuleNotFoundError`, `NameError`, `KeyError`, `FileNotFoundError`, `SyntaxError`)
- [ ] Masked `.env` Secrets Drawer
- [ ] Turnkey Docker image with **Buckaroo** + **PyGWalker** enabled out of the box
