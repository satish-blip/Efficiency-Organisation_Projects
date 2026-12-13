"""In-process unit tests for jupyter_buckets.server_extension handlers (no sockets needed)."""

from __future__ import annotations

import json
from pathlib import Path
from unittest.mock import MagicMock

import pytest
import tornado.httputil
import tornado.web

from jupyter_buckets import _jupyter_server_extension_paths
from jupyter_buckets.server_extension import (
    AnalyzeCellsHandler,
    AnalyzeNotebookHandler,
    BucketsPageHandler,
    NotebooksListHandler,
    _list_notebooks,
    _resolve_safe_notebook_path,
    make_handlers,
)

ROOT_DIR = Path(__file__).resolve().parent.parent


def _make_handler(handler_cls, method: str = "GET", uri: str = "/", body: bytes = b"", **init_kwargs):
    app = tornado.web.Application()
    req = tornado.httputil.HTTPServerRequest(method=method, uri=uri, body=body)
    req.connection = MagicMock()
    handler = handler_cls(app, req, **init_kwargs)
    handler.get_current_user = lambda: "test-user"
    handler.check_xsrf_cookie = lambda: None
    captured: dict[str, object] = {}

    def fake_finish(chunk=None):
        captured["body"] = chunk

    handler.finish = fake_finish
    return handler, captured


def test_server_extension_paths_and_make_handlers():
    assert _jupyter_server_extension_paths() == [{"module": "jupyter_buckets"}]
    handlers = make_handlers("/", ROOT_DIR)
    assert len(handlers) == 11


def test_serves_html_ui():
    handler, captured = _make_handler(BucketsPageHandler, uri="/jupyter-buckets/")
    handler.get()
    assert "Jupyter Buckets" in str(captured["body"])


def test_lists_notebooks():
    nbs = _list_notebooks(ROOT_DIR)
    assert any(n["path"] == "examples/messy_demo.ipynb" for n in nbs)

    handler, captured = _make_handler(NotebooksListHandler, uri="/jupyter-buckets/api/notebooks", root_dir=ROOT_DIR)
    handler.get()
    data = json.loads(str(captured["body"]))
    assert any(n["path"] == "examples/messy_demo.ipynb" for n in data["notebooks"])


def test_analyze_notebook_and_path_traversal_blocked():
    handler, captured = _make_handler(
        AnalyzeNotebookHandler,
        uri="/jupyter-buckets/api/analyze?path=examples/messy_demo.ipynb",
        root_dir=ROOT_DIR,
    )
    handler.get()
    data = json.loads(str(captured["body"]))
    assert data["notebook_path"] == "examples/messy_demo.ipynb"
    assert data["summary"]["installs_count"] == 2

    with pytest.raises(tornado.web.HTTPError) as exc_403:
        _resolve_safe_notebook_path(ROOT_DIR, "../README.md")
    assert exc_403.value.status_code == 403

    with pytest.raises(tornado.web.HTTPError) as exc_404:
        _resolve_safe_notebook_path(ROOT_DIR, "does_not_exist.ipynb")
    assert exc_404.value.status_code == 404


def test_analyze_cells_post():
    payload = {
        "notebook_path": "live.ipynb",
        "cells": [
            {
                "cell_type": "code",
                "source": "!pip install pandas\nimport pandas as pd\nLIMIT = 10\ndf = pd.DataFrame()",
            }
        ],
    }
    handler, captured = _make_handler(
        AnalyzeCellsHandler,
        method="POST",
        uri="/jupyter-buckets/api/analyze-cells",
        body=json.dumps(payload).encode("utf-8"),
    )
    handler.post()
    data = json.loads(str(captured["body"]))
    assert data["summary"]["installs_count"] == 1
    assert data["summary"]["imports_count"] == 1
    assert data["summary"]["declarations_count"] == 1
