"""Jupyter Server extension mounting the Jupyter Buckets Studio API and zero-build UI."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import tornado.web
from jupyter_server.base.handlers import APIHandler, JupyterHandler
from jupyter_server.utils import url_path_join

from .actions import (
    has_backup,
    insert_visual_block,
    install_packages,
    list_data_files,
    preview_and_tidy_imports,
    undo_last_tidy,
    update_constant,
)
from .parser import analyze_cells, analyze_notebook_file

STATIC_DIR = Path(__file__).parent / "static"
SKIP_DIRS = {".ipynb_checkpoints", ".git", "node_modules", ".venv", "__pycache__"}


def _list_notebooks(root_dir: Path) -> list[dict[str, Any]]:
    notebooks: list[dict[str, Any]] = []
    root_resolved = root_dir.resolve()
    for path in root_resolved.rglob("*.ipynb"):
        if any(part in SKIP_DIRS for part in path.parts):
            continue
        try:
            rel = path.relative_to(root_resolved).as_posix()
            mtime = path.stat().st_mtime
        except OSError:
            continue
        notebooks.append({"path": rel, "name": path.name, "mtime": mtime})
    notebooks.sort(key=lambda item: item["mtime"], reverse=True)
    return notebooks


def _resolve_safe_notebook_path(root_dir: Path, rel_path: str) -> Path:
    root_resolved = root_dir.resolve()
    candidate = (root_resolved / rel_path).resolve()
    if not candidate.is_relative_to(root_resolved):
        raise tornado.web.HTTPError(403, reason="Path escapes notebook root directory")
    if not candidate.exists() or not candidate.is_file():
        raise tornado.web.HTTPError(404, reason=f"Notebook not found: {rel_path}")
    return candidate


def _parse_json_body(handler: APIHandler) -> dict[str, Any]:
    try:
        data = json.loads(handler.request.body.decode("utf-8") or "{}")
    except json.JSONDecodeError as exc:
        raise tornado.web.HTTPError(400, reason=f"Invalid JSON body: {exc}") from exc
    if not isinstance(data, dict):
        raise tornado.web.HTTPError(400, reason="JSON body must be an object")
    return data


class BucketsPageHandler(JupyterHandler):
    @tornado.web.authenticated
    def get(self) -> None:
        html_path = STATIC_DIR / "index.html"
        self.set_header("Content-Type", "text/html; charset=utf-8")
        self.finish(html_path.read_text(encoding="utf-8"))


class NotebooksListHandler(APIHandler):
    def initialize(self, root_dir: Path) -> None:
        self.root_dir = Path(root_dir)

    @tornado.web.authenticated
    def get(self) -> None:
        self.finish(json.dumps({"notebooks": _list_notebooks(self.root_dir)}))


class DataFilesListHandler(APIHandler):
    def initialize(self, root_dir: Path) -> None:
        self.root_dir = Path(root_dir)

    @tornado.web.authenticated
    def get(self) -> None:
        self.finish(json.dumps({"files": list_data_files(self.root_dir)}))


class AnalyzeNotebookHandler(APIHandler):
    def initialize(self, root_dir: Path) -> None:
        self.root_dir = Path(root_dir)

    @tornado.web.authenticated
    def get(self) -> None:
        rel_path = self.get_query_argument("path", default="").strip()
        if not rel_path:
            raise tornado.web.HTTPError(400, reason="Missing required query parameter: path")
        target = _resolve_safe_notebook_path(self.root_dir, rel_path)
        result = analyze_notebook_file(target)
        result["notebook_path"] = rel_path
        result["has_backup"] = has_backup(target)
        self.finish(json.dumps(result))


class AnalyzeCellsHandler(APIHandler):
    @tornado.web.authenticated
    def post(self) -> None:
        payload = _parse_json_body(self)
        cells = payload.get("cells")
        if not isinstance(cells, list):
            raise tornado.web.HTTPError(400, reason="Body must contain a 'cells' list")
        result = analyze_cells(cells, notebook_path=payload.get("notebook_path"))
        self.finish(json.dumps(result))


class TidyImportsHandler(APIHandler):
    def initialize(self, root_dir: Path) -> None:
        self.root_dir = Path(root_dir)

    @tornado.web.authenticated
    def post(self) -> None:
        payload = _parse_json_body(self)
        rel_path = str(payload.get("path", "")).strip()
        if not rel_path:
            raise tornado.web.HTTPError(400, reason="Missing 'path'")
        target = _resolve_safe_notebook_path(self.root_dir, rel_path)
        result = preview_and_tidy_imports(target, apply=bool(payload.get("apply", False)))
        self.finish(json.dumps(result))


class UndoTidyHandler(APIHandler):
    def initialize(self, root_dir: Path) -> None:
        self.root_dir = Path(root_dir)

    @tornado.web.authenticated
    def post(self) -> None:
        payload = _parse_json_body(self)
        rel_path = str(payload.get("path", "")).strip()
        if not rel_path:
            raise tornado.web.HTTPError(400, reason="Missing 'path'")
        target = _resolve_safe_notebook_path(self.root_dir, rel_path)
        try:
            result = undo_last_tidy(target)
        except FileNotFoundError as exc:
            raise tornado.web.HTTPError(404, reason=str(exc)) from exc
        self.finish(json.dumps(result))


class UpdateConstantHandler(APIHandler):
    def initialize(self, root_dir: Path) -> None:
        self.root_dir = Path(root_dir)

    @tornado.web.authenticated
    def post(self) -> None:
        payload = _parse_json_body(self)
        rel_path = str(payload.get("path", "")).strip()
        if not rel_path:
            raise tornado.web.HTTPError(400, reason="Missing 'path'")
        target = _resolve_safe_notebook_path(self.root_dir, rel_path)
        try:
            result = update_constant(
                target,
                cell_index=int(payload.get("cell_index", 0)),
                name=str(payload.get("name", "")).strip(),
                new_value=str(payload.get("value", "")),
            )
        except ValueError as exc:
            raise tornado.web.HTTPError(400, reason=str(exc)) from exc
        self.finish(json.dumps(result))


class InsertBlockHandler(APIHandler):
    def initialize(self, root_dir: Path) -> None:
        self.root_dir = Path(root_dir)

    @tornado.web.authenticated
    def post(self) -> None:
        payload = _parse_json_body(self)
        rel_path = str(payload.get("path", "")).strip()
        if not rel_path:
            raise tornado.web.HTTPError(400, reason="Missing 'path'")
        target = _resolve_safe_notebook_path(self.root_dir, rel_path)
        try:
            result = insert_visual_block(
                target,
                block_kind=str(payload.get("kind", "")).strip(),
                params=payload.get("params") if isinstance(payload.get("params"), dict) else {},
            )
        except ValueError as exc:
            raise tornado.web.HTTPError(400, reason=str(exc)) from exc
        self.finish(json.dumps(result))


class InstallPackagesHandler(APIHandler):
    @tornado.web.authenticated
    def post(self) -> None:
        payload = _parse_json_body(self)
        packages = payload.get("packages")
        try:
            result = install_packages(packages)
        except ValueError as exc:
            raise tornado.web.HTTPError(400, reason=str(exc)) from exc
        self.finish(json.dumps(result))


def make_handlers(base_url: str, root_dir: Path | str) -> list[tuple[Any, ...]]:
    root = Path(root_dir)
    return [
        (url_path_join(base_url, "jupyter-buckets"), BucketsPageHandler),
        (url_path_join(base_url, "jupyter-buckets/"), BucketsPageHandler),
        (url_path_join(base_url, "jupyter-buckets/api/notebooks"), NotebooksListHandler, {"root_dir": root}),
        (url_path_join(base_url, "jupyter-buckets/api/data-files"), DataFilesListHandler, {"root_dir": root}),
        (url_path_join(base_url, "jupyter-buckets/api/analyze"), AnalyzeNotebookHandler, {"root_dir": root}),
        (url_path_join(base_url, "jupyter-buckets/api/analyze-cells"), AnalyzeCellsHandler),
        (url_path_join(base_url, "jupyter-buckets/api/tidy-imports"), TidyImportsHandler, {"root_dir": root}),
        (url_path_join(base_url, "jupyter-buckets/api/undo-tidy"), UndoTidyHandler, {"root_dir": root}),
        (url_path_join(base_url, "jupyter-buckets/api/update-constant"), UpdateConstantHandler, {"root_dir": root}),
        (url_path_join(base_url, "jupyter-buckets/api/insert-block"), InsertBlockHandler, {"root_dir": root}),
        (url_path_join(base_url, "jupyter-buckets/api/install"), InstallPackagesHandler),
    ]


def _jupyter_server_extension_paths() -> list[dict[str, str]]:
    return [{"module": "jupyter_buckets"}]


def _load_jupyter_server_extension(server_app: Any) -> None:
    web_app = server_app.web_app
    base_url = web_app.settings.get("base_url", "/")
    root_dir = Path(getattr(server_app, "root_dir", "."))
    handlers = make_handlers(base_url, root_dir)
    web_app.add_handlers(".*$", handlers)
    server_app.log.info(
        f"Jupyter Buckets Studio enabled at {url_path_join(base_url, 'jupyter-buckets/')}"
    )
