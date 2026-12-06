"""Batch print screen: source picker, company details, editable grid, summary and print bar."""
from __future__ import annotations

from pathlib import Path

from PySide6.QtCore import Qt
from PySide6.QtWidgets import (
    QComboBox, QFileDialog, QHBoxLayout, QHeaderView, QLabel, QLineEdit, QMessageBox, QProgressDialog,
    QPushButton, QTableView, QVBoxLayout, QWidget,
)

from tagcore import Design, PdfRenderer, layout, load

from ..models.rows_model import PREVIEW, RowsModel
from ..printing import PrintSettings, Route, make_route, printer_names
from ..state import AppState
from ..workers import submit
from .company_panel import CompanyPanel
from .preview_dialog import PreviewDialog

SHEETS = "Sheets (*.xlsx *.xlsm *.csv)"
DEFAULT_PRINTER = "(Windows default)"


class PrintBar(QWidget):
    """Printer, route and dpi, saved per PC."""

    def __init__(self, state: AppState, parent=None):
        super().__init__(parent)
        self.state = state
        s = state.print_settings
        self.printer = QComboBox()
        self.printer.addItems([DEFAULT_PRINTER, *printer_names()])
        self.printer.setCurrentText(s.printer or DEFAULT_PRINTER)
        self.route = QComboBox()
        for label, route in [("Driver", Route.DRIVER), ("Raw ZPL", Route.ZPL), ("Raw TSPL", Route.TSPL)]:
            self.route.addItem(label, route)
        self.route.setCurrentIndex(self.route.findData(s.route))
        self.dpi = QComboBox()
        self.dpi.addItems(["203", "300", "600"])
        self.dpi.setCurrentText(str(s.dpi))
        lay = QHBoxLayout(self)
        lay.setContentsMargins(0, 0, 0, 0)
        for label, w in [("Printer", self.printer), ("Route", self.route), ("dpi", self.dpi)]:
            lay.addWidget(QLabel(label))
            lay.addWidget(w)
            w.currentIndexChanged.connect(self._changed)

    def _changed(self) -> None:
        printer = self.printer.currentText()
        self.state.set_print_settings(self.state.print_settings.model_copy(update={
            "printer": "" if printer == DEFAULT_PRINTER else printer,
            "route": self.route.currentData(),
            "dpi": int(self.dpi.currentText()),
        }))


