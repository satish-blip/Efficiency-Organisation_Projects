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

## Step 2 — Native Sidebar Plugin, Opt-In Tidy & Beginner Hints *(Next)*
Goal: Bring Buckets directly inside the Jupyter Notebook 7 / JupyterLab 4 left sidebar.

- [ ] Thin TypeScript JupyterLab 4 / NB7 sidebar extension calling `POST /jupyter-buckets/api/analyze-cells`
- [ ] Click any bucket item to scroll & focus the exact cell in the active notebook
- [ ] Opt-in **"Tidy Imports & Installs"** modal with diff preview (skips unsafe-to-hoist imports automatically, supports undo)
- [ ] Cell-margin upstream/downstream highlight when tracing a variable or cell
- [ ] Minimal error banner for top 4 beginner errors (`ModuleNotFoundError`, `NameError`, `KeyError`, `FileNotFoundError`) while keeping the real traceback visible underneath

---

## Step 3 — Self-Hosted Low-Code DS Bundle
Goal: Make everyday data exploration UI-first by bundling proven open-source Jupyter tools.

- [ ] Enable **Buckaroo** (instant column histograms + low-code Pandas transforms) in Docker image
- [ ] Enable **PyGWalker** (Tableau-style drag-and-drop charting) in Docker image
- [ ] Add compact beginner toolbar buttons: *Load CSV/Excel*, *Explore Table (Buckaroo)*, *Build Chart (PyGWalker)*
- [ ] Add `uv pip install` UI box inside the Installs bucket tab
