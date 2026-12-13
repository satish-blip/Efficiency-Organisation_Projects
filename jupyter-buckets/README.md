# Jupyter Buckets

An ultra-minimalist, non-destructive **Buckets** layer built **on top of Jupyter Notebook 7 and JupyterLab 4**.

It automatically organizes scattered `!pip install` / `%pip install` commands, `import` statements, and `def` / `class` / `UPPER_CASE` declarations from anywhere in your `.ipynb` notebook into clean, searchable buckets—without breaking Python execution order or locking you out of standard Jupyter.

- **Live Project Hub & Browser Preview:** [Launch on GitHub Pages](https://satish-blip.github.io/Efficiency-Organisation_Projects/jupyter-buckets/)
- **Living Plan & Architecture Docs:** [`docs/README.md`](docs/README.md)

---

## Why This Exists

Data science notebooks get messy fast: `!pip install` ends up in Cell 14, `import seaborn as sns` in Cell 19, and helper functions get redefined in Cell 27.

Instead of building a brand-new notebook IDE from scratch, **Jupyter Buckets** runs directly inside your existing **Jupyter Notebook 7 / JupyterLab 4** server:
- **📦 Installs Bucket** — Finds every `!pip`, `%pip`, `!uv`, and `%conda` install across all cells and generates a clean `requirements.txt`.
- **📥 Imports Bucket** — Groups all imports into Standard Library / Third-Party / Local, flags duplicates, unused imports, alias conflicts, and unsafe-to-hoist ordering hazards (`sys.path`, `os.environ`, `try/except`).
- **🧱 Declarations Bucket** — Lists every `def`, `async def`, `class`, and `UPPER_CASE` constant with signatures, docstrings, reference counts, and shadowed-name warnings.
- **🔍 Scoped Trace** — Pick any symbol or cell to see which cells define or use it (with honest caveats when in-place mutations like `.fit()` or `df[col] = ...` are detected).

---

## Quick Start (Local — Existing Jupyter Notebook 7 / JupyterLab 4)

Requires **Python 3.10+** and `jupyter_server` (`notebook>=7` or `jupyterlab>=4`). Zero Node.js build step required for Step 1.

```bash
cd jupyter-buckets
pip install --no-build-isolation --no-deps -e .
jupyter server extension enable jupyter_buckets
jupyter notebook
```

Once Jupyter starts, open **`http://localhost:8888/jupyter-buckets/`** in a browser tab alongside your notebook. Select any `.ipynb` file (or try `examples/messy_demo.ipynb`) and toggle **Auto-Refresh** to watch your buckets update live as you save.

### Examples

- **[`examples/studio-ui-demo.html`](examples/studio-ui-demo.html)** ([Launch Live Interactive UI Demo](https://satish-blip.github.io/Efficiency-Organisation_Projects/jupyter-buckets/examples/studio-ui-demo.html)) — Interactive Split-View Studio UI demo right in your browser (Focus Mode, Previewed Tidy Imports + Undo, Live Constant Controls, Scoped Trace margin rails, and `+ Visual Block` inserter).
- **[`examples/buckets_walkthrough.ipynb`](examples/buckets_walkthrough.ipynb)** — Fully executed walkthrough notebook with saved outputs showing `jupyter_buckets.show(...)` inline tables, hygiene warnings, consolidated imports, and Scoped Trace.
- **[`examples/messy_demo.ipynb`](examples/messy_demo.ipynb)** — Compact messy-notebook fixture with scattered `!pip` / `%pip` installs, duplicates, unused imports, and shadowed definitions.
- **[`examples/sample_sales.csv`](examples/sample_sales.csv)** — Sample dataset automatically discovered by `+ Visual Block → Load File`.

### Quick CLI Check (No Server Needed)

```bash
python3 -m jupyter_buckets.parser examples/messy_demo.ipynb --summary
```

---

## Quick Start (Self-Hosted with Docker)

```bash
cd jupyter-buckets
docker compose up --build
```

Then open `http://localhost:8888/jupyter-buckets/` (Buckets UI) or `http://localhost:8888/tree` (Jupyter Notebook 7). Notebooks in `./notebooks` persist on disk as 100% standard `.ipynb` files.

---

## Project Status

| Step | Scope | Status |
| :--- | :--- | :--- |
| **Step 1** | Ultra-minimalist pure-Python `ast` parser, Jupyter Server extension, inline `jupyter_buckets.show()`, CLI, executed walkthrough notebook, tests, Docker setup, living docs | **Complete** |
| **Step 2** | **Zero-Node Split-View Studio UI** (`/jupyter-buckets/`): side-by-side live Notebook 7 + Buckets Sidebar, click-to-scroll, Focus Mode, previewed Tidy Imports + 1-click Undo, live Constant Controls, Install Package UI + Starter Packs, `+ Visual Block` inserter, Scoped Trace margin rails | **Complete** |
| **Step 3** | Optional Phase C enhancements: Grouped Pipeline Flow Map, Top-5 Error Helper Strip, `.env` Secrets Drawer, turnkey Buckaroo + PyGWalker Docker image | Planned |

See [`docs/04-roadmap-and-milestones.md`](docs/04-roadmap-and-milestones.md) for the full checklist.

---

## Running Tests

```bash
cd jupyter-buckets
python3 -m pytest tests -v
```
