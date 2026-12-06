from PySide6.QtWidgets import QGridLayout, QGroupBox, QLabel, QLineEdit

from ..state import AppState

FIELDS = [("manufacturer", "Manufacturer"), ("marketer", "Marketer"),
          ("customer_care", "Customer care"), ("website", "Website")]


class CompanyPanel(QGroupBox):
    """Company details printed on every tag in the batch."""

    def __init__(self, state: AppState, parent=None):
        super().__init__("Company details", parent)
        self.state = state
        self.edits: dict[str, QLineEdit] = {}
        grid = QGridLayout(self)
        for i, (key, label) in enumerate(FIELDS):
            edit = QLineEdit()
            edit.textEdited.connect(lambda text, k=key: self._edited(k, text))
            grid.addWidget(QLabel(label), i // 2, (i % 2) * 2)
            grid.addWidget(edit, i // 2, (i % 2) * 2 + 1)
            self.edits[key] = edit
        state.designChanged.connect(self.refresh)
        self.refresh()

    def _edited(self, key: str, text: str) -> None:
        setattr(self.state.design.company, key, text)
        self.state.design_edited()

    def refresh(self) -> None:
        for key, edit in self.edits.items():
            value = getattr(self.state.design.company, key)
            if edit.text() != value:
                edit.setText(value)
