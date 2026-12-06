"""AppState: the single source of truth shared by every view (mediator + observer)."""
from __future__ import annotations

from PySide6.QtCore import QObject, Signal

from tagcore import Batch, Design, Drawing, Field, Table, layout

from .printing import PrintSettings
from .storage import Store


class AppState(QObject):
    batchChanged = Signal()  # a new sheet was loaded
    designChanged = Signal()  # columns, template or company edited
    rowsChanged = Signal()  # values, selection or check results changed

    def __init__(self, store: Store):
        super().__init__()
        self.store = store
        self.batch: Batch | None = None
        self.design = Design.model_validate(store.setting("design", {}))
        self.print_settings = PrintSettings.model_validate(store.setting("print", {}))
        self.dirty = False

    # --- loading -----------------------------------------------------------
    def open(self, table: Table) -> None:
        if not self.design.fields or any(f.source not in table.headers for f in self.design.fields):
            fresh = Design.from_headers(table.headers)
            fresh.company = self.design.company
            self.design = fresh
        self.batch = Batch.from_table(table)
        self.dirty = False
        if not table.source.startswith("http"):
            self.store.set_setting("last_source", table.source)
        self.batch.validate(self.design)
        self.designChanged.emit()
        self.batchChanged.emit()

    # --- row edits ---------------------------------------------------------
    def edit_cell(self, row: int, field: Field, value: str) -> None:
        self.batch.rows[row].values[field.source] = value.strip()
        self.dirty = True
        self.revalidate()

    def set_include(self, row: int, include: bool) -> None:
        self.batch.rows[row].include = include
        self.rowsChanged.emit()

    def set_copies(self, row: int, copies: int) -> None:
        r = self.batch.rows[row]
        r.copies = max(0, copies)
        if self.batch.qty_header:  # keep the sheet's own Qty column in step, so Save writes it back
            r.values[self.batch.qty_header] = str(r.copies)
            self.dirty = True
        self.rowsChanged.emit()

    def revalidate(self) -> None:
        if self.batch:
            self.batch.validate(self.design)
        self.rowsChanged.emit()

    # --- design edits ------------------------------------------------------
    def design_edited(self) -> None:
        self.design.template.sync(self.design.fields)
        self.revalidate()
        self.designChanged.emit()

    def set_print_settings(self, settings: PrintSettings) -> None:
        self.print_settings = settings
        self.store.set_setting("print", settings.model_dump(mode="json"))
        self.designChanged.emit()  # dpi changes barcode sizing

    # --- output ------------------------------------------------------------
    def sample_values(self) -> dict[str, str]:
        """Values for the designer preview when no sheet is open."""
        return {f.source: "123456789012" if f.type == "barcode" else f"{f.name} value" for f in self.design.fields}

    def drawing(self, row: int | None) -> Drawing:
        values = self.batch.rows[row].values if self.batch and row is not None else self.sample_values()
        return layout(values, self.design, self.print_settings.dpi)

    def save_session(self) -> None:
        self.store.set_setting("design", self.design.model_dump(mode="json"))
