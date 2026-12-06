"""Local persistence: SQLite in %APPDATA%\\TagDesk (repository pattern)."""
from __future__ import annotations

import getpass
import json
import os
import sqlite3
from datetime import datetime
from pathlib import Path
from typing import Any

from pydantic import BaseModel

from tagcore import ColumnSet, Template

SCHEMA = """
CREATE TABLE IF NOT EXISTS docs (kind TEXT, name TEXT, body TEXT, PRIMARY KEY (kind, name));
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS history (at TEXT, user TEXT, rows INT, tags INT, route TEXT, left_off TEXT);
"""


def data_dir() -> Path:
    base = os.environ.get("APPDATA") or Path.home() / ".local" / "share"
    path = Path(base) / "TagDesk"
    path.mkdir(parents=True, exist_ok=True)
    return path


class Repo[M: BaseModel]:
    """Named JSON documents of one model type (templates, column sets)."""

    def __init__(self, db: sqlite3.Connection, kind: str, model: type[M]):
        self.db, self.kind, self.model = db, kind, model

    def names(self) -> list[str]:
        return [r[0] for r in self.db.execute("SELECT name FROM docs WHERE kind=? ORDER BY name", (self.kind,))]

    def get(self, name: str) -> M | None:
        row = self.db.execute("SELECT body FROM docs WHERE kind=? AND name=?", (self.kind, name)).fetchone()
        return self.model.model_validate_json(row[0]) if row else None

    def put(self, item: M) -> None:
        with self.db:
            self.db.execute("INSERT OR REPLACE INTO docs VALUES (?,?,?)", (self.kind, item.name, item.model_dump_json()))

    def delete(self, name: str) -> None:
        with self.db:
            self.db.execute("DELETE FROM docs WHERE kind=? AND name=?", (self.kind, name))

    def import_json(self, path: str | Path) -> M:
        item = self.model.model_validate_json(Path(path).read_text(encoding="utf-8"))
        self.put(item)
        return item


class Store:
    def __init__(self, path: Path | None = None):
        self.db = sqlite3.connect(path or data_dir() / "tagdesk.db")
        self.db.executescript(SCHEMA)
        self.templates = Repo(self.db, "template", Template)
        self.columns = Repo(self.db, "columns", ColumnSet)

    def setting(self, key: str, default: Any = None) -> Any:
        row = self.db.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
        return json.loads(row[0]) if row else default

    def set_setting(self, key: str, value: Any) -> None:
        with self.db:
            self.db.execute("INSERT OR REPLACE INTO settings VALUES (?,?)", (key, json.dumps(value)))

    def log_print(self, rows: int, tags: int, route: str, left_off: list[str]) -> None:
        with self.db:
            self.db.execute(
                "INSERT INTO history VALUES (?,?,?,?,?,?)",
                (datetime.now().isoformat(timespec="seconds"), getpass.getuser(), rows, tags, route, json.dumps(left_off)),
            )

    def history(self, limit: int = 200) -> list[tuple]:
        return self.db.execute("SELECT * FROM history ORDER BY at DESC LIMIT ?", (limit,)).fetchall()
