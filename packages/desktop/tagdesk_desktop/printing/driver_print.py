from PySide6.QtCore import QMarginsF, QSizeF
from PySide6.QtGui import QPageLayout, QPageSize, QPainter
from PySide6.QtPrintSupport import QPrinter

from tagcore import Drawing, Job

from .painter import QtRenderer


class DriverRoute:
    """Any installed Windows printer driver: custom page size in mm, zero margins, one tag per page."""

    def __init__(self, printer_name: str = "", output_file: str | None = None):
        self.printer_name, self.output_file = printer_name, output_file

    def print(self, jobs: list[Job], report) -> None:
        if not jobs:
            return
        printer = QPrinter(QPrinter.PrinterMode.HighResolution)
        if self.output_file:
            printer.setOutputFormat(QPrinter.OutputFormat.PdfFormat)
            printer.setOutputFileName(self.output_file)
        elif self.printer_name:
            printer.setPrinterName(self.printer_name)
        printer.setFullPage(True)
        printer.setDocName("TagDesk")

        painter, total, done = QPainter(), sum(n for _, n in jobs), 0
        try:
            for drawing, copies in jobs:
                printer.setPageLayout(_page_layout(drawing))
                for _ in range(copies):
                    if painter.isActive():
                        printer.newPage()
                    elif not painter.begin(printer):
                        raise RuntimeError(f"Could not start printing on {self.printer_name or 'the default printer'}")
                    QtRenderer(painter, printer.resolution() / 25.4).page(drawing)
                    done += 1
                    if not report(done, total):
                        printer.abort()
                        return
        finally:
            if painter.isActive():
                painter.end()


def _page_layout(d: Drawing) -> QPageLayout:
    size = QPageSize(QSizeF(d.width_mm, d.height_mm), QPageSize.Unit.Millimeter, "TagDesk",
                     QPageSize.SizeMatchPolicy.ExactMatch)
    return QPageLayout(size, QPageLayout.Orientation.Portrait, QMarginsF(0, 0, 0, 0))
