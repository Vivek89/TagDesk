"""Small reusable widgets."""
from __future__ import annotations

from collections.abc import Callable
from pathlib import Path

from PySide6.QtCore import QByteArray, Qt
from PySide6.QtSvgWidgets import QSvgWidget
from PySide6.QtWidgets import (
    QComboBox, QFileDialog, QHBoxLayout, QInputDialog, QMessageBox, QPushButton, QStyledItemDelegate, QWidget,
)

from tagcore import Drawing, to_svg

from ..storage import Repo


class TagPreview(QSvgWidget):
    """Shows a tag at real size (30 mm = 30 mm on a calibrated screen) times zoom."""

    def __init__(self, zoom: float = 1.0, parent=None):
        super().__init__(parent)
        self.zoom = zoom

    def show_drawing(self, d: Drawing, svg: str | None = None) -> None:
        self.load(QByteArray((svg or to_svg(d)).encode()))
        px_per_mm = self.logicalDpiX() / 25.4 * self.zoom
        self.setFixedSize(round(d.width_mm * px_per_mm), round(d.height_mm * px_per_mm))


class ComboDelegate(QStyledItemDelegate):
    """Edits a cell with a drop-down; options are looked up each time the editor opens."""

    def __init__(self, options: Callable[[], list[str]], parent=None):
        super().__init__(parent)
        self.options = options

    def createEditor(self, parent, option, index):
        combo = QComboBox(parent)
        combo.addItems(self.options())
        return combo

    def setEditorData(self, editor, index):
        editor.setCurrentText(index.data(Qt.ItemDataRole.EditRole))

    def setModelData(self, editor, model, index):
        model.setData(index, editor.currentText(), Qt.ItemDataRole.EditRole)


class LibraryBar(QWidget):
    """Load / save / delete named items in a Repo, plus JSON export and import."""

    def __init__(self, repo: Repo, current: Callable[[], object], apply: Callable[[object], None], parent=None):
        super().__init__(parent)
        self.repo, self.current, self.apply = repo, current, apply
        self.combo = QComboBox()
        self.combo.setMinimumWidth(140)
        lay = QHBoxLayout(self)
        lay.setContentsMargins(0, 0, 0, 0)
        lay.addWidget(self.combo, 1)
        for text, slot in [("Load", self.load), ("Save as…", self.save), ("Delete", self.delete),
                           ("Export…", self.export), ("Import…", self.import_)]:
            button = QPushButton(text)
            button.clicked.connect(slot)
            lay.addWidget(button)
        self.refresh()

    def refresh(self) -> None:
        self.combo.clear()
        self.combo.addItems(self.repo.names())

    def load(self) -> None:
        if item := self.repo.get(self.combo.currentText()):
            self.apply(item)

    def save(self) -> None:
        item = self.current()
        name, ok = QInputDialog.getText(self, "Save", "Name:", text=item.name)
        if ok and name.strip():
            item.name = name.strip()
            self.repo.put(item)
            self.refresh()
            self.combo.setCurrentText(item.name)

    def delete(self) -> None:
        name = self.combo.currentText()
        if name and QMessageBox.question(self, "Delete", f"Delete '{name}'?") == QMessageBox.StandardButton.Yes:
            self.repo.delete(name)
            self.refresh()

    def export(self) -> None:
        item = self.current()
        path, _ = QFileDialog.getSaveFileName(self, "Export", f"{item.name}.json", "JSON (*.json)")
        if path:
            Path(path).write_text(item.model_dump_json(indent=2), encoding="utf-8")

    def import_(self) -> None:
        path, _ = QFileDialog.getOpenFileName(self, "Import", "", "JSON (*.json)")
        if path:
            try:
                item = self.repo.import_json(path)
            except ValueError as e:
                QMessageBox.warning(self, "Import", f"Not a valid file:\n{e}")
                return
            self.refresh()
            self.apply(item)
