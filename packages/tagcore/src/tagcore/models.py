"""Domain model. A Design (columns + template + company) fully decides how a tag looks."""
from __future__ import annotations

from dataclasses import dataclass
from enum import IntEnum, StrEnum

from pydantic import BaseModel, Field as _F


class FieldType(StrEnum):
    TEXT = "text"
    NUMBER = "number"
    DATE = "date"
    BARCODE = "barcode"


class Field(BaseModel):
    """One sheet column, as shown in the grid and printed on the tag."""

    name: str
    source: str  # header in the sheet
    label: str = ""  # printed before the value, e.g. "MRP"
    type: FieldType = FieldType.TEXT
    on_tag: bool = True
    caps: bool = False
    required: bool = False
    length: int | None = None  # exact length, e.g. 12-digit SKUs


class ColumnSet(BaseModel):
    name: str = "Default"
    fields: list[Field] = _F(default_factory=list)


class Align(StrEnum):
    LEFT = "left"
    CENTER = "center"
    RIGHT = "right"


class Slot(StrEnum):
    """Where a section sits on its line: full width, or the left/right half."""

    FULL = "full"
    LEFT = "left"
    RIGHT = "right"


class Orientation(StrEnum):
    PORTRAIT = "portrait"
    LANDSCAPE = "landscape"


COMPANY, CARE, BARCODE = "@company", "@care", "@barcode"
SPECIAL_SECTIONS = {COMPANY: "Company", CARE: "Customer care", BARCODE: "Barcode"}

# Label stock, short side × long side in mm.
PRESETS: dict[str, tuple[float, float]] = {
    "30 × 55 mm": (30, 55),
    "25 × 50 mm": (25, 50),
    "38 × 25 mm": (25, 38),
    "50 × 100 mm": (50, 100),
}


class Section(BaseModel):
    key: str  # a field name or one of SPECIAL_SECTIONS
    visible: bool = True
    align: Align = Align.LEFT
    slot: Slot = Slot.FULL
    size_pt: float = 6.0
    bold: bool = False


class Template(BaseModel):
    name: str = "Default"
    width_mm: float = 30
    height_mm: float = 55
    orientation: Orientation = Orientation.PORTRAIT
    padding_mm: float = 1.5
    barcode_height_mm: float = 8.0
    min_font_pt: float = 4.0
    sections: list[Section] = _F(default_factory=list)

    @property
    def page_size(self) -> tuple[float, float]:
        short, long_ = sorted((self.width_mm, self.height_mm))
        return (short, long_) if self.orientation == Orientation.PORTRAIT else (long_, short)

    def sync(self, fields: list[Field]) -> None:
        """One section per field plus the special ones; keeps existing order and styling."""
        keys = [f.name for f in fields] + list(SPECIAL_SECTIONS)
        self.sections = [s for s in self.sections if s.key in keys]
        have = {s.key for s in self.sections}
        self.sections += [Section(key=k) for k in keys if k not in have]


class Company(BaseModel):
    manufacturer: str = ""
    marketer: str = ""
    customer_care: str = ""
    website: str = ""

    def lines(self, key: str) -> list[str]:
        pairs = {
            COMPANY: [("Mfd by", self.manufacturer), ("Marketed by", self.marketer)],
            CARE: [("Customer care", self.customer_care), ("", self.website)],
        }[key]
        return [f"{k}: {v}" if k else v for k, v in pairs if v.strip()]


QTY_HEADERS = {"qty", "quantity", "copies", "labels"}
_GUESSES: list[tuple[FieldType, tuple[str, ...]]] = [
    (FieldType.BARCODE, ("sku", "barcode", "ean", "upc", "gtin")),
    (FieldType.DATE, ("date", "mfd", "mfg", "exp", "best before")),
    (FieldType.NUMBER, ("mrp", "price", "weight")),
]


def guess_field(header: str) -> Field:
    low = header.strip().lower()
    ftype = next((t for t, words in _GUESSES if any(w in low for w in words)), FieldType.TEXT)
    label = "" if ftype == FieldType.BARCODE or any(w in low for w in ("name", "product")) else header
    return Field(
        name=header,
        source=header,
        label=label,
        type=ftype,
        required=ftype == FieldType.BARCODE or "name" in low or "product" in low,
    )


class Design(BaseModel):
    fields: list[Field] = _F(default_factory=list)
    template: Template = _F(default_factory=Template)
    company: Company = _F(default_factory=Company)

    def field(self, name: str) -> Field | None:
        return next((f for f in self.fields if f.name == name), None)

    @property
    def barcode_field(self) -> Field | None:
        return next((f for f in self.fields if f.type == FieldType.BARCODE), None)

    @classmethod
    def from_headers(cls, headers: list[str]) -> Design:
        """A sensible starting design: product name bold on top, barcode centred, company small."""
        fields = [guess_field(h) for h in headers if h and h.strip().lower() not in QTY_HEADERS]  # qty = copies
        design = cls(fields=fields)
        design.template.sync(fields)
        for s in design.template.sections:
            f = design.field(s.key)
            if f and f.required and f.type != FieldType.BARCODE:
                s.bold, s.size_pt = True, 7.0
            elif f and f.type == FieldType.BARCODE:
                s.visible = False  # printed under the bars instead
            elif s.key == BARCODE:
                s.align = Align.CENTER
            elif s.key in (COMPANY, CARE):
                s.size_pt = 5.0
        return design


class Level(IntEnum):
    OK = 0
    WARN = 1  # amber
    ERROR = 2  # red: row can't print


@dataclass(frozen=True)
class Issue:
    level: Level
    message: str
    field: str | None = None
