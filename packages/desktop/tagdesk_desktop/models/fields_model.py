"""Column editor model: one row per Field."""
from PySide6.QtCore import QAbstractTableModel, QModelIndex, Qt

from tagcore import Field, FieldType

from ..state import AppState

R = Qt.ItemDataRole
COLUMNS = [("Name", "name"), ("Tag label", "label"), ("Source column", "source"), ("Type", "type"),
           ("Length", "length"), ("On tag", "on_tag"), ("CAPS", "caps"), ("Required", "required")]
CHECKS = {"on_tag", "caps", "required"}
SOURCE, TYPE = 2, 3


class FieldsModel(QAbstractTableModel):
    def __init__(self, state: AppState):
        super().__init__()
        self.state = state
        self._editing = False
        state.designChanged.connect(self._reset)

    @property
    def fields(self) -> list[Field]:
        return self.state.design.fields

    def rowCount(self, parent=QModelIndex()) -> int:
        return 0 if parent.isValid() else len(self.fields)

    def columnCount(self, parent=QModelIndex()) -> int:
        return len(COLUMNS)

    def headerData(self, section, orientation, role=R.DisplayRole):
        if role == R.DisplayRole and orientation == Qt.Orientation.Horizontal:
            return COLUMNS[section][0]
        return None

    def data(self, index, role=R.DisplayRole):
        attr = COLUMNS[index.column()][1]
        value = getattr(self.fields[index.row()], attr)
        if attr in CHECKS:
            return (Qt.CheckState.Checked if value else Qt.CheckState.Unchecked) if role == R.CheckStateRole else None
        if role in (R.DisplayRole, R.EditRole):
            return "" if value is None else str(value)
        return None

    def flags(self, index):
        base = Qt.ItemFlag.ItemIsEnabled | Qt.ItemFlag.ItemIsSelectable
        check = COLUMNS[index.column()][1] in CHECKS
        return base | (Qt.ItemFlag.ItemIsUserCheckable if check else Qt.ItemFlag.ItemIsEditable)

    def setData(self, index, value, role=R.EditRole) -> bool:
        field, attr = self.fields[index.row()], COLUMNS[index.column()][1]
        if attr in CHECKS and role == R.CheckStateRole:
            value = Qt.CheckState(value) == Qt.CheckState.Checked
        elif role != R.EditRole:
            return False
        elif attr == "type":
            value = FieldType(value)
        elif attr == "length":
            value = int(value) if str(value).strip().isdigit() else None
        elif attr == "name":
            value = str(value).strip()
            if not value or any(f.name == value for f in self.fields if f is not field):
                return False
            for s in self.state.design.template.sections:  # keep the section linked
                if s.key == field.name:
                    s.key = value
        setattr(field, attr, value)
        self.commit()
        self.dataChanged.emit(index, index)
        return True

    # --- structural edits --------------------------------------------------
    def add(self) -> None:
        n = len(self.fields) + 1
        while any(f.name == f"Field {n}" for f in self.fields):
            n += 1
        self.fields.append(Field(name=f"Field {n}", source="", label=f"Field {n}"))
        self.commit(reset=True)

    def remove(self, row: int) -> None:
        if 0 <= row < len(self.fields):
            del self.fields[row]
            self.commit(reset=True)

    def move(self, row: int, delta: int) -> int:
        to = row + delta
        if 0 <= row < len(self.fields) and 0 <= to < len(self.fields):
            self.fields[row], self.fields[to] = self.fields[to], self.fields[row]
            self.commit(reset=True)
            return to
        return row

    def commit(self, reset: bool = False) -> None:
        """Tell the app the design changed, without resetting this model mid-edit."""
        self._editing = not reset
        try:
            self.state.design_edited()
        finally:
            self._editing = False

    def _reset(self) -> None:
        if not self._editing:
            self.beginResetModel()
            self.endResetModel()
