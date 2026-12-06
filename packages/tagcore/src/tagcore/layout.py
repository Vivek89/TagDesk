"""Lay out one row as a Drawing: device-independent primitives in mm (origin top-left).

Every renderer (SVG, PDF, ZPL, TSPL, QPainter) draws the same Drawing, so all outputs match.
"""
from __future__ import annotations

import re
from collections.abc import Iterator
from dataclasses import dataclass, field

from reportlab.pdfbase.pdfmetrics import stringWidth

from .barcode import BarcodeError, code128
from .models import BARCODE, CARE, COMPANY, Align, Design, Issue, Level, Section, Slot, Template

PT_MM = 25.4 / 72
LINE = 1.2  # line height as a multiple of font size
ASCENT = 0.72  # share of the font size above the baseline
HALF_GAP_MM = 0.5  # half the gap between left and right halves
QUIET = 10  # quiet-zone modules each side of the bars
MAX_GAP_MM = 1.5


@dataclass(frozen=True)
class Text:
    x: float  # (x, w) is the box the text is aligned in
    y: float  # baseline
    w: float
    size_pt: float
    text: str
    align: Align = Align.LEFT
    bold: bool = False

    @property
    def anchor(self) -> float:
        return {Align.LEFT: self.x, Align.CENTER: self.x + self.w / 2, Align.RIGHT: self.x + self.w}[self.align]


@dataclass(frozen=True)
class Bars:
    x: float
    y: float
    h: float
    module: float  # bar unit width, a whole number of printer dots
    pattern: str

    def runs(self) -> Iterator[tuple[int, int]]:
        """(start, length) of each bar, in modules."""
        for m in re.finditer("1+", self.pattern):
            yield m.start(), m.end() - m.start()


@dataclass
class Drawing:
    width_mm: float
    height_mm: float
    items: list[Text | Bars] = field(default_factory=list)
    issues: list[Issue] = field(default_factory=list)


def font_name(bold: bool) -> str:
    return "Helvetica-Bold" if bold else "Helvetica"


def text_width(text: str, size_pt: float, bold: bool = False) -> float:
    return stringWidth(text, font_name(bold), size_pt) * PT_MM


@dataclass
class _Cell:
    section: Section
    text: str


@dataclass
class _Line:
    cells: list[_Cell]
    pattern: str = ""  # set for a barcode line


def layout(values: dict[str, str], design: Design, dpi: int = 300) -> Drawing:
    t = design.template
    w, h = t.page_size
    d = Drawing(w, h)
    lines = _collect(values, design, d)
    box_w, box_h = w - 2 * t.padding_mm, h - 2 * t.padding_mm

    scale = 1.0
    while _total(lines, t, scale) > box_h and scale > 0.2:
        scale *= 0.95  # shrink all text together until it fits
    total = _total(lines, t, scale)
    if total > box_h + 1e-6:
        d.issues.append(Issue(Level.WARN, "Content is taller than the tag; reduce sections or padding"))
    gap = min(MAX_GAP_MM, (box_h - total) / (len(lines) - 1)) if len(lines) > 1 and total < box_h else 0

    y = t.padding_mm
    for line in lines:
        lh = _height(line, t, scale)
        if line.pattern:
            _place_barcode(line, y, t, scale, dpi, d)
        else:
            _place_text(line, y, lh, t, scale, box_w, d)
        y += lh + gap
    return d


def _collect(values: dict[str, str], design: Design, d: Drawing) -> list[_Line]:
    lines: list[_Line] = []
    for s in design.template.sections:
        if not s.visible:
            continue
        if s.key == BARCODE:
            bf = design.barcode_field
            if bf and (v := values.get(bf.source, "").strip()):
                try:
                    lines.append(_Line([_Cell(s, v)], code128(v)))
                except BarcodeError as e:
                    d.issues.append(Issue(Level.ERROR, str(e), bf.name))
            continue
        for text in _texts(s, values, design):
            cell, prev = _Cell(s, text), lines[-1] if lines else None
            pairs = prev and not prev.pattern and len(prev.cells) == 1 and prev.cells[0].section.slot == Slot.LEFT
            if s.slot == Slot.RIGHT and pairs:
                prev.cells.append(cell)
            else:
                lines.append(_Line([cell]))
    return lines


