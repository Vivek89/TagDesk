"""Row checks. Each rule is a small generator; add one by appending to RULES.

ERROR (red) stops a row printing; WARN (amber) is shown but prints.
"""
from __future__ import annotations

from collections import Counter
from collections.abc import Callable, Iterator
from datetime import datetime

from .barcode import BarcodeError, code128
from .models import Field, FieldType, Issue, Level

Rows = list[dict[str, str]]
Rule = Callable[[Rows, list[Field]], Iterator[tuple[int, Issue]]]
DATE_FORMATS = ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%d.%m.%Y", "%m/%Y", "%m-%Y", "%b %Y", "%b-%Y", "%Y-%m-%d %H:%M:%S")


def value(row: dict[str, str], f: Field) -> str:
    return row.get(f.source, "").strip()


def required(rows: Rows, fields: list[Field]):
    for i, row in enumerate(rows):
        for f in fields:
            if f.required and not value(row, f):
                yield i, Issue(Level.ERROR, f"{f.name} is required", f.name)


def formats(rows: Rows, fields: list[Field]):
    for i, row in enumerate(rows):
        for f in fields:
            v = value(row, f)
            if not v:
                continue
            if f.length and len(v) != f.length:
                yield i, Issue(Level.ERROR, f"{f.name} must be {f.length} characters (has {len(v)})", f.name)
            if f.type == FieldType.NUMBER and not _is_number(v):
                yield i, Issue(Level.ERROR, f"{f.name} is not a number", f.name)
            elif f.type == FieldType.DATE and not _is_date(v):
                yield i, Issue(Level.WARN, f"{f.name} doesn't look like a date", f.name)
            elif f.type == FieldType.BARCODE:
                try:
                    code128(v)
                except BarcodeError as e:
                    yield i, Issue(Level.ERROR, str(e), f.name)


def left_off(rows: Rows, fields: list[Field]):
    for i, row in enumerate(rows):
        for f in fields:
            if f.on_tag and not f.required and not value(row, f):
                yield i, Issue(Level.WARN, f"{f.name} is empty and will be left off the tag", f.name)


def duplicates(rows: Rows, fields: list[Field]):
    for f in (f for f in fields if f.type == FieldType.BARCODE):
        counts = Counter(v for row in rows if (v := value(row, f)))
        for i, row in enumerate(rows):
            if counts[value(row, f)] > 1:
                yield i, Issue(Level.WARN, f"{f.name} {value(row, f)} appears more than once", f.name)


RULES: list[Rule] = [required, formats, left_off, duplicates]


def validate(rows: Rows, fields: list[Field], rules: list[Rule] = RULES) -> list[list[Issue]]:
    issues: list[list[Issue]] = [[] for _ in rows]
    for rule in rules:
        for i, issue in rule(rows, fields):
            issues[i].append(issue)
    return issues


def _is_number(v: str) -> bool:
    try:
        float(v.lstrip("₹$€£ ").replace(",", ""))
        return True
    except ValueError:
        return False


def _is_date(v: str) -> bool:
    for fmt in DATE_FORMATS:
        try:
            datetime.strptime(v, fmt)
            return True
        except ValueError:
            pass
    return False
