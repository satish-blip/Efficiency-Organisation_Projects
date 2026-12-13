"""Pure-Python AST & regex bucket analyzer for Jupyter notebooks.

Extracts:
  - Installs (!pip, %pip, !uv pip, !uv add, %conda, !mamba)
  - Imports (grouped stdlib / third-party / local, with hygiene & ordering-hazard checks)
  - Declarations (def, async def, class, UPPER_CASE constants, with shadowing & ref counts)
  - Scoped cell lineage (defines / uses + honest in-place mutation flags)
"""

from __future__ import annotations

import argparse
import ast
import json
import re
import shlex
import sys
from pathlib import Path
from typing import Any

STDLIB_MODULES: frozenset[str] = getattr(sys, "stdlib_module_names", frozenset())

INSTALL_RE = re.compile(
    r"^\s*(?:!|%)\s*(?P<cmd>(?:uv\s+pip\s+install|uv\s+add|pip3?\s+install|conda\s+install|mamba\s+install))\s+(?P<args>.+?)\s*$"
)
UPPER_CONST_RE = re.compile(r"^[A-Z][A-Z0-9_]{1,}$")
NON_PYTHON_CELL_MAGIC_RE = re.compile(r"^\s*%%([A-Za-z_][A-Za-z0-9_]*)")
PYTHON_BODY_CELL_MAGICS = {"time", "timeit", "capture"}

HARMLESS_INSTALL_FLAGS = {
    "-q", "--quiet", "-qq", "-U", "--upgrade", "-y", "--yes",
    "--no-cache-dir", "--user", "--break-system-packages",
}
FLAGS_WITH_VALUE = {
    "-i", "--index-url", "--extra-index-url", "-c", "--constraint",
    "-r", "--requirement", "-f", "--find-links", "-e", "--editable",
    "--channel", "-n", "--name", "--prefix",
}


def _sanitize_cell_for_ast(source: str) -> tuple[str | None, str | None]:
    """Sanitize IPython magics/shell escapes so Python's ast.parse can parse the cell.

    Returns (sanitized_source, skipped_reason). If skipped_reason is not None,
    the cell is non-Python (e.g. %%bash, %%sql) and should not be AST-parsed.
    """
    lines = source.splitlines()
    if not lines:
        return "", None

    first_non_empty = next((ln for ln in lines if ln.strip()), "")
    m_cell = NON_PYTHON_CELL_MAGIC_RE.match(first_non_empty)
    if m_cell:
        magic_name = m_cell.group(1).lower()
        if magic_name not in PYTHON_BODY_CELL_MAGICS:
            return None, f"non-python cell magic %%{magic_name}"

    sanitized: list[str] = []
    for ln in lines:
        stripped = ln.lstrip()
        indent = ln[: len(ln) - len(stripped)]
        if (
            stripped.startswith("!")
            or stripped.startswith("%")
            or stripped.startswith("?")
            or (stripped.endswith("?") and not stripped.startswith("#"))
        ):
            sanitized.append(f"{indent}pass")
        else:
            sanitized.append(ln)
    return "\n".join(sanitized), None


def _extract_installs(source: str, cell_index: int) -> list[dict[str, Any]]:
    """Extract package install commands from raw cell source."""
    installs: list[dict[str, Any]] = []
    for lineno, raw_line in enumerate(source.splitlines(), start=1):
        match = INSTALL_RE.match(raw_line)
        if not match:
            continue
        cmd = match.group("cmd").strip()
        raw_args = match.group("args").split("#", 1)[0].strip()
        if cmd.startswith("uv"):
            tool = "uv"
        elif cmd.startswith("conda"):
            tool = "conda"
        elif cmd.startswith("mamba"):
            tool = "mamba"
        else:
            tool = "pip"

        try:
            tokens = shlex.split(raw_args)
        except ValueError:
            tokens = raw_args.split()

        packages: list[str] = []
        flags: list[str] = []
        i = 0
        while i < len(tokens):
            tok = tokens[i]
            if tok in HARMLESS_INSTALL_FLAGS:
                i += 1
                continue
            if tok in FLAGS_WITH_VALUE:
                if i + 1 < len(tokens):
                    flags.append(f"{tok} {tokens[i + 1]}")
                    i += 2
                else:
                    flags.append(tok)
                    i += 1
                continue
            if tok.startswith("-"):
                flags.append(tok)
                i += 1
                continue
            packages.append(tok)
            i += 1

        installs.append(
            {
                "tool": tool,
                "packages": packages,
                "flags": flags,
                "raw": raw_line.strip(),
                "cell_index": cell_index,
                "line": lineno,
            }
        )
    return installs