def _texts(s: Section, values: dict[str, str], design: Design) -> list[str]:
    if s.key in (COMPANY, CARE):
        return design.company.lines(s.key)
    f = design.field(s.key)
    v = values.get(f.source, "").strip() if f and f.on_tag else ""
    if not v:
        return []
    v = v.upper() if f.caps else v
    return [f"{f.label}: {v}" if f.label else v]


def _size(s: Section, t: Template, scale: float) -> float:
    return max(t.min_font_pt, s.size_pt * scale)


def _height(line: _Line, t: Template, scale: float) -> float:
    text = max(_size(c.section, t, scale) for c in line.cells) * LINE * PT_MM
    return text + (t.barcode_height_mm if line.pattern else 0)


def _total(lines: list[_Line], t: Template, scale: float) -> float:
    return sum(_height(line, t, scale) for line in lines)


def _place_text(line: _Line, y: float, lh: float, t: Template, scale: float, box_w: float, d: Drawing) -> None:
    for cell in line.cells:
        s = cell.section
        x, w = t.padding_mm, box_w
        if s.slot == Slot.LEFT:
            w = box_w / 2 - HALF_GAP_MM
        elif s.slot == Slot.RIGHT:
            x, w = t.padding_mm + box_w / 2 + HALF_GAP_MM, box_w / 2 - HALF_GAP_MM
        size, text = _fit(cell.text, _size(s, t, scale), w, s.bold, t.min_font_pt)
        if text != cell.text:
            d.issues.append(Issue(Level.WARN, f"'{cell.text}' is cut off; it doesn't fit the tag", s.key))
        baseline = y + lh / 2 + size * PT_MM * ASCENT / 2
        d.items.append(Text(x, baseline, w, size, text, s.align, s.bold))


def _fit(text: str, size: float, w: float, bold: bool, minimum: float) -> tuple[float, str]:
    """Shrink to fit the width; below the minimum size, truncate with an ellipsis."""
    width = text_width(text, size, bold)
    if width <= w:
        return size, text
    size = size * w / width
    if size >= minimum:
        return size, text
    while text and text_width(text + "…", minimum, bold) > w:
        text = text[:-1]
    return minimum, text + "…"


def _place_barcode(line: _Line, y: float, t: Template, scale: float, dpi: int, d: Drawing) -> None:
    cell, w = line.cells[0], t.page_size[0]
    dot = 25.4 / dpi
    modules = len(line.pattern)
    module = int((w - 2 * t.padding_mm) / (modules + 2 * QUIET) / dot) * dot
    if module < dot:  # allow the quiet zone to use the padding
        module = int(w / (modules + 2 * QUIET) / dot) * dot
    if module < dot:
        d.issues.append(Issue(Level.ERROR, f"Barcode is too wide for this tag at {dpi} dpi", BARCODE))
        return
    bw = module * modules
    x = {
        Align.LEFT: t.padding_mm + QUIET * module,
        Align.CENTER: (w - bw) / 2,
        Align.RIGHT: w - t.padding_mm - QUIET * module - bw,
    }[cell.section.align]
    x = max(QUIET * module, min(x, w - QUIET * module - bw))
    d.items.append(Bars(round(x / dot) * dot, y, t.barcode_height_mm, module, line.pattern))
    size, text = _fit(cell.text, _size(cell.section, t, scale), w - 2 * t.padding_mm, False, t.min_font_pt)
    baseline = y + t.barcode_height_mm + size * PT_MM * (LINE - 1 + ASCENT)
    d.items.append(Text(t.padding_mm, baseline, w - 2 * t.padding_mm, size, text, Align.CENTER))
