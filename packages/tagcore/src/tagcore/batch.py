"""A loaded sheet: rows with print selection, copy counts and check results."""
from __future__ import annotations

from dataclasses import dataclass, field

from .importers import Table
from .layout import Drawing, layout
from .models import QTY_HEADERS, Design, Issue, Level
from .validate import validate

Job = tuple[Drawing, int]  # a tag and how many copies to print


@dataclass
class Row:
    values: dict[str, str]  # shared with Table.rows, so edits can be saved back
    include: bool = True
    copies: int = 1
    issues: list[Issue] = field(default_factory=list)

    @property
    def level(self) -> Level:
        return max((i.level for i in self.issues), default=Level.OK)

    def issues_for(self, field_name: str) -> list[Issue]:
        return [i for i in self.issues if i.field == field_name]


@dataclass(frozen=True)
class Summary:
    selected: int
    ready: int
    need_fixing: int
    tags: int


@dataclass
class Batch:
    table: Table
    rows: list[Row]
    qty_header: str | None = None  # sheet column holding the copy count, if any

    @classmethod
    def from_table(cls, table: Table) -> Batch:
        qty = next((h for h in table.headers if h.strip().lower() in QTY_HEADERS), None)
        return cls(table, [Row(v, copies=_int(v.get(qty, "")) if qty else 1) for v in table.rows], qty)

    def validate(self, design: Design) -> None:
        for row, issues in zip(self.rows, validate([r.values for r in self.rows], design.fields)):
            row.issues = issues

    def printable(self) -> list[Row]:
        return [r for r in self.rows if r.include and r.copies > 0 and r.level < Level.ERROR]

    def summary(self) -> Summary:
        selected = [r for r in self.rows if r.include]
        ready = self.printable()
        return Summary(len(selected), len(ready), sum(r.level == Level.ERROR for r in selected), sum(r.copies for r in ready))

    def left_off(self, design: Design) -> list[str]:
        """Fields that are on the tag but empty in at least one printable row (kept in print history)."""
        rows = self.printable()
        return [f.name for f in design.fields if f.on_tag and any(not r.values.get(f.source, "").strip() for r in rows)]

    def jobs(self, design: Design, dpi: int) -> list[Job]:
        return [(layout(r.values, design, dpi), r.copies) for r in self.printable()]


def _int(v: str, default: int = 1) -> int:
    try:
        return max(0, int(float(v)))
    except ValueError:
        return default
