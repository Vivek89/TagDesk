"""Column editor: rename, tag label, source column, type, length, on tag, CAPS, required, order."""
from PySide6.QtWidgets import QHBoxLayout, QHeaderView, QPushButton, QTableView, QVBoxLayout, QWidget

from tagcore import ColumnSet, FieldType

from ..models.fields_model import SOURCE, TYPE, FieldsModel
from ..state import AppState
from .widgets import ComboDelegate, LibraryBar


class ColumnEditor(QWidget):
    def __init__(self, state: AppState, parent=None):
        super().__init__(parent)
        self.state = state
        self.model = FieldsModel(state)
        self.table = QTableView()
        self.table.setModel(self.model)
        self.table.setSelectionBehavior(QTableView.SelectionBehavior.SelectRows)
        self.table.horizontalHeader().setSectionResizeMode(QHeaderView.ResizeMode.Stretch)
        headers = lambda: state.batch.table.headers if state.batch else [f.source for f in state.design.fields]
        self.table.setItemDelegateForColumn(SOURCE, ComboDelegate(headers, self))
        self.table.setItemDelegateForColumn(TYPE, ComboDelegate(lambda: [t.value for t in FieldType], self))

        library = LibraryBar(state.store.columns, lambda: ColumnSet(name="Columns", fields=state.design.fields),
                             self._apply)
        buttons = QHBoxLayout()
        for text, slot in [("Add column", self.model.add), ("Remove", lambda: self.model.remove(self._row())),
                           ("↑", lambda: self._move(-1)), ("↓", lambda: self._move(1))]:
            button = QPushButton(text)
            button.clicked.connect(slot)
            buttons.addWidget(button)
        buttons.addStretch()

        lay = QVBoxLayout(self)
        lay.addWidget(library)
        lay.addWidget(self.table, 1)
        lay.addLayout(buttons)

    def _row(self) -> int:
        return self.table.currentIndex().row()

    def _move(self, delta: int) -> None:
        to = self.model.move(self._row(), delta)
        self.table.selectRow(to)

    def _apply(self, columns: ColumnSet) -> None:
        self.state.design.fields = [f.model_copy() for f in columns.fields]
        self.state.design_edited()
