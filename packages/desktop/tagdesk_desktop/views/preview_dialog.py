from PySide6.QtCore import Qt
from PySide6.QtGui import QColor
from PySide6.QtWidgets import (
    QCheckBox, QDialog, QDoubleSpinBox, QHBoxLayout, QLabel, QListWidget, QListWidgetItem, QPushButton,
    QScrollArea, QVBoxLayout,
)

from tagcore import Level

from ..state import AppState
from .widgets import TagPreview

ISSUE_COLORS = {Level.ERROR: QColor("#b42318"), Level.WARN: QColor("#b54708")}


class PreviewDialog(QDialog):
    """Full-size tag with its issues; step through rows and include/exclude them."""

    def __init__(self, state: AppState, row: int, parent=None):
        super().__init__(parent)
        self.state, self.row = state, row
        self.resize(560, 640)

        self.preview = TagPreview(zoom=3)
        scroll = QScrollArea()
        scroll.setWidget(self.preview)
        scroll.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.zoom = QDoubleSpinBox(minimum=1, maximum=8, singleStep=0.5, value=3, suffix="×")
        self.zoom.valueChanged.connect(self._set_zoom)
        self.issues = QListWidget()
        self.issues.setMaximumHeight(120)
        self.include = QCheckBox("Include in print")
        self.include.toggled.connect(lambda on: self.state.set_include(self.row, on))
        self.position = QLabel()
        prev_btn, next_btn = QPushButton("◀ Previous"), QPushButton("Next ▶")
        prev_btn.clicked.connect(lambda: self.show_row(self.row - 1))
        next_btn.clicked.connect(lambda: self.show_row(self.row + 1))

        bar = QHBoxLayout()
        for w in (prev_btn, self.position, next_btn):
            bar.addWidget(w)
        bar.addStretch()
        bar.addWidget(QLabel("Zoom"))
        bar.addWidget(self.zoom)
        lay = QVBoxLayout(self)
        lay.addWidget(scroll, 1)
        lay.addWidget(self.issues)
        lay.addWidget(self.include)
        lay.addLayout(bar)
        self.show_row(row)

    def _set_zoom(self, zoom: float) -> None:
        self.preview.zoom = zoom
        self.show_row(self.row)

    def show_row(self, row: int) -> None:
        rows = self.state.batch.rows
        self.row = max(0, min(row, len(rows) - 1))
        r, drawing = rows[self.row], self.state.drawing(self.row)
        self.preview.show_drawing(drawing)
        self.position.setText(f"Row {self.row + 1} of {len(rows)}")
        self.setWindowTitle(f"Preview – row {self.row + 1}")
        self.include.blockSignals(True)
        self.include.setChecked(r.include)
        self.include.blockSignals(False)
        self.issues.clear()
        for issue in r.issues + drawing.issues:
            item = QListWidgetItem(("✖ " if issue.level == Level.ERROR else "⚠ ") + issue.message)
            item.setForeground(ISSUE_COLORS[issue.level])
            self.issues.addItem(item)
        if not self.issues.count():
            self.issues.addItem("✔ Ready to print")
