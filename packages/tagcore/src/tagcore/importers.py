"""Read sheets into a Table of text cells, so SKUs stay exact (no 1.2E+11, no lost zeros)."""
from __future__ import annotations

import csv
import io
import re
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import date, datetime, time
from pathlib import Path
from typing import Protocol

import httpx
import openpyxl

EXCEL = (".xlsx", ".xlsm")


@dataclass
class Table:
    headers: list[str]
    rows: list[dict[str, str]]
    source: str = ""
    sheet_rows: list[int] = field(default_factory=list)  # 1-based sheet row of each row


class Loader(Protocol):
    def accepts(self, source: str) -> bool: ...
    def load(self, source: str) -> Table: ...


class CsvLoader:
    def accepts(self, source: str) -> bool:
        return source.lower().endswith((".csv", ".txt"))

    def load(self, source: str) -> Table:
        with open(source, newline="", encoding="utf-8-sig") as fh:
            return records_to_table(csv.reader(fh), source)


class ExcelLoader:
    def accepts(self, source: str) -> bool:
        return source.lower().endswith(EXCEL)

    def load(self, source: str) -> Table:
        wb = openpyxl.load_workbook(source, read_only=True, data_only=True)
        try:
            rows = ([cell_text(v) for v in r] for r in wb.active.iter_rows(values_only=True))
            return records_to_table(rows, source)
        finally:
            wb.close()


class GoogleSheetLoader:
    """Reads a sheet shared as 'anyone with the link' through its CSV export."""

    URL = re.compile(r"docs\.google\.com/spreadsheets/d/([\w-]+)")

    def accepts(self, source: str) -> bool:
        return bool(self.URL.search(source))

    def load(self, source: str) -> Table:
        sheet_id = self.URL.search(source).group(1)
        gid = m.group(1) if (m := re.search(r"gid=(\d+)", source)) else "0"
        url = f"https://docs.google.com/spreadsheets/d/{sheet_id}/export?format=csv&gid={gid}"
        resp = httpx.get(url, follow_redirects=True, timeout=20)
        resp.raise_for_status()
        return records_to_table(csv.reader(io.StringIO(resp.text)), source)


LOADERS: list[Loader] = [GoogleSheetLoader(), ExcelLoader(), CsvLoader()]


def load(source: str | Path) -> Table:
    src = str(source)
    for loader in LOADERS:
        if loader.accepts(src):
            return loader.load(src)
    raise ValueError(f"Can't open {src}: use .xlsx, .csv or a Google Sheets link")


def save(table: Table, path: str | Path) -> None:
    """Write edits back. Excel files are updated in place (only changed cells), so formatting survives."""
    path = Path(path)
    if path.suffix.lower() not in EXCEL:
        with open(path, "w", newline="", encoding="utf-8-sig") as fh:
            writer = csv.DictWriter(fh, table.headers)
            writer.writeheader()
            writer.writerows(table.rows)
        return
    base = path if path.exists() else Path(table.source)
    if base.suffix.lower() in EXCEL and base.exists():
        wb = openpyxl.load_workbook(base)
    else:
        wb = openpyxl.Workbook()
        wb.active.append(table.headers)
    ws = wb.active
    cols = {str(c.value).strip(): c.column for c in ws[1] if c.value is not None}
    numbers = table.sheet_rows or range(2, len(table.rows) + 2)
    for r, row in zip(numbers, table.rows):
        for header, v in row.items():
            if header in cols and cell_text((cell := ws.cell(r, cols[header])).value) != v:
                cell.value = v
    wb.save(path)


def records_to_table(records: Iterable[list], source: str) -> Table:
    it = iter(records)
    headers = _unique([str(h or "").strip() for h in next(it, [])])
    rows, numbers = [], []
    for n, record in enumerate(it, start=2):
        cells = [str(c).strip() for c in record]
        if any(cells):
            rows.append({h: cells[i] if i < len(cells) else "" for i, h in enumerate(headers)})
            numbers.append(n)
    return Table(headers, rows, source, numbers)


def cell_text(v: object) -> str:
    match v:
        case None:
            return ""
        case bool():
            return str(v).upper()
        case int():
            return str(v)
        case float() if v.is_integer():
            return str(int(v))
        case datetime():
            return v.date().isoformat() if v.time() == time() else v.isoformat(sep=" ")
        case date():
            return v.isoformat()
        case _:
            return str(v).strip()


def _unique(headers: list[str]) -> list[str]:
    seen: dict[str, int] = {}
    out = []
    for i, h in enumerate(headers):
        h = h or f"Column {i + 1}"
        seen[h] = seen.get(h, 0) + 1
        out.append(h if seen[h] == 1 else f"{h} ({seen[h]})")
    return out
