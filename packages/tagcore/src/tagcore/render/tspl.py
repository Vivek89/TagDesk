from ..layout import ASCENT, LINE, PT_MM, Bars, Drawing, Text
from ..models import Align
from .base import DotRenderer

_ALIGN = {Align.LEFT: 1, Align.CENTER: 2, Align.RIGHT: 3}


class TsplRenderer(DotRenderer):
    """TSC TSPL/TSPL2. Text uses the scalable font "0", sized in points."""

    def start(self, d: Drawing, copies: int) -> None:
        self.out += [f"SIZE {d.width_mm} mm,{d.height_mm} mm", "GAP 2 mm,0 mm", "DIRECTION 1"]
        if self.darkness is not None:
            self.out.append(f"DENSITY {self.darkness}")
        if self.speed:
            self.out.append(f"SPEED {self.speed}")
        self.out.append("CLS")

    def text(self, t: Text) -> None:
        size = t.size_pt * PT_MM
        top, h, pt = self.dots(t.y - size * ASCENT), self.dots(size * LINE), round(t.size_pt)
        text = t.text.replace('"', '\\["]')
        self.out.append(f'BLOCK {self.dots(t.x)},{top},{self.dots(t.w)},{h},"0",0,{pt},{pt},0,{_ALIGN[t.align]},"{text}"')

    def bars(self, b: Bars) -> None:
        self.out += [f"BAR {x},{y},{w},{h}" for x, y, w, h in self.bar_rects(b)]

    def finish(self, d: Drawing, copies: int) -> None:
        self.out.append(f"PRINT 1,{copies}")

    def result(self) -> bytes:
        return ("\r\n".join(self.out) + "\r\n").encode()
