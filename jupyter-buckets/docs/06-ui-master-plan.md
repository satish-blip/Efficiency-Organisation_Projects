# 06 — UI Master Plan: Jupyter Buckets Studio

## Goal
Turn **Jupyter Buckets** from a read-only companion tab or inline cell output into a **lightweight, UI-first studio built directly on top of Jupyter Notebook 7 and JupyterLab 4**—designed for basic-to-intermediate Python users who want visual clarity without sacrificing standard `.ipynb` portability.

---

## Key Architectural Decision: Zero-Node Same-Origin Split-View Studio

Jupyter Server 2.x ships with `Content-Security-Policy: frame-ancestors 'self'` by default. Because `/jupyter-buckets/` is served from the **exact same origin** as `/notebooks/<path>`, we can embed real, live **Jupyter Notebook 7** directly beside our **Live Buckets Sidebar** in a single browser tab—with:
- **0 MB `node_modules`** and **zero Webpack / TypeScript build step**
- **Zero JupyterLab major-version plugin breakage**
- **1-command install** (`pip install -e . && jupyter notebook`)
- **Full same-origin DOM integration** for click-to-scroll, Focus Mode (folding pure-setup cells visually), and Scoped Trace margin rails!

*(A thin native JupyterLab 4 TypeScript sidebar plugin remains an optional Phase C enhancement if a user prefers `/lab` over `/jupyter-buckets/`, calling the exact same REST API.)*

---

## The 5 UI Surfaces

### 1. Live Left Buckets Sidebar (Split-View Drawer)
- **📦 Installs Tab:** Detected `!pip`/`%pip`/`!uv` commands + **Install Package UI box** (strictly validated PEP 508 specs run via `uv` or `pip` with `shell=False`) + 1-click **Starter Pack** chips (*Data Basics*, *Visual Charts*, *Table Explorer*, *ML Starter*) + Copy `requirements.txt`.
- **📥 Imports Tab:** Grouped (`stdlib`, `third_party`, `local`) with hygiene pills (`duplicate`, `unused`, `alias conflict`, `in-place`). Clicking any item **scrolls & flashes that cell** in the live Notebook 7 pane.
- **🧱 Declarations Tab:** Cards for `def`, `class`, and `UPPER_CASE` constants with docstrings, usage counts, and `shadowed` badges. **Literal constants** (`int`, `float`, `bool`, `str`) render **live inline controls** (number input / toggle / text input + Apply) to tune parameters without editing code.
- **🔍 Scoped Trace Tab:** Select any symbol to see defining & referencing cells and light up **blue (upstream)** and **green (downstream)** margin rails directly on the live Notebook 7 cells, with honest in-place mutation caveats.

### 2. Focus Mode & Cell-Margin Visual Cues
- **👁 Focus Mode (Hide Setup):** Single toolbar toggle visually collapses pure-setup cells (cells containing only installs/imports) inside the live Notebook 7 pane into compact visual chips—100% reversible CSS, never deletes code.

### 3. Safe Previewed "Tidy Imports" + 1-Click Undo
- **✨ Tidy Imports:** Opens a preview modal (`apply: false`) showing which safe top-level imports will consolidate into Cell #1 and which conditional/`sys.path` imports stay untouched.
- Applying (`apply: true`) always saves a `.ipynb.buckets-bak` snapshot first and validates with `nbformat.validate()` before writing. **↩ Undo Tidy** restores the exact prior file in 1 click.

### 4. "+ Visual Block" Beginner Inserter
- Appends clean, idiomatic Python cells via UI controls:
  - **📂 Load CSV/Excel/Parquet** (populated from workspace data files via `/api/data-files`)
  - **🧹 Explore Table** (Buckaroo with graceful fallback to `.info()` + `.head()`)
  - **📈 Build Chart** (PyGWalker drag-and-drop chart builder)
  - **🧩 Starter Recipes** (*Missing Values Check*, *GroupBy Summary*, *Train/Test Split*)

### 5. Future Phase C — Grouped Flow Map & Top-5 Error Helper Strip
- **Grouped Pipeline Flow Map** (grouped by Markdown `#` headings + single-symbol filter, never a 30-cell spiderweb).
- **Top-5 Plain-English Error Helper** (`ModuleNotFoundError`, `NameError`, `KeyError`, `FileNotFoundError`, `SyntaxError`) rendered above the raw traceback.
- **`.env` Secrets Drawer** for masked API keys/DB URLs.

---

## Security & Safety Boundaries
- **No path traversal:** Every notebook read/write validates `Path.resolve().is_relative_to(root_dir.resolve())`.
- **No command injection:** `/api/install` validates every package against `^[A-Za-z0-9][A-Za-z0-9._\-\[\],<>=!~]*$` and runs `subprocess.run(..., shell=False)`.
- **No code injection on constant edits:** `/api/update-constant` validates values via `ast.literal_eval()` (only `int`, `float`, `bool`, `str`, `None`).
- **XSRF protection:** All `POST` requests from the Studio UI include `X-XSRFToken` from `_xsrf` cookie.
