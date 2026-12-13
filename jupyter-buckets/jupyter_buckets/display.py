"""Inline HTML display helper for rendering Jupyter Buckets inside notebook cells."""

from __future__ import annotations

import html
from pathlib import Path
from typing import Any

from .parser import analyze_notebook_file


def _esc(value: Any) -> str:
    return html.escape(str(value if value is not None else ""))


def _table(headers: list[str], rows: list[list[str]], empty_msg: str) -> str:
    if not rows:
        return f"<p><em>{_esc(empty_msg)}</em></p>"
    th = "".join(f"<th style='text-align:left;padding:6px 10px;border-bottom:2px solid #cbd5e1;'>{_esc(h)}</th>" for h in headers)
    body_rows = []
    for row in rows:
        tds = "".join(f"<td style='padding:6px 10px;border-bottom:1px solid #e2e8f0;vertical-align:top;'>{cell}</td>" for cell in row)
        body_rows.append(f"<tr>{tds}</tr>")
    return (
        "<table style='border-collapse:collapse;width:100%;font-size:13px;margin:6px 0 14px;'>"
        f"<thead><tr>{th}</tr></thead>"
        f"<tbody>{''.join(body_rows)}</tbody>"
        "</table>"
    )


def render_buckets_html(result: dict[str, Any]) -> str:
    """Render a clean, GitHub- and Jupyter-compatible HTML summary of bucket analysis."""
    s = result["summary"]
    nb_label = result.get("notebook_path") or "Notebook"

    install_rows = [
        [
            f"<code>{_esc(i['tool'])}</code>",
            f"<code>{_esc(i['raw'])}</code>",
            _esc(", ".join(i["packages"]) or "—"),
            f"Cell #{i['cell_index']}",
        ]
        for i in result.get("installs", [])
    ]

    import_rows = []
    for imp in result.get("imports", []):
        flags = [
            name
            for name, active in [
                ("duplicate", imp.get("duplicate")),
                ("unused", imp.get("unused")),
                ("alias conflict", imp.get("alias_conflict")),
                (f"in-place ({imp.get('unsafe_reason')})", imp.get("unsafe_to_hoist")),
            ]
            if active
        ]
        import_rows.append(
            [
                f"<code>{_esc(imp['statement'])}</code>",
                _esc(imp["category"]),
                _esc(", ".join(flags) if flags else "hoist-safe"),
                f"Cell #{imp['cell_index']}",
            ]
        )

    decl_rows = [
        [
            _esc(d["kind"]),
            f"<code>{_esc(d['signature'])}</code>",
            _esc(", ".join(f"#{c}" for c in d.get("referenced_in_cells", [])) or "—"),
            "<strong>shadowed</strong>" if d.get("shadowed") else "ok",
            f"Cell #{d['cell_index']}",
        ]
        for d in result.get("declarations", [])
    ]

    warnings_html = ""
    if result.get("warnings"):
        items = "".join(f"<li>{_esc(w['message'])}</li>" for w in result["warnings"])
        warnings_html = f"<h4>Hygiene Warnings ({len(result['warnings'])})</h4><ul>{items}</ul>"

    consolidated = result.get("consolidated_imports") or "# (none)"

    return (
        "<div style='border:1px solid #cbd5e1;border-radius:10px;padding:14px 16px;margin:8px 0;'>"
        f"<h3 style='margin:0 0 6px;'>Jupyter Buckets — <code>{_esc(nb_label)}</code></h3>"
        f"<p style='margin:0 0 12px;'>"
        f"<strong>Code cells:</strong> {s['code_cells']} / {s['total_cells']} &nbsp;|&nbsp; "
        f"<strong>Installs:</strong> {s['installs_count']} &nbsp;|&nbsp; "
        f"<strong>Imports:</strong> {s['imports_count']} &nbsp;|&nbsp; "
        f"<strong>Declarations:</strong> {s['declarations_count']} &nbsp;|&nbsp; "
        f"<strong>Warnings:</strong> {s['warnings_count']}"
        "</p>"
        "<h4>Installs Bucket</h4>"
        + _table(["Tool", "Command", "Packages", "Cell"], install_rows, "No package install commands found.")
        + "<h4>Imports Bucket</h4>"
        + _table(["Statement", "Category", "Status / Flags", "Cell"], import_rows, "No imports found.")
        + "<h4>Declarations Bucket</h4>"
        + _table(["Kind", "Signature", "Used In", "Status", "Cell"], decl_rows, "No declarations found.")
        + warnings_html
        + "<h4>Consolidated Safe Imports</h4>"
        + f"<pre style='padding:10px;border-radius:6px;overflow-x:auto;'><code>{_esc(consolidated)}</code></pre>"
        + "</div>"
    )


def show(notebook_path: str | Path) -> Any:
    """Analyze a notebook and return an IPython HTML display object (or raw HTML string)."""
    result = analyze_notebook_file(notebook_path)
    html_str = render_buckets_html(result)
    try:
        from IPython.display import HTML

        return HTML(html_str)
    except ImportError:
        return html_str
