# 02 — Technical Architecture

## Layered Evolution (Zero Throwaway Work)

```text
Step 1 (Built Now — Pure Python, Zero Node.js Build)
┌──────────────────────────────────────────────────────────────────────┐
│  Jupyter Server (Notebook 7 / JupyterLab 4)                          │
│  ├── Standard Jupyter UI (/tree, /notebooks/*, /lab)                 │
│  └── jupyter_buckets Server Extension (/jupyter-buckets/*)           │
│       ├── GET  /jupyter-buckets/                  -> Live Buckets UI │
│       ├── GET  /jupyter-buckets/api/notebooks     -> List .ipynb     │
│       ├── GET  /jupyter-buckets/api/analyze?path= -> Parse .ipynb    │
│       └── POST /jupyter-buckets/api/analyze-cells -> Parse live JSON │
│                    │                                                 │
│                    ▼                                                 │
│       jupyter_buckets/parser.py (Python stdlib ast + regex)          │
└──────────────────────────────────────────────────────────────────────┘

Step 2 (Thin Native Sidebar Plugin — Calls the Exact Same API)
  JupyterLab 4 / Notebook 7 Left Sidebar (TypeScript)
    └── Calls POST /jupyter-buckets/api/analyze-cells on cell edit/blur
    └── Click-to-scroll to cell + opt-in previewed Tidy + Top-4 Error Hints

Step 3 (Self-Hosted Low-Code DS Bundle)
  Docker Compose = Notebook 7 + jupyter_buckets + uv + Buckaroo + PyGWalker
```

---

## Why Step 1 Uses a Pure-Python Server Extension + Companion UI

1. **Zero Node.js / npm friction:** Installs with `pip install -e .` into any existing Python 3.10+ / Jupyter environment and works immediately.
2. **Real Jupyter Server Extension:** Not a separate toy server—it mounts directly inside `jupyter notebook` / `jupyter lab` behind Jupyter's own authentication and XSRF protection.
3. **Future-proof API contract:** `POST /jupyter-buckets/api/analyze-cells` already accepts raw cell arrays, so Step 2's native JupyterLab 4 / Notebook 7 sidebar plugin plugs directly into it without rewriting backend logic.

---

## Security & Safety Boundaries

- **Path Traversal Prevention:** `/jupyter-buckets/api/analyze?path=...` resolves the target path against `server_app.root_dir` using `Path.resolve().is_relative_to(root.resolve())` and rejects any escape attempt with HTTP `403`.
- **Read-Only in Step 1:** Step 1 never modifies `.ipynb` files on disk.
- **Jupyter Auth & XSRF:** All handlers inherit from `jupyter_server.base.handlers.JupyterHandler` / `APIHandler` with `@tornado.web.authenticated`.
