"""Unit tests for jupyter_buckets.parser."""

from pathlib import Path

from jupyter_buckets.parser import analyze_cells, analyze_notebook_file


def test_extracts_installs_and_requirements():
    cells = [
        {"cell_type": "code", "source": "!pip install -q pandas==2.2.0 plotly\n%pip install -U scikit-learn"},
        {"cell_type": "code", "source": "!uv pip install -e ../my_pkg seaborn"},
    ]
    res = analyze_cells(cells)
    assert res["summary"]["installs_count"] == 3
    assert res["installs"][0]["tool"] == "pip"
    assert res["installs"][0]["packages"] == ["pandas==2.2.0", "plotly"]
    assert res["installs"][2]["tool"] == "uv"
    assert "-e ../my_pkg" in res["installs"][2]["flags"]
    assert "pandas==2.2.0" in res["requirements_txt"]
    assert "scikit-learn" in res["requirements_txt"]
    assert "seaborn" in res["requirements_txt"]


def test_imports_classification_and_hygiene():
    cells = [
        {"cell_type": "code", "source": "import os\nimport json\nimport pandas as pd\nfrom .utils import helper"},
        {"cell_type": "code", "source": "import pandas as pd\nimport time as t\nimport torch as t\ndf = pd.DataFrame()\nprint(os.getcwd(), t)"},
    ]
    res = analyze_cells(cells)
    by_stmt = {(i["statement"], i["cell_index"]): i for i in res["imports"]}

    assert by_stmt[("import os", 1)]["category"] == "stdlib"
    assert by_stmt[("import pandas as pd", 1)]["category"] == "third_party"
    assert by_stmt[("from .utils import helper", 1)]["category"] == "local"

    assert by_stmt[("import json", 1)]["unused"] is True
    assert by_stmt[("import os", 1)]["unused"] is False
    assert by_stmt[("import pandas as pd", 1)]["duplicate"] is True
    assert by_stmt[("import time as t", 2)]["alias_conflict"] is True
    assert by_stmt[("import torch as t", 2)]["alias_conflict"] is True

    warning_kinds = {w["kind"] for w in res["warnings"]}
    assert {"duplicate_import", "alias_conflict", "unused_import"}.issubset(warning_kinds)


def test_imports_unsafe_to_hoist_hazards_and_conditionals():
    cells = [
        {
            "cell_type": "code",
            "source": "import sys\nsys.path.append('../src')\nimport local_mod\n",
        },
        {
            "cell_type": "code",
            "source": "try:\n    import cupy as cp\nexcept ImportError:\n    cp = None\n",
        },
        {
            "cell_type": "code",
            "source": "def lazy():\n    import math\n    return math.pi\n",
        },
    ]
    res = analyze_cells(cells)
    by_mod = {i["module"]: i for i in res["imports"]}

    assert by_mod["sys"]["unsafe_to_hoist"] is False
    assert by_mod["local_mod"]["unsafe_to_hoist"] is True
    assert "sys.path" in by_mod["local_mod"]["unsafe_reason"]

    assert by_mod["cupy"]["scope"] == "conditional"
    assert by_mod["cupy"]["unsafe_to_hoist"] is True

    assert by_mod["math"]["scope"] == "local_scope"
    assert by_mod["math"]["unsafe_to_hoist"] is True

    assert "import sys" in res["consolidated_imports"]
    assert "# Cell #1: import local_mod" in res["consolidated_imports"]


def test_declarations_and_shadowing_and_references():
    cells = [
        {"cell_type": "code", "source": "MAX_ROWS = 1000\ndef clean(df):\n    '''Clean dataframe.'''\n    return df.head(MAX_ROWS)"},
        {"cell_type": "code", "source": "class ModelRunner:\n    '''Runs models.'''\n    pass\n\ndef clean(df):\n    return df\n\nr = ModelRunner()\nclean(r)"},
    ]
    res = analyze_cells(cells)
    decls = res["declarations"]
    names = [d["name"] for d in decls]
    assert names == ["MAX_ROWS", "clean", "ModelRunner", "clean"]

    clean_decls = [d for d in decls if d["name"] == "clean"]
    assert all(d["shadowed"] for d in clean_decls)
    assert clean_decls[0]["docstring"] == "Clean dataframe."
    assert 2 in clean_decls[0]["referenced_in_cells"]
    assert any(w["kind"] == "shadowed_declaration" for w in res["warnings"])


def test_magics_syntax_error_resilience_and_inplace_lineage():
    cells = [
        {"cell_type": "code", "source": "%%bash\necho hello"},
        {"cell_type": "code", "source": "def broken(:\n    pass"},
        {"cell_type": "code", "source": "%matplotlib inline\ndf['x'] = 1\nmodel.fit(X, y)"},
    ]
    res = analyze_cells(cells)
    assert res["summary"]["parse_errors_count"] == 1
    assert res["parse_errors"][0]["cell_index"] == 2

    lineage_by_cell = {c["cell_index"]: c for c in res["cells_lineage"]}
    assert lineage_by_cell[1]["skipped"] == "non-python cell magic %%bash"
    assert lineage_by_cell[3]["has_inplace_mutation"] is True
    assert "df[...] = ..." in lineage_by_cell[3]["inplace_examples"]
    assert "model.fit(...)" in lineage_by_cell[3]["inplace_examples"]


def test_messy_demo_notebook_end_to_end():
    demo_path = Path(__file__).resolve().parent.parent / "examples" / "messy_demo.ipynb"
    res = analyze_notebook_file(demo_path)
    assert res["summary"]["installs_count"] == 2
    assert res["summary"]["imports_count"] == 6
    assert res["summary"]["declarations_count"] == 5
    assert res["summary"]["parse_errors_count"] == 0
    assert res["summary"]["warnings_count"] >= 3


def test_render_buckets_html_contains_sections():
    from jupyter_buckets.display import render_buckets_html

    demo_path = Path(__file__).resolve().parent.parent / "examples" / "messy_demo.ipynb"
    res = analyze_notebook_file(demo_path)
    rendered = render_buckets_html(res)
    assert "Installs Bucket" in rendered
    assert "Imports Bucket" in rendered
    assert "Declarations Bucket" in rendered
    assert "Hygiene Warnings" in rendered
    assert "Consolidated Safe Imports" in rendered
