from io import BytesIO

from reportlab.lib.units import mm
from reportlab.pdfgen.canvas import Canvas

from ..layout import Bars, Drawing, Text, font_name
from ..models import Align
from .base import Renderer


class PdfRenderer(Renderer):
    """One PDF page per printed tag, at exactly the label size."""

    def __init__(self):
        self.buf = BytesIO()
        self.canvas = Canvas(self.buf, pageCompression=1)
        self.h = 0.0

    def page(self, d: Drawing, copies: int = 1) -> None:
        for _ in range(copies):
            super().page(d, 1)

    def start(self, d: Drawing, copies: int) -> None:
        self.h = d.height_mm
        self.canvas.setPageSize((d.width_mm * mm, d.height_mm * mm))

    def text(self, t: Text) -> None:
        c = self.canvas
        c.setFont(font_name(t.bold), t.size_pt)
        draw = {Align.LEFT: c.drawString, Align.CENTER: c.drawCentredString, Align.RIGHT: c.drawRightString}
        draw[t.align](t.anchor * mm, (self.h - t.y) * mm, t.text)

    def bars(self, b: Bars) -> None:
        for start, n in b.runs():
            x = (b.x + start * b.module) * mm
            self.canvas.rect(x, (self.h - b.y - b.h) * mm, n * b.module * mm, b.h * mm, stroke=0, fill=1)

    def finish(self, d: Drawing, copies: int) -> None:
        self.canvas.showPage()

    def result(self) -> bytes:
        self.canvas.save()
        return self.buf.getvalue()
