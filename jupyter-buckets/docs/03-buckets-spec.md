# 03 — Buckets Specification & Edge Cases

## Pre-AST Cell Sanitization

Jupyter cells frequently contain IPython syntax that Python's `ast.parse()` rejects:
- **Cell magics (`%%bash`, `%%html`, `%%sql`, etc.):** Treated as non-Python cells (skipped by AST; still scanned for install commands if applicable). Exceptions: `%%time`, `%%timeit`, `%%capture` — the first magic line is replaced with `pass` and the remaining Python body is parsed normally.
- **Line magics (`%matplotlib inline`, `%pip install ...`) and shell escapes (`!pip install ...`):** Replaced with indentation-preserving `pass` so line numbers and surrounding Python AST remain intact.
- **Help queries (`df.head?`, `??pd.merge`):** Replaced with `pass`.
- **Syntax errors:** Caught per-cell and reported in `parse_errors` without breaking analysis of the rest of the notebook.

---

## Bucket 1: Installs (`installs`)

Scans raw cell lines (before sanitization) for:
- `!pip install ...` / `%pip install ...`
- `!uv pip install ...` / `!uv add ...`
- `%conda install ...` / `!conda install ...` / `!mamba install ...`

For each match, extracts:
- `tool` (`pip`, `uv`, `conda`, `mamba`)
- `packages` (list of package specs, stripping harmless flags like `-q`, `--quiet`, `-U`, `--upgrade`, `-y`)
- `flags` (preserved special flags such as `-e`, `--index-url`, `--extra-index-url`, `-r`)
- `raw`, `cell_index` (1-based for display), `line`
- Generates a deduplicated `requirements_txt` string.

---

## Bucket 2: Imports (`imports`)

Parsed via `ast.Import` and `ast.ImportFrom`:
- **Classification (`category`):**
  - `local` — relative imports (`level > 0`)
  - `stdlib` — top-level module in `sys.stdlib_module_names`
  - `third_party` — everything else
- **Scope (`scope`):**
  - `top_level` — direct child of `tree.body`
  - `conditional` — inside `If`, `Try`, `With`, `For`, `While`
  - `local_scope` — inside `FunctionDef`, `AsyncFunctionDef`, `ClassDef`
- **Ordering Hazard Check (`unsafe_to_hoist`):**
  - Flags top-level imports if an earlier statement in the same cell touches `sys.path`, `os.environ`, `matplotlib.use`, or `warnings.filterwarnings`.
- **Hygiene Warnings:**
  - `duplicate` — same canonical import target appears in multiple cells.
  - `alias_conflict` — same `bound_name` (e.g., `t`) bound to two different modules across cells.
  - `unused` — `bound_name` is never loaded (`ast.Name(ctx=ast.Load())`) anywhere in the notebook.
- **Consolidated Output (`consolidated_imports`):**
  - Clean, sorted, deduplicated Python block containing only safe `top_level` imports, with comments listing any skipped conditional/hazard imports.

---

## Bucket 3: Declarations (`declarations`)

Extracts top-level definitions from `tree.body`:
- **Functions (`function` / `async_function`):** name, reconstructed signature (`def foo(a: int, b=1) -> str`), first line of docstring, `cell_index`, `line`.
- **Classes (`class`):** name, base classes, first line of docstring, `cell_index`, `line`.
- **Constants (`constant`):** module-level `Assign` or `AnnAssign` where target matches `^[A-Z][A-Z0-9_]{1,}$`, with truncated value preview (max 60 chars).
- **Hygiene & Usage:**
  - `shadowed` — `true` if the same name is declared in more than one cell.
  - `referenced_in_cells` — sorted list of other cell numbers referencing this name.

---

## Scoped Lineage (`cells_lineage`)

For each code cell:
- `cell_index` (1-based)
- `defines` — top-level names assigned, imported, or declared in the cell
- `uses` — names loaded in the cell (excluding names only defined earlier in the same cell)
- `has_inplace_mutation` — `true` if the cell contains `.fit(`, `inplace=True`, or subscript assignment (`df[...] = ...`)
- `inplace_examples` — short list of detected mutation targets so the UI can display an honest static-analysis caveat.

---

## JSON API Schema (`/jupyter-buckets/api/analyze` & `/api/analyze-cells`)

```json
{
  "notebook_path": "examples/messy_demo.ipynb",
  "summary": {
    "total_cells": 9,
    "code_cells": 8,
    "installs_count": 3,
    "imports_count": 7,
    "declarations_count": 5,
    "warnings_count": 4
  },
  "installs": [],
  "imports": [],
  "declarations": [],
  "cells_lineage": [],
  "warnings": [],
  "parse_errors": [],
  "consolidated_imports": "...",
  "requirements_txt": "..."
}
```