def _classify_module(module: str | None, level: int) -> str:
    if level > 0:
        return "local"
    if not module:
        return "local"
    root = module.split(".", 1)[0]
    if root in STDLIB_MODULES:
        return "stdlib"
    return "third_party"


def _detect_hazard_reason(stmt: ast.stmt) -> str | None:
    """Detect ordering-sensitive setup statements that make later imports unsafe to hoist."""
    try:
        src = ast.unparse(stmt)
    except Exception:
        return None
    if "sys.path" in src:
        return "preceded by sys.path modification in same cell"
    if "os.environ" in src:
        return "preceded by os.environ modification in same cell"
    if "matplotlib.use(" in src:
        return "preceded by matplotlib.use() in same cell"
    if "warnings.filterwarnings(" in src:
        return "preceded by warnings.filterwarnings() in same cell"
    return None


def _format_signature(node: ast.FunctionDef | ast.AsyncFunctionDef) -> str:
    prefix = "async def" if isinstance(node, ast.AsyncFunctionDef) else "def"
    try:
        args_str = ast.unparse(node.args)
    except Exception:
        args_str = "..."
    ret = ""
    if node.returns is not None:
        try:
            ret = f" -> {ast.unparse(node.returns)}"
        except Exception:
            ret = ""
    return f"{prefix} {node.name}({args_str}){ret}"


def _first_doc_line(node: ast.AST) -> str:
    doc = ast.get_docstring(node) if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)) else None
    if not doc:
        return ""
    return doc.strip().splitlines()[0].strip()


def _literal_constant_meta(node: ast.AST | None) -> tuple[Any, str | None]:
    """Return (value, kind) if node is a safe editable literal (number/bool/string)."""
    if node is None:
        return None, None
    try:
        val = ast.literal_eval(node)
    except Exception:
        return None, None
    if isinstance(val, bool):
        return val, "bool"
    if isinstance(val, (int, float)):
        return val, "number"
    if isinstance(val, str) and len(val) <= 120:
        return val, "string"
    return None, None


def _truncate(text: str, limit: int = 60) -> str:
    text = " ".join(text.split())
    return text if len(text) <= limit else text[: limit - 1] + "…"


def _walk_imports_in_stmt(
    stmt: ast.stmt,
    cell_index: int,
    scope: str,
    hazard_reason: str | None,
    out: list[dict[str, Any]],
) -> None:
    if isinstance(stmt, ast.Import):
        for alias in stmt.names:
            bound = alias.asname or alias.name.split(".", 1)[0]
            statement = f"import {alias.name}" + (f" as {alias.asname}" if alias.asname else "")
            out.append(
                {
                    "module": alias.name,
                    "symbol": None,
                    "alias": alias.asname,
                    "bound_name": bound,
                    "target": alias.name,
                    "statement": statement,
                    "category": _classify_module(alias.name, 0),
                    "scope": scope,
                    "unsafe_to_hoist": scope != "top_level" or hazard_reason is not None,
                    "unsafe_reason": (
                        f"inside {scope.replace('_', ' ')}"
                        if scope != "top_level"
                        else hazard_reason
                    ),
                    "cell_index": cell_index,
                    "line": stmt.lineno,
                }
            )
        return

    if isinstance(stmt, ast.ImportFrom):
        dots = "." * stmt.level
        mod_name = stmt.module or ""
        full_mod = f"{dots}{mod_name}"
        for alias in stmt.names:
            bound = alias.asname or alias.name
            statement = f"from {full_mod} import {alias.name}" + (
                f" as {alias.asname}" if alias.asname else ""
            )
            out.append(
                {
                    "module": full_mod,
                    "symbol": alias.name,
                    "alias": alias.asname,
                    "bound_name": bound,
                    "target": f"{full_mod}.{alias.name}",
                    "statement": statement,
                    "category": _classify_module(stmt.module, stmt.level),
                    "scope": scope,
                    "unsafe_to_hoist": scope != "top_level" or hazard_reason is not None,
                    "unsafe_reason": (
                        f"inside {scope.replace('_', ' ')}"
                        if scope != "top_level"
                        else hazard_reason
                    ),
                    "cell_index": cell_index,
                    "line": stmt.lineno,
                }
            )
        return

    next_scope = scope
    if isinstance(stmt, (ast.If, ast.Try, ast.With, ast.AsyncWith, ast.For, ast.AsyncFor, ast.While)):
        next_scope = "conditional"
    elif isinstance(stmt, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
        next_scope = "local_scope"

    for child in ast.iter_child_nodes(stmt):
        if isinstance(child, ast.stmt):
            _walk_imports_in_stmt(child, cell_index, next_scope, hazard_reason, out)


def _detect_inplace_mutations(tree: ast.Module) -> list[str]:
    examples: list[str] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign):
            for target in node.targets:
                if isinstance(target, ast.Subscript) and isinstance(target.value, ast.Name):
                    examples.append(f"{target.value.id}[...] = ...")
        elif isinstance(node, ast.Call):
            if isinstance(node.func, ast.Attribute) and isinstance(node.func.value, ast.Name):
                attr = node.func.attr
                if attr in {"fit", "append", "extend", "update", "sort", "pop", "clear"}:
                    examples.append(f"{node.func.value.id}.{attr}(...)")
                for kw in node.keywords:
                    if kw.arg == "inplace" and isinstance(kw.value, ast.Constant) and kw.value.value is True:
                        examples.append(f"{node.func.value.id}.{attr}(..., inplace=True)")
    # Deduplicate preserving order
    seen: set[str] = set()
    unique: list[str] = []
    for ex in examples:
        if ex not in seen:
            seen.add(ex)
            unique.append(ex)
    return unique[:5]


