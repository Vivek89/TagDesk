from ..layout import ASCENT, PT_MM, Bars, Drawing, Text
from .base import DotRenderer


class ZplRenderer(DotRenderer):
    """Zebra ZPL II. The printer counts copies itself (^PQ)."""

    def start(self, d: Drawing, copies: int) -> None:
        self.out += ["^XA", "^CI28", f"^PW{self.dots(d.width_mm)}", f"^LL{self.dots(d.height_mm)}", "^LH0,0"]
        if self.darkness is not None:
            self.out.append(f"~SD{self.darkness:02d}")
        if self.speed:
            self.out.append(f"^PR{self.speed}")

    def text(self, t: Text) -> None:
        size = t.size_pt * PT_MM
        h, top = self.dots(size), self.dots(t.y - size * ASCENT)
        just = t.align.value[0].upper()
        self.out.append(f"^FO{self.dots(t.x)},{top}^A0N,{h},{h}^FB{self.dots(t.w)},1,0,{just}^FH_^FD{_escape(t.text)}^FS")

    def bars(self, b: Bars) -> None:
        self.out += [f"^FO{x},{y}^GB{w},{h},{w}^FS" for x, y, w, h in self.bar_rects(b)]

    def finish(self, d: Drawing, copies: int) -> None:
        self.out += [f"^PQ{copies}", "^XZ"]

    def result(self) -> bytes:
        return ("\n".join(self.out) + "\n").encode()


def _escape(text: str) -> str:
    return text.replace("_", "_5F").replace("^", "_5E").replace("~", "_7E")
