# 01 — Vision & Critical-Analysis Guardrails

## Target User
A **basic-to-intermediate Python data science user** who wants a cleaner, more UI-driven Jupyter experience—being able to immediately see what packages, imports, and declarations exist in a notebook without scrolling through 30 messy cells—while keeping 100% standard `.ipynb` compatibility and low maintenance overhead.

---

## Open-Source Landscape Reality Check

Before building, we evaluated existing open-source tools:

| Tool | What It Solves Well | Gap Relative to Jupyter Buckets |
| :--- | :--- | :--- |
| **marimo** | Reactive DAG execution, `uv` package panel, PEP 723 metadata, pure `.py` files | Leaves `import`/`def` in whichever cell you typed them; strict DAG forbids common `df = df.dropna()` reassignments; drops `.ipynb`. |
| **JupyterLab + Extensions** | Standard `.ipynb`, huge ecosystem, built-in ToC & Debugger/Variables | No unified Installs / Imports / Declarations bucket index. |
| **Polynote** | Manual top dependency config panel, polyglot Spark/Scala+Python | Manual config only; does not scan cells for scattered installs/imports/defs. |
| **Zero-True** | Top-to-bottom reactive Python + SQL apps | App-focused; no bucket organization. |
| **Pluto.jl** | Auto-manages packages from `using`/`import` anywhere | Julia-only; does not bucket imports or declarations. |

**Conclusion:** No open-source Python tool provides a lightweight, non-destructive Buckets layer on top of standard Jupyter.

---

## The 5 Non-Negotiable Guardrails (From Critical Analysis)

These guardrails exist to prevent scope creep, fragile magic, and maintenance traps:

### 1. Build *On Top* of Jupyter Notebook 7 / JupyterLab 4 — Never Rebuild an IDE
Rebuilding a custom notebook frontend means re-implementing MIME renderers (Plotly, Matplotlib, ipywidgets, LaTeX, `tqdm` progress bars), undo stacks, large-output virtualization, terminals, and auth. Jupyter Notebook 7 shares JupyterLab 4's exact extension architecture while keeping a cleaner, single-document UI. We build as a Jupyter Server + Lab/NB7 extension.

### 2. Buckets Are Non-Destructive Read-Only Indexes by Default
Silently moving code out of cells when a user hits Run is disorienting (*"Where did my code go?"*) and breaks order-sensitive Python:
- `sys.path.append("../src")` before `import local_mod`
- `os.environ["CUDA_VISIBLE_DEVICES"] = "0"` before `import torch`
- `matplotlib.use("Agg")` before `import matplotlib.pyplot`
- `try: import cupy except ImportError: ...`

Therefore:
- **Default:** Live read-only bucket view + copyable clean snippets.
- **Future Step 2:** Explicit, user-clicked **"Tidy / Consolidate"** action that previews changes, skips unsafe-to-hoist imports automatically, and supports undo.

### 3. Scoped Lineage — Never a Giant Full-Notebook Static AST Hairball
Static AST analysis in Python cannot reliably track in-place mutations (`df.dropna(inplace=True)`, `df["x"] = ...`, `model.fit(X, y)`), and a 30-cell notebook touching `df` turns a full-canvas graph into an unreadable spiderweb.
- **Instead:** Provide **Scoped Trace** (pick a symbol or cell → see which cells define/use it) with an explicit, honest caveat whenever in-place mutations are detected.

### 4. Reuse Proven Open-Source Visual Data Tools Instead of Rebuilding Them
Do not build a custom spreadsheet transformer or chart builder from scratch. In Step 3, bundle proven open-source Jupyter tools:
- **Buckaroo** — Instant column histograms, missing-value stats, and low-code Pandas transforms that emit Python.
- **PyGWalker** — Tableau-style drag-and-drop chart builder inside Jupyter output cells.
- **`uv`** — Sub-second package installs.
- **Notebook 7 native ToC + Variable Inspector** — Already built in.

### 5. No Automatic RAM-Killing DataFrame Snapshots
Never automatically copy DataFrames in memory before every cell execution ("time machine"). On 500 MB–2 GB datasets, that quickly crashes the kernel with Out-Of-Memory errors.