class BatchView(QWidget):
    def __init__(self, state: AppState, parent=None):
        super().__init__(parent)
        self.state = state
        self.setAcceptDrops(True)

        open_btn = QPushButton("Open file…")
        open_btn.clicked.connect(self.choose_file)
        self.link = QLineEdit(placeholderText="…or paste a Google Sheets link and press Enter")
        self.link.returnPressed.connect(lambda: self.open_source(self.link.text().strip()))
        self.source = QLabel("No sheet open. Drop an .xlsx or .csv file here.")
        top = QHBoxLayout()
        top.addWidget(open_btn)
        top.addWidget(self.link, 1)

        self.table = QTableView()
        self.table.setModel(RowsModel(state))
        self.table.clicked.connect(self._clicked)
        self.table.horizontalHeader().setSectionResizeMode(QHeaderView.ResizeMode.Interactive)
        self.table.horizontalHeader().setStretchLastSection(True)
        self.table.verticalHeader().setDefaultSectionSize(24)

        self.summary = QLabel()
        self.pdf_btn = QPushButton("Export PDF…")
        self.pdf_btn.clicked.connect(self.export_pdf)
        self.print_btn = QPushButton("Print")
        self.print_btn.setDefault(True)
        self.print_btn.clicked.connect(self.print_tags)
        bottom = QHBoxLayout()
        bottom.addWidget(self.summary, 1)
        bottom.addWidget(PrintBar(state))
        bottom.addWidget(self.pdf_btn)
        bottom.addWidget(self.print_btn)

        lay = QVBoxLayout(self)
        lay.addLayout(top)
        lay.addWidget(self.source)
        lay.addWidget(CompanyPanel(state))
        lay.addWidget(self.table, 1)
        lay.addLayout(bottom)

        state.batchChanged.connect(self._loaded)
        state.rowsChanged.connect(self._update_summary)
        self._update_summary()

    # --- opening -------------------------------------------------------------
    def choose_file(self) -> None:
        path, _ = QFileDialog.getOpenFileName(self, "Open sheet", "", SHEETS)
        if path:
            self.open_source(path)

    def open_source(self, source: str) -> None:
        if source:
            self.source.setText(f"Loading {source}…")
            submit(load, source, on_done=self.state.open, on_failed=self._failed)

    def dragEnterEvent(self, e) -> None:
        if e.mimeData().hasUrls():
            e.acceptProposedAction()

    def dropEvent(self, e) -> None:
        if urls := e.mimeData().urls():
            self.open_source(urls[0].toLocalFile())

    def _loaded(self) -> None:
        t = self.state.batch.table
        self.source.setText(f"{Path(t.source).name if not t.source.startswith('http') else t.source} · {len(t.rows)} rows")
        self.table.resizeColumnsToContents()
        self._update_summary()

    # --- grid ----------------------------------------------------------------
    def _clicked(self, index) -> None:
        if index.column() == PREVIEW:
            PreviewDialog(self.state, index.row(), self).exec()

    def _update_summary(self) -> None:
        batch = self.state.batch
        if not batch:
            self.summary.setText("")
            self.print_btn.setEnabled(False)
            self.pdf_btn.setEnabled(False)
            return
        s = batch.summary()
        self.summary.setText(f"{s.selected} selected · {s.ready} ready · {s.need_fixing} need fixing · {s.tags} tags")
        self.print_btn.setText(f"Print {s.tags} tags")
        self.print_btn.setEnabled(s.tags > 0)
        self.pdf_btn.setEnabled(s.tags > 0)

    # --- output --------------------------------------------------------------
    def _snapshot(self) -> tuple[list[tuple[dict, int]], Design, int]:
        """Copy what will print, so edits during a background job can't change it."""
        rows = [(dict(r.values), r.copies) for r in self.state.batch.printable()]
        return rows, self.state.design.model_copy(deep=True), self.state.print_settings.dpi

    @staticmethod
    def _layout(rows, design, dpi):
        return [(layout(values, design, dpi), copies) for values, copies in rows]

    def export_pdf(self) -> None:
        path, _ = QFileDialog.getSaveFileName(self, "Export PDF", "tags.pdf", "PDF (*.pdf)")
        if not path:
            return
        rows, design, dpi = self._snapshot()
        submit(lambda: Path(path).write_bytes(PdfRenderer().batch(self._layout(rows, design, dpi))),
               on_done=lambda _: self.window().statusBar().showMessage(f"Saved {path}", 5000),
               on_failed=self._failed)

    def print_tags(self) -> None:
        rows, design, dpi = self._snapshot()
        settings: PrintSettings = self.state.print_settings
        batch, tags = self.state.batch, sum(n for _, n in rows)
        left_off = batch.left_off(self.state.design)
        if left_off and QMessageBox.question(
            self, "Fields left off", f"Some tags will print without: {', '.join(left_off)}.\nPrint anyway?"
        ) != QMessageBox.StandardButton.Yes:
            return
        route = make_route(settings)
        progress = QProgressDialog("Printing…", "Cancel", 0, tags, self)
        progress.setWindowModality(Qt.WindowModality.WindowModal)
        progress.setMinimumDuration(300)

        def done(_):
            progress.close()
            self.state.store.log_print(len(rows), tags, settings.route.value, left_off)
            self.window().statusBar().showMessage(f"Sent {tags} tags to the printer", 5000)

        task = submit(lambda report: route.print(self._layout(rows, design, dpi), report), progress=True,
                      on_done=done, on_failed=lambda e: (progress.close(), self._failed(e)))
        task.signals.progress.connect(lambda n, total: (progress.setMaximum(total), progress.setValue(n)))
        progress.canceled.connect(task.cancel)

    def _failed(self, message: str) -> None:
        self.source.setText("Something went wrong.")
        QMessageBox.warning(self, "TagDesk", message)
