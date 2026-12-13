"""Safe, opt-in notebook Studio actions for Jupyter Buckets.

All notebook-modifying operations:
  1. Validate inputs strictly (no command injection or code injection).
  2. Write a .buckets-bak backup before mutating any .ipynb file.
  3. Validate the resulting notebook with nbformat.validate() before saving.
"""

from __future__ import annotations

import ast
import re
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any

import nbformat

from .parser import (
    UPPER_CONST_RE,
    _detect_hazard_reason,
    _sanitize_cell_for_ast,
    analyze_notebook_file,
)

CONSOLIDATED_HEADER = "# [Jupyter Buckets] Consolidated Imports"
PEP508_PKG_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._\-\[\],<>=!~]*$")
VAR_NAME_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
DATA_FILE_EXTS = {".csv", ".xlsx", ".xls", ".parquet", ".json"}
SKIP_DIRS = {".ipynb_checkpoints", ".git", "node_modules", ".venv", "__pycache__"}


def _backup_path(nb_path: Path) -> Path:
    return nb_path.with_name(nb_path.name + ".buckets-bak")


def has_backup(nb_path: Path) -> bool:
    return _backup_path(nb_path).exists()


def _save_backup_and_write(nb_path: Path, nb: nbformat.NotebookNode) -> None:
    nbformat.validate(nb)
    shutil.copy2(nb_path, _backup_path(nb_path))
    nbformat.write(nb, nb_path)


def list_data_files(root_dir: Path) -> list[str]:
    """List tabular/data files under root_dir for the Visual Data Loader picker."""
    root_resolved = root_dir.resolve()
    files: list[str] = []
    for path in root_resolved.rglob("*"):
        if not path.is_file() or path.suffix.lower() not in DATA_FILE_EXTS:
            continue
        if any(part in SKIP_DIRS or part.startswith(".") for part in path.relative_to(root_resolved).parts):
            continue
        files.append(path.relative_to(root_resolved).as_posix())
    files.sort()
    return files[:200]


def preview_and_tidy_imports(nb_path: Path, apply: bool = False) -> dict[str, Any]:
    """Preview (or apply) consolidating safe top-level imports into Cell #1."""
    analysis = analyze_notebook_file(nb_path)
    safe_imports = [
        i for i in analysis["imports"] if not i["unsafe_to_hoist"] and i["scope"] == "top_level"
    ]
    skipped_imports = [i for i in analysis["imports"] if i["unsafe_to_hoist"]]
    affected_cells = sorted({i["cell_index"] for i in safe_imports})
    consolidated_text = analysis["consolidated_imports"]

    nb = nbformat.read(nb_path, as_version=4)
    first_src = "".join(nb.cells[0].source) if nb.cells else ""
    already_tidy = (
        bool(safe_imports)
        and affected_cells == [1]
        and first_src.startswith(CONSOLIDATED_HEADER)
        and not any(i["duplicate"] for i in safe_imports)
    )

    result: dict[str, Any] = {
        "applied": False,
        "already_tidy": already_tidy,
        "moved_count": len(safe_imports),
        "skipped_count": len(skipped_imports),
        "affected_cells": affected_cells,
        "consolidated_imports": consolidated_text,
        "has_backup": has_backup(nb_path),
    }

    if not apply or not safe_imports or already_tidy:
        return result

    # Remove safe top-level import lines from each affected code cell
    new_cells = []
    for idx, cell in enumerate(nb.cells, start=1):
        if cell.cell_type != "code":
            new_cells.append(cell)
            continue
        raw_src = "".join(cell.source) if isinstance(cell.source, list) else str(cell.source)
        if idx == 1 and raw_src.startswith(CONSOLIDATED_HEADER):
            # Will be replaced with the fresh consolidated cell at the top
            continue

        sanitized, skipped_reason = _sanitize_cell_for_ast(raw_src)
        if skipped_reason is not None or sanitized is None:
            new_cells.append(cell)
            continue
        try:
            tree = ast.parse(sanitized)
        except SyntaxError:
            new_cells.append(cell)
            continue

        remove_lines: set[int] = set()
        saw_hazard = False
        for stmt in tree.body:
            if not isinstance(stmt, (ast.Import, ast.ImportFrom)):
                if _detect_hazard_reason(stmt):
                    saw_hazard = True
                continue
            if not saw_hazard:
                end_ln = getattr(stmt, "end_lineno", stmt.lineno) or stmt.lineno
                for ln in range(stmt.lineno, end_ln + 1):
                    remove_lines.add(ln)

        if not remove_lines:
            new_cells.append(cell)
            continue

        orig_lines = raw_src.splitlines()
        kept = [ln for i_ln, ln in enumerate(orig_lines, start=1) if i_ln not in remove_lines]
        cleaned = "\n".join(kept).strip()
        if cleaned:
            cell.source = cleaned
            new_cells.append(cell)
        # If the cell ONLY contained those moved imports, drop the now-empty cell

    top_cell = nbformat.v4.new_code_cell(
        source=f"{CONSOLIDATED_HEADER}\n{consolidated_text}".rstrip()
    )
    nb.cells = [top_cell, *new_cells]
    _save_backup_and_write(nb_path, nb)

    result["applied"] = True
    result["has_backup"] = True
    return result


