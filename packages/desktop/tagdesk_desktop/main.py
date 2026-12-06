"""TagDesk desktop entry point: main window, menus, crash logging."""
from __future__ import annotations

import logging
import sys
from pathlib import Path

from PySide6.QtCore import QUrl
from PySide6.QtGui import QAction, QDesktopServices, QKeySequence
from PySide6.QtWidgets import QApplication, QFileDialog, QInputDialog, QMainWindow, QMessageBox, QTabWidget

from tagcore import save

from . import __version__, updates
from .state import AppState
from .storage import Store, data_dir
from .views.batch_view import SHEETS, BatchView
from .views.column_editor import ColumnEditor
from .views.designer_view import DesignerView
from .workers import submit

log = logging.getLogger("tagdesk")
Btn = QMessageBox.StandardButton


class MainWindow(QMainWindow):
    def __init__(self, state: AppState):
        super().__init__()
        self.state = state
        self.batch_view = BatchView(state)
        tabs = QTabWidget()
        tabs.addTab(self.batch_view, "Batch print")
        tabs.addTab(DesignerView(state), "Tag designer")
        tabs.addTab(ColumnEditor(state), "Columns")
        self.setCentralWidget(tabs)
        self.statusBar()
        self._menus()
        state.batchChanged.connect(self._title)
        self._title()
        self.resize(1200, 760)

    def _menus(self) -> None:
        file = self.menuBar().addMenu("&File")
        for text, key, slot in [("&Open…", QKeySequence.StandardKey.Open, self.batch_view.choose_file),
                                ("&Save", QKeySequence.StandardKey.Save, self.save),
                                ("Save &as…", QKeySequence.StandardKey.SaveAs, lambda: self.save(copy=True)),
                                ("&Quit", QKeySequence.StandardKey.Quit, self.close)]:
            action = QAction(text, self, shortcut=key)
            action.triggered.connect(slot)
            file.addAction(action)
        help_ = self.menuBar().addMenu("&Help")
        help_.addAction("Check for updates…", self.check_updates)
        help_.addAction("About TagDesk", lambda: QMessageBox.about(
            self, "TagDesk", f"TagDesk {__version__}\nData: {data_dir()}"))

    def _title(self) -> None:
        source = self.state.batch.table.source if self.state.batch else ""
        self.setWindowTitle(f"TagDesk – {Path(source).name}" if source else "TagDesk")

    # --- saving --------------------------------------------------------------
    def save(self, copy: bool = False) -> bool:
        if not self.state.batch:
            return True
        table = self.state.batch.table
        path = Path(table.source)
        local = not table.source.startswith("http") and path.exists()
        if local and not copy:
            box = QMessageBox(QMessageBox.Icon.Question, "Save", f"Save your edits to {path.name}?", parent=self)
            overwrite = box.addButton("Overwrite", QMessageBox.ButtonRole.AcceptRole)
            as_copy = box.addButton("Save a copy…", QMessageBox.ButtonRole.ActionRole)
            box.addButton(Btn.Cancel)
            box.exec()
            if box.clickedButton() is as_copy:
                copy = True
            elif box.clickedButton() is not overwrite:
                return False
        if copy or not local:
            suggested = str(path.with_stem(path.stem + " (edited)")) if local else "tags.xlsx"
            target, _ = QFileDialog.getSaveFileName(self, "Save a copy", suggested, SHEETS)
            if not target:
                return False
            path = Path(target)
        try:
            save(table, path)
        except OSError as e:  # e.g. the file is open in Excel
            QMessageBox.warning(self, "Save", f"Couldn't save {path.name}:\n{e}")
            return False
        self.state.dirty = False
        self.statusBar().showMessage(f"Saved {path}", 5000)
        return True

    def closeEvent(self, e) -> None:
        if self.state.dirty:
            answer = QMessageBox.question(self, "Unsaved edits", "Save your edits before closing?",
                                          Btn.Save | Btn.Discard | Btn.Cancel)
            if answer == Btn.Cancel or (answer == Btn.Save and not self.save()):
                e.ignore()
                return
        self.state.save_session()
        e.accept()

    # --- updates -------------------------------------------------------------
    def check_updates(self, silent: bool = False) -> None:
        location = self.state.store.setting("update_location")
        if not location and not silent:
            location, ok = QInputDialog.getText(self, "Updates", "Update folder or URL (holding latest.json):")
            if not ok or not location.strip():
                return
            self.state.store.set_setting("update_location", location := location.strip())
        if location:
            submit(updates.check, location, __version__, on_done=lambda info: self._offer(info, silent),
                   on_failed=lambda e: silent or QMessageBox.warning(self, "Updates", e))

    def _offer(self, info: dict | None, silent: bool) -> None:
        if not info:
            if not silent:
                QMessageBox.information(self, "Updates", "TagDesk is up to date.")
            return
        if QMessageBox.question(self, "Update available", f"TagDesk {info['version']} is available. Install now?") == Btn.Yes:
            QDesktopServices.openUrl(QUrl.fromUserInput(info["installer"]))
            self.close()


def _setup_logging() -> None:
    logging.basicConfig(filename=data_dir() / "tagdesk.log", level=logging.INFO,
                        format="%(asctime)s %(levelname)s %(name)s: %(message)s")

    def excepthook(*exc_info):
        log.critical("Unhandled error", exc_info=exc_info)
        QMessageBox.critical(None, "TagDesk", f"Unexpected error: {exc_info[1]}\nDetails are in {data_dir() / 'tagdesk.log'}")

    sys.excepthook = excepthook


def main() -> None:
    _setup_logging()
    app = QApplication(sys.argv)
    app.setApplicationName("TagDesk")
    state = AppState(Store())
    window = MainWindow(state)
    window.show()
    last = state.store.setting("last_source")
    if last and Path(last).exists():
        window.batch_view.open_source(last)
    window.check_updates(silent=True)
    sys.exit(app.exec())


if __name__ == "__main__":
    main()
