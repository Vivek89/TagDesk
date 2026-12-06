from PySide6.QtCore import QPointF, QRectF, Qt
from PySide6.QtGui import QFont, QFontMetricsF, QPainter

from tagcore import Align, Bars, Renderer, Text
from tagcore.layout import PT_MM


class QtRenderer(Renderer):
    """Draws a tag with QPainter at the device's resolution, so bars land on whole dots."""

    def __init__(self, painter: QPainter, px_per_mm: float):
        self.p, self.k = painter, px_per_mm

    def text(self, t: Text) -> None:
        font = QFont("Arial")
        font.setPixelSize(max(1, round(t.size_pt * PT_MM * self.k)))
        font.setBold(t.bold)
        self.p.setFont(font)
        width = QFontMetricsF(font).horizontalAdvance(t.text)
        x = t.anchor * self.k - {Align.LEFT: 0, Align.CENTER: width / 2, Align.RIGHT: width}[t.align]
        self.p.drawText(QPointF(x, t.y * self.k), t.text)

    def bars(self, b: Bars) -> None:
        for start, n in b.runs():
            rect = QRectF((b.x + start * b.module) * self.k, b.y * self.k, n * b.module * self.k, b.h * self.k)
            self.p.fillRect(rect, Qt.GlobalColor.black)

    def result(self) -> bytes:
        return b""