def analyze_cells(cells: list[dict[str, Any]], notebook_path: str | None = None) -> dict[str, Any]:
    """Analyze a list of Jupyter cells and return structured bucket & lineage data."""
    installs: list[dict[str, Any]] = []
    imports: list[dict[str, Any]] = []
    declarations: list[dict[str, Any]] = []
    cells_lineage: list[dict[str, Any]] = []
    parse_errors: list[dict[str, Any]] = []

    # Track Name loads per cell (for unused-import & declaration-reference counts)
    loads_by_cell: dict[int, set[str]] = {}
    code_cells_count = 0

    for idx, cell in enumerate(cells, start=1):
        cell_type = cell.get("cell_type", "code")
        if cell_type != "code":
            continue
        code_cells_count += 1
        raw_source = cell.get("source", "")
        if isinstance(raw_source, list):
            raw_source = "".join(raw_source)

        installs.extend(_extract_installs(raw_source, idx))

        sanitized, skipped_reason = _sanitize_cell_for_ast(raw_source)
        if skipped_reason is not None or sanitized is None:
            cells_lineage.append(
                {
                    "cell_index": idx,
                    "defines": [],
                    "uses": [],
                    "has_inplace_mutation": False,
                    "inplace_examples": [],
                    "skipped": skipped_reason,
                }
            )
            continue

        try:
            tree = ast.parse(sanitized)
        except SyntaxError as exc:
            parse_errors.append(
                {
                    "cell_index": idx,
                    "line": exc.lineno,
                    "message": exc.msg,
                }
            )
            cells_lineage.append(
                {
                    "cell_index": idx,
                    "defines": [],
                    "uses": [],
                    "has_inplace_mutation": False,
                    "inplace_examples": [],
                    "parse_error": exc.msg,
                }
            )
            continue

        cell_defines: set[str] = set()
        cell_loads: set[str] = set()
        active_hazard: str | None = None

        for stmt in tree.body:
            if not isinstance(stmt, (ast.Import, ast.ImportFrom)):
                hazard = _detect_hazard_reason(stmt)
                if hazard and active_hazard is None:
                    active_hazard = hazard

            _walk_imports_in_stmt(stmt, idx, "top_level", active_hazard, imports)

            if isinstance(stmt, (ast.FunctionDef, ast.AsyncFunctionDef)):
                cell_defines.add(stmt.name)
                declarations.append(
                    {
                        "name": stmt.name,
                        "kind": "async_function" if isinstance(stmt, ast.AsyncFunctionDef) else "function",
                        "signature": _format_signature(stmt),
                        "docstring": _first_doc_line(stmt),
                        "cell_index": idx,
                        "line": stmt.lineno,
                    }
                )
            elif isinstance(stmt, ast.ClassDef):
                cell_defines.add(stmt.name)
                bases = [ast.unparse(b) for b in stmt.bases] if stmt.bases else []
                sig = f"class {stmt.name}({', '.join(bases)})" if bases else f"class {stmt.name}"
                declarations.append(
                    {
                        "name": stmt.name,
                        "kind": "class",
                        "signature": sig,
                        "docstring": _first_doc_line(stmt),
                        "cell_index": idx,
                        "line": stmt.lineno,
                    }
                )
            elif isinstance(stmt, ast.Assign):
                for target in stmt.targets:
                    if isinstance(target, ast.Name):
                        cell_defines.add(target.id)
                        if UPPER_CONST_RE.match(target.id):
                            c_val, c_type = _literal_constant_meta(stmt.value)
                            declarations.append(
                                {
                                    "name": target.id,
                                    "kind": "constant",
                                    "signature": f"{target.id} = {_truncate(ast.unparse(stmt.value))}",
                                    "docstring": "",
                                    "constant_value": c_val,
                                    "constant_type": c_type,
                                    "cell_index": idx,
                                    "line": stmt.lineno,
                                }
                            )
            elif isinstance(stmt, ast.AnnAssign) and isinstance(stmt.target, ast.Name):
                name = stmt.target.id
                cell_defines.add(name)
                if UPPER_CONST_RE.match(name):
                    val_str = f" = {_truncate(ast.unparse(stmt.value))}" if stmt.value else ""
                    ann_str = ast.unparse(stmt.annotation)
                    c_val, c_type = _literal_constant_meta(stmt.value)
                    declarations.append(
                        {
                            "name": name,
                            "kind": "constant",
                            "signature": f"{name}: {ann_str}{val_str}",
                            "docstring": "",
                            "constant_value": c_val,
                            "constant_type": c_type,
                            "cell_index": idx,
                            "line": stmt.lineno,
                        }
                    )

        # Collect imported bound names into cell_defines
        for imp in imports:
            if imp["cell_index"] == idx:
                cell_defines.add(imp["bound_name"])

        # Collect all loaded Name identifiers in this cell
        for node in ast.walk(tree):
            if isinstance(node, ast.Name) and isinstance(node.ctx, ast.Load):
                cell_loads.add(node.id)

        loads_by_cell[idx] = cell_loads
        inplace_examples = _detect_inplace_mutations(tree)
        is_pure_setup = bool(tree.body) and all(
            isinstance(s, (ast.Import, ast.ImportFrom, ast.Pass)) for s in tree.body
        )
        cells_lineage.append(
            {
                "cell_index": idx,
                "defines": sorted(cell_defines),
                "uses": sorted(cell_loads - cell_defines),
                "has_inplace_mutation": bool(inplace_examples),
                "inplace_examples": inplace_examples,
                "is_pure_setup": is_pure_setup,
            }
        )

    # Post-pass: hygiene checks across all cells
    all_loads: set[str] = set().union(*loads_by_cell.values()) if loads_by_cell else set()
    warnings: list[dict[str, Any]] = []

    # 1. Import duplicates, alias conflicts, unused
    target_cells: dict[str, list[int]] = {}
    bound_targets: dict[str, set[str]] = {}
    for imp in imports:
        target_cells.setdefault(imp["target"], []).append(imp["cell_index"])
        if imp["bound_name"] != "*":
            bound_targets.setdefault(imp["bound_name"], set()).add(imp["target"])

    for imp in imports:
        imp["duplicate"] = len(target_cells[imp["target"]]) > 1
        imp["alias_conflict"] = (
            imp["bound_name"] != "*" and len(bound_targets.get(imp["bound_name"], set())) > 1
        )
        imp["unused"] = imp["bound_name"] != "*" and imp["bound_name"] not in all_loads

    for target, c_list in target_cells.items():
        if len(c_list) > 1:
            warnings.append(
                {
                    "kind": "duplicate_import",
                    "message": f"Duplicate import '{target}' in cells {', '.join(f'#{c}' for c in c_list)}",
                    "cells": c_list,
                }
            )
    for bound, targets in bound_targets.items():
        if len(targets) > 1:
            warnings.append(
                {
                    "kind": "alias_conflict",
                    "message": f"Alias conflict: '{bound}' is bound to both {', '.join(sorted(targets))}",
                    "cells": sorted({i["cell_index"] for i in imports if i["bound_name"] == bound}),
                }
            )
    for imp in imports:
        if imp["unused"]:
            warnings.append(
                {
                    "kind": "unused_import",
                    "message": f"Unused import '{imp['bound_name']}' ({imp['statement']}) in cell #{imp['cell_index']}",
                    "cells": [imp["cell_index"]],
                }
            )

    # 2. Declaration shadowing & reference counts
    decl_cells: dict[str, list[int]] = {}
    for decl in declarations:
        decl_cells.setdefault(decl["name"], []).append(decl["cell_index"])

    for decl in declarations:
        decl["shadowed"] = len(decl_cells[decl["name"]]) > 1
        decl["referenced_in_cells"] = sorted(
            c_idx
            for c_idx, names in loads_by_cell.items()
            if c_idx != decl["cell_index"] and decl["name"] in names
        )

    for name, c_list in decl_cells.items():
        if len(c_list) > 1:
            warnings.append(
                {
                    "kind": "shadowed_declaration",
                    "message": f"'{name}' is defined multiple times (cells {', '.join(f'#{c}' for c in c_list)})",
                    "cells": c_list,
                }
            )

    # 3. Build clean copyable outputs
    seen_pkgs: list[str] = []
    for inst in installs:
        for pkg in inst["packages"]:
            if pkg not in seen_pkgs:
                seen_pkgs.append(pkg)
    requirements_txt = "\n".join(seen_pkgs)

    category_order = {"stdlib": 0, "third_party": 1, "local": 2}
    safe_imports: list[dict[str, Any]] = []
    skipped_imports: list[dict[str, Any]] = []
    seen_stmts: set[str] = set()
    for imp in imports:
        if imp["unsafe_to_hoist"]:
            skipped_imports.append(imp)
        elif imp["statement"] not in seen_stmts:
            seen_stmts.add(imp["statement"])
            safe_imports.append(imp)

    safe_imports.sort(key=lambda x: (category_order.get(x["category"], 9), x["statement"]))
    import_lines: list[str] = []
    last_cat: str | None = None
    for imp in safe_imports:
        if last_cat is not None and imp["category"] != last_cat:
            import_lines.append("")
        import_lines.append(imp["statement"])
        last_cat = imp["category"]
    if skipped_imports:
        if import_lines:
            import_lines.append("")
        import_lines.append("# Kept in-place (conditional or ordering-sensitive):")
        for imp in skipped_imports:
            import_lines.append(f"# Cell #{imp['cell_index']}: {imp['statement']}  ({imp['unsafe_reason']})")
    consolidated_imports = "\n".join(import_lines)

    return {
        "notebook_path": notebook_path,
        "summary": {
            "total_cells": len(cells),
            "code_cells": code_cells_count,
            "installs_count": len(installs),
            "imports_count": len(imports),
            "declarations_count": len(declarations),
            "warnings_count": len(warnings),
            "parse_errors_count": len(parse_errors),
        },
        "installs": installs,
        "imports": imports,
        "declarations": declarations,
        "cells_lineage": cells_lineage,
        "warnings": warnings,
        "parse_errors": parse_errors,
        "consolidated_imports": consolidated_imports,
        "requirements_txt": requirements_txt,
    }