def undo_last_tidy(nb_path: Path) -> dict[str, Any]:
    """Restore the most recent .buckets-bak backup for nb_path."""
    bak = _backup_path(nb_path)
    if not bak.exists():
        raise FileNotFoundError("No backup available to undo.")
    shutil.copy2(bak, nb_path)
    bak.unlink()
    return {"restored": True, "has_backup": False}


def update_constant(nb_path: Path, cell_index: int, name: str, new_value: str) -> dict[str, Any]:
    """Safely update a literal UPPER_CASE constant in a specific 1-based cell."""
    if not UPPER_CONST_RE.match(name):
        raise ValueError(f"Invalid constant name: {name}")

    try:
        parsed_val = ast.literal_eval(new_value)
    except Exception as exc:
        raise ValueError(f"Value must be a safe Python literal (number, bool, string, None): {exc}") from exc

    if not isinstance(parsed_val, (int, float, bool, str, type(None))):
        raise ValueError("Only number, boolean, string, or None literals are supported.")

    nb = nbformat.read(nb_path, as_version=4)
    if cell_index < 1 or cell_index > len(nb.cells):
        raise ValueError(f"Cell #{cell_index} out of range.")

    cell = nb.cells[cell_index - 1]
    if cell.cell_type != "code":
        raise ValueError(f"Cell #{cell_index} is not a code cell.")

    raw_src = "".join(cell.source) if isinstance(cell.source, list) else str(cell.source)
    sanitized, skipped_reason = _sanitize_cell_for_ast(raw_src)
    if skipped_reason or sanitized is None:
        raise ValueError("Cannot update constant in a non-Python cell.")

    tree = ast.parse(sanitized)
    target_line: int | None = None
    target_end: int | None = None
    ann_prefix = ""
    for stmt in tree.body:
        if isinstance(stmt, ast.Assign):
            for t in stmt.targets:
                if isinstance(t, ast.Name) and t.id == name:
                    target_line = stmt.lineno
                    target_end = getattr(stmt, "end_lineno", stmt.lineno)
                    break
        elif isinstance(stmt, ast.AnnAssign) and isinstance(stmt.target, ast.Name) and stmt.target.id == name:
            target_line = stmt.lineno
            target_end = getattr(stmt, "end_lineno", stmt.lineno)
            ann_prefix = f": {ast.unparse(stmt.annotation)}"
        if target_line is not None:
            break

    if target_line is None or target_end is None:
        raise ValueError(f"Constant '{name}' not found in cell #{cell_index}.")

    lines = raw_src.splitlines()
    indent = lines[target_line - 1][: len(lines[target_line - 1]) - len(lines[target_line - 1].lstrip())]
    replacement = f"{indent}{name}{ann_prefix} = {repr(parsed_val)}"
    new_lines = lines[: target_line - 1] + [replacement] + lines[target_end:]
    cell.source = "\n".join(new_lines)

    _save_backup_and_write(nb_path, nb)
    return {
        "updated": True,
        "name": name,
        "value": parsed_val,
        "cell_index": cell_index,
        "has_backup": True,
    }


