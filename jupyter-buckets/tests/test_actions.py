"""Unit tests for jupyter_buckets.actions (tidy, undo, constant edit, visual blocks, install validation)."""

from __future__ import annotations

import shutil
from pathlib import Path

import nbformat
import pytest

from jupyter_buckets.actions import (
    CONSOLIDATED_HEADER,
    insert_visual_block,
    list_data_files,
    preview_and_tidy_imports,
    undo_last_tidy,
    update_constant,
    validate_package_specs,
)

DEMO_NB = Path(__file__).resolve().parent.parent / "examples" / "messy_demo.ipynb"


def _copy_demo(tmp_path: Path) -> Path:
    dst = tmp_path / "demo.ipynb"
    shutil.copy2(DEMO_NB, dst)
    return dst


def test_tidy_imports_preview_apply_and_undo(tmp_path: Path):
    nb_path = _copy_demo(tmp_path)
    original_bytes = nb_path.read_bytes()

    preview = preview_and_tidy_imports(nb_path, apply=False)
    assert preview["applied"] is False
    assert preview["moved_count"] >= 3
    assert preview["skipped_count"] == 2  # local_helpers (sys.path) + cupy (try/except)
    assert nb_path.read_bytes() == original_bytes

    applied = preview_and_tidy_imports(nb_path, apply=True)
    assert applied["applied"] is True
    assert applied["has_backup"] is True

    nb = nbformat.read(nb_path, as_version=4)
    nbformat.validate(nb)
    assert nb.cells[0].source.startswith(CONSOLIDATED_HEADER)
    # Ordering-sensitive import must remain in its original cell
    all_src = "\n".join(c.source for c in nb.cells[1:])
    assert "import local_helpers" in all_src
    assert "import cupy as cp" in all_src

    restored = undo_last_tidy(nb_path)
    assert restored["restored"] is True
    assert restored["has_backup"] is False
    assert nb_path.read_bytes() == original_bytes


def test_update_constant_safe_and_blocks_code_injection(tmp_path: Path):
    nb_path = _copy_demo(tmp_path)
    res = update_constant(nb_path, cell_index=2, name="MIN_REVENUE", new_value="750")
    assert res["updated"] is True
    assert res["value"] == 750

    nb = nbformat.read(nb_path, as_version=4)
    nbformat.validate(nb)
    assert "MIN_REVENUE = 750" in nb.cells[1].source

    with pytest.raises(ValueError):
        update_constant(nb_path, cell_index=2, name="MIN_REVENUE", new_value="__import__('os').system('ls')")

    with pytest.raises(ValueError):
        update_constant(nb_path, cell_index=2, name="not_upper", new_value="10")


def test_insert_visual_blocks_and_data_files(tmp_path: Path):
    nb_path = _copy_demo(tmp_path)
    (tmp_path / "sales.csv").write_text("a,b\n1,2\n", encoding="utf-8")
    assert "sales.csv" in list_data_files(tmp_path)

    for kind, params in [
        ("load_file", {"file_path": "sales.csv", "var_name": "sales_df"}),
        ("explore_table", {"var_name": "sales_df"}),
        ("build_chart", {"var_name": "sales_df"}),
        ("recipe_missing", {"var_name": "sales_df"}),
        ("recipe_groupby", {"var_name": "sales_df"}),
        ("recipe_ml_split", {"var_name": "sales_df"}),
    ]:
        out = insert_visual_block(nb_path, kind, params)
        assert out["inserted"] is True

    nb = nbformat.read(nb_path, as_version=4)
    nbformat.validate(nb)
    assert 'sales_df = pd.read_csv("sales.csv")' in nb.cells[-6].source

    with pytest.raises(ValueError):
        insert_visual_block(nb_path, "load_file", {"file_path": 'bad"; import os', "var_name": "df"})


def test_validate_package_specs_blocks_shell_injection():
    assert validate_package_specs(["pandas>=2.0", "plotly", "scikit-learn[extra]"]) == [
        "pandas>=2.0",
        "plotly",
        "scikit-learn[extra]",
    ]
    for bad in [["pandas; rm -rf /"], ["$(whoami)"], ["pkg && echo hi"], []]:
        with pytest.raises(ValueError):
            validate_package_specs(bad)