def analyze_notebook_file(path: str | Path) -> dict[str, Any]:
    """Read an .ipynb file via nbformat and return bucket analysis."""
    import nbformat

    nb_path = Path(path)
    nb = nbformat.read(nb_path, as_version=4)
    return analyze_cells(nb.cells, notebook_path=str(nb_path))


def _format_summary(result: dict[str, Any]) -> str:
    s = result["summary"]
    lines = [
        f"Notebook: {result.get('notebook_path') or '<cells>'}",
        f"Cells: {s['code_cells']} code / {s['total_cells']} total",
        f"Installs: {s['installs_count']} | Imports: {s['imports_count']} | Declarations: {s['declarations_count']} | Warnings: {s['warnings_count']}",
    ]
    if result["installs"]:
        lines.append("\n[Installs]")
        for inst in result["installs"]:
            lines.append(f"  Cell #{inst['cell_index']}: {inst['raw']}")
    if result["imports"]:
        lines.append("\n[Imports]")
        for imp in result["imports"]:
            flags = [
                f for f, cond in [
                    ("dup", imp["duplicate"]),
                    ("unused", imp["unused"]),
                    ("conflict", imp["alias_conflict"]),
                    ("in-place", imp["unsafe_to_hoist"]),
                ] if cond
            ]
            tag = f" [{' '.join(flags)}]" if flags else ""
            lines.append(f"  Cell #{imp['cell_index']} ({imp['category']}): {imp['statement']}{tag}")
    if result["declarations"]:
        lines.append("\n[Declarations]")
        for decl in result["declarations"]:
            tag = " [shadowed]" if decl["shadowed"] else ""
            lines.append(f"  Cell #{decl['cell_index']} ({decl['kind']}): {decl['signature']}{tag}")
    if result["warnings"]:
        lines.append("\n[Warnings]")
        for w in result["warnings"]:
            lines.append(f"  - {w['message']}")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Analyze a Jupyter notebook into Installs, Imports, and Declarations buckets.")
    parser.add_argument("notebook", help="Path to a .ipynb notebook file")
    parser.add_argument("--summary", action="store_true", help="Print a human-readable summary instead of JSON")
    args = parser.parse_args(argv)

    result = analyze_notebook_file(args.notebook)
    if args.summary:
        print(_format_summary(result))
    else:
        print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