def insert_visual_block(nb_path: Path, block_kind: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
    """Append a clean, idiomatic starter Python block to the notebook."""
    params = params or {}
    var_name = str(params.get("var_name", "df")).strip() or "df"
    if not VAR_NAME_RE.match(var_name):
        raise ValueError(f"Invalid Python variable name: {var_name}")

    if block_kind == "load_file":
        file_path = str(params.get("file_path", "data.csv")).strip()
        if not file_path or any(ch in file_path for ch in ("\n", "\r", '"', "'")):
            raise ValueError("Invalid file path.")
        ext = Path(file_path).suffix.lower()
        if ext in {".xlsx", ".xls"}:
            loader = f'{var_name} = pd.read_excel("{file_path}")'
        elif ext == ".parquet":
            loader = f'{var_name} = pd.read_parquet("{file_path}")'
        elif ext == ".json":
            loader = f'{var_name} = pd.read_json("{file_path}")'
        else:
            loader = f'{var_name} = pd.read_csv("{file_path}")'
        code = (
            f"# [Visual Block] Load {file_path}\n"
            f"import pandas as pd\n\n"
            f"{loader}\n"
            f'print(f"Loaded {{{var_name}.shape[0]:,}} rows x {{{var_name}.shape[1]}} columns")\n'
            f"{var_name}.head()"
        )
    elif block_kind == "explore_table":
        code = (
            f"# [Visual Block] Explore Table ({var_name})\n"
            f"try:\n"
            f"    import buckaroo  # interactive histograms & low-code cleaning\n"
            f"    display({var_name})\n"
            f"except ImportError:\n"
            f'    print("Tip: install buckaroo for interactive histograms (Installs tab -> Table Explorer)")\n'
            f"    display({var_name}.describe(include='all').T)\n"
            f"    display({var_name}.head(10))"
        )
    elif block_kind == "build_chart":
        code = (
            f"# [Visual Block] Drag-and-Drop Chart Builder ({var_name})\n"
            f"import pygwalker as pyg\n\n"
            f"pyg.walk({var_name})"
        )
    elif block_kind == "recipe_missing":
        code = (
            f"# [Recipe] Missing Values & Duplicates Check\n"
            f"missing = {var_name}.isna().sum()\n"
            f"print('Duplicate rows:', int({var_name}.duplicated().sum()))\n"
            f"missing[missing > 0].sort_values(ascending=False)"
        )
    elif block_kind == "recipe_groupby":
        code = (
            f"# [Recipe] GroupBy & Summary\n"
            f"group_col = {var_name}.select_dtypes(exclude='number').columns[0]\n"
            f"num_col = {var_name}.select_dtypes(include='number').columns[0]\n"
            f"{var_name}.groupby(group_col, dropna=False)[num_col].agg(['count', 'mean', 'sum']).sort_values('sum', ascending=False)"
        )
    elif block_kind == "recipe_ml_split":
        code = (
            f"# [Recipe] Train / Test Split\n"
            f"from sklearn.model_selection import train_test_split\n\n"
            f"TARGET_COL = {var_name}.columns[-1]\n"
            f"X = {var_name}.drop(columns=[TARGET_COL])\n"
            f"y = {var_name}[TARGET_COL]\n"
            f"X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)\n"
            f'print(f"Train: {{X_train.shape}}, Test: {{X_test.shape}}")'
        )
    else:
        raise ValueError(f"Unknown block kind: {block_kind}")

    nb = nbformat.read(nb_path, as_version=4)
    nb.cells.append(nbformat.v4.new_code_cell(source=code))
    _save_backup_and_write(nb_path, nb)
    return {
        "inserted": True,
        "kind": block_kind,
        "cell_index": len(nb.cells),
        "has_backup": True,
    }


def validate_package_specs(packages: list[str]) -> list[str]:
    """Validate PEP 508 package specs strictly (no shell metacharacters)."""
    if not isinstance(packages, list) or not packages:
        raise ValueError("Provide at least one package name.")
    if len(packages) > 10:
        raise ValueError("At most 10 packages can be installed in one request.")
    cleaned: list[str] = []
    for raw in packages:
        pkg = str(raw).strip()
        if not pkg or not PEP508_PKG_RE.match(pkg):
            raise ValueError(f"Invalid package specification: {raw!r}")
        cleaned.append(pkg)
    return cleaned


def install_packages(packages: list[str]) -> dict[str, Any]:
    """Install validated Python packages using uv (if available) or pip with shell=False."""
    cleaned = validate_package_specs(packages)
    uv_bin = shutil.which("uv")
    if uv_bin:
        tool = "uv"
        cmd = [uv_bin, "pip", "install", *cleaned]
    else:
        tool = "pip"
        cmd = [sys.executable, "-m", "pip", "install", *cleaned]

    proc = subprocess.run(
        cmd,
        shell=False,
        capture_output=True,
        text=True,
        timeout=120,
        check=False,
    )
    return {
        "ok": proc.returncode == 0,
        "tool": tool,
        "packages": cleaned,
        "returncode": proc.returncode,
        "stdout": proc.stdout[-4000:],
        "stderr": proc.stderr[-4000:],
    }
