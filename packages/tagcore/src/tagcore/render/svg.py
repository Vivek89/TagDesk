from xml.sax.saxutils import escape

from ..layout import PT_MM, Bars, Drawing, Text, font_name
from ..models import Align
from .base import Renderer

_ANCHOR = {Align.LEFT: "start", Align.CENTER: "middle", Align.RIGHT: "end"}


class SvgRenderer(Renderer):
    """One tag as SVG, in mm units (used for on-screen previews)."""

    def __init__(self, border: bool = True):
        self.border, self.out = border, []

    def start(self, d: Drawing, copies: int) -> None:
        w, h = d.width_mm, d.height_mm
        stroke = "#bbb" if self.border else "none"
        self.out = [
            f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}mm" height="{h}mm" viewBox="0 0 {w} {h}">',
            f'<rect width="{w}" height="{h}" fill="white" stroke="{stroke}" stroke-width="0.2"/>',
        ]

    def text(self, t: Text) -> None:
        weight = "bold" if t.bold else "normal"
        self.out.append(
            f'<text x="{t.anchor:.3f}" y="{t.y:.3f}" font-family="{font_name(False)}, Arial, sans-serif" '
            f'font-size="{t.size_pt * PT_MM:.3f}" font-weight="{weight}" text-anchor="{_ANCHOR[t.align]}">'
            f"{escape(t.text)}</text>"
        )

    def bars(self, b: Bars) -> None:
        for start, n in b.runs():
            self.out.append(
                f'<rect x="{b.x + start * b.module:.4f}" y="{b.y:.3f}" width="{n * b.module:.4f}" height="{b.h:.3f}"/>'
            )

    def finish(self, d: Drawing, copies: int) -> None:
        self.out.append("</svg>")

    def result(self) -> bytes:
        return "\n".join(self.out).encode()


def to_svg(d: Drawing, border: bool = True) -> str:
    r = SvgRenderer(border)
    r.page(d)
    return r.result().decode()
