# 05 — Self-Hosting & Ecosystem Integration

## Option A: Run Inside Your Existing Local Jupyter (Fastest)

```bash
cd jupyter-buckets
pip install --no-build-isolation --no-deps -e .
jupyter server extension enable jupyter_buckets
jupyter notebook
```

- Open your notebook as usual in **Jupyter Notebook 7** (`http://localhost:8888/tree`) or **JupyterLab 4** (`http://localhost:8888/lab`).
- Open **`http://localhost:8888/jupyter-buckets/`** in a side tab to view live Buckets.

---

## Option B: Self-Host with Docker Compose

```bash
cd jupyter-buckets
docker compose up --build
```

- Persists all `.ipynb` files in `./notebooks` on the host machine.
- Uses `uv` inside the container for fast package installs.
- To enable authentication on a shared server, set `JUPYTER_TOKEN` in `docker-compose.yml` or place behind a reverse proxy (Caddy / Nginx) with HTTPS.

---

## Plugging In Low-Code Visual Tools (Step 3 Ready)

Because this runs on standard Jupyter Notebook 7 / JupyterLab 4, you can add proven open-source visual data tools anytime without custom code:

```bash
pip install buckaroo pygwalker
```

- **Buckaroo:** `import buckaroo` — automatically renders DataFrames with inline histograms, missing-value percentages, and low-code cleaning commands that emit Python.
- **PyGWalker:** `import pygwalker as pyg; pyg.walk(df)` — opens a Tableau-style drag-and-drop chart builder right inside an output cell.

---

## Zero Lock-In Guarantee

Jupyter Buckets never invents a custom notebook file format. Every notebook remains a standard `.ipynb` file that opens and runs cleanly in vanilla Jupyter, VS Code, or Google Colab—even if you uninstall `jupyter-buckets`.
