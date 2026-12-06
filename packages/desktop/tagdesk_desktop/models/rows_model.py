"""Grid model over the batch: include checkbox, Preview link, Qty, then one column per field."""
from PySide6.QtCore import QAbstractTableModel, QModelIndex, Qt
from PySide6.QtGui import QColor

from tagcore import Level

from ..state import AppState

R = Qt.ItemDataRole
INCLUDE, PREVIEW, QTY = range(3)
FIXED = ["Print", "", "Qty"]
COLORS = {Level.ERROR: QColor("#f6c4c4"), Level.WARN: QColor("#fbe2b0")}


class RowsModel(QAbstractTableModel):
    def __init__(self, state: AppState):
        super().__init__()
        self.state = state
        state.batchChanged.connect(self._reset)
        state.designChanged.connect(self._reset)
        state.rowsChanged.connect(self._refresh)

    @property
    def fields(self):
        return self.state.design.fields

    def rowCount(self, parent=QModelIndex()) -> int:
        return len(self.state.batch.rows) if self.state.batch and not parent.isValid() else 0

    def columnCount(self, parent=QModelIndex()) -> int:
        return len(FIXED) + len(self.fields)

    def headerData(self, section, orientation, role=R.DisplayRole):
        if role != R.DisplayRole:
            return None
        if orientation == Qt.Orientation.Vertical:
            return str(section + 1)
        return FIXED[section] if section < len(FIXED) else self.fields[section - len(FIXED)].name

    def data(self, index, role=R.DisplayRole):
        row, col = self.state.batch.rows[index.row()], index.column()
        if col == INCLUDE:
            if role == R.CheckStateRole:
                return Qt.CheckState.Checked if row.include else Qt.CheckState.Unchecked
            if role == R.BackgroundRole:
                return COLORS.get(row.level)
            if role == R.ToolTipRole and row.issues:
                return "\n".join(i.message for i in row.issues)
            return None
        if col == PREVIEW:
            return {R.DisplayRole: "Preview", R.ForegroundRole: QColor("#1a5fb4")}.get(role)
        if col == QTY:
            return row.copies if role in (R.DisplayRole, R.EditRole) else None
        field = self.fields[col - len(FIXED)]
        if role in (R.DisplayRole, R.EditRole):
            return row.values.get(field.source, "")
        issues = row.issues_for(field.name)
        if role == R.BackgroundRole and issues:
            return COLORS[max(i.level for i in issues)]
        if role == R.ToolTipRole and issues:
            return "\n".join(i.message for i in issues)
        return None

    def flags(self, index):
        base = Qt.ItemFlag.ItemIsEnabled | Qt.ItemFlag.ItemIsSelectable
        if index.column() == INCLUDE:
            return base | Qt.ItemFlag.ItemIsUserCheckable
        return base if index.column() == PREVIEW else base | Qt.ItemFlag.ItemIsEditable

    def setData(self, index, value, role=R.EditRole) -> bool:
        r, col = index.row(), index.column()
        if col == INCLUDE and role == R.CheckStateRole:
            self.state.set_include(r, Qt.CheckState(value) == Qt.CheckState.Checked)
        elif col == QTY and role == R.EditRole:
            self.state.set_copies(r, int(value or 0))
        elif col > QTY and role == R.EditRole:
            self.state.edit_cell(r, self.fields[col - len(FIXED)], str(value))
        else:
            return False
        return True

    def _reset(self) -> None:
        self.beginResetModel()
        self.endResetModel()

    def _refresh(self) -> None:
        if self.rowCount():
            self.dataChanged.emit(self.index(0, 0), self.index(self.rowCount() - 1, self.columnCount() - 1))
