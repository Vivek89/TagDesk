"""Tag designer: label size, orientation, padding, barcode height, section list and a live preview."""
from __future__ import annotations

import itertools

from PySide6.QtCore import Qt, QTimer, Signal
from PySide6.QtWidgets import (
    QAbstractItemView, QCheckBox, QComboBox, QDoubleSpinBox, QFormLayout, QGroupBox, QHBoxLayout, QLabel,
    QListWidget, QListWidgetItem, QPushButton, QSlider, QSpinBox, QVBoxLayout, QWidget,
)

from tagcore import PRESETS, SPECIAL_SECTIONS, Align, Orientation, Section, Slot, Template, layout, to_svg

from ..state import AppState
from ..workers import submit
from .widgets import LibraryBar, TagPreview

KEY = Qt.ItemDataRole.UserRole
DEBOUNCE_MS = 150


class SectionList(QListWidget):
    """Sections with show/hide checkboxes, reordered by drag-and-drop."""

    reordered = Signal()

    def __init__(self):
        super().__init__()
        self.setDragDropMode(QAbstractItemView.DragDropMode.InternalMove)
        self.setDefaultDropAction(Qt.DropAction.MoveAction)

    def dropEvent(self, e) -> None:
        super().dropEvent(e)
        self.reordered.emit()

    def keys(self) -> list[str]:
        return [self.item(i).data(KEY) for i in range(self.count())]


def _slider(lo: int, hi: int) -> QSlider:
    s = QSlider(Qt.Orientation.Horizontal)
    s.setRange(lo, hi)
    return s


class DesignerView(QWidget):
    def __init__(self, state: AppState, parent=None):
        super().__init__(parent)
        self.state = state
        self._own = False  # True while this view is the one changing the design
        self._generation = itertools.count()
        self._latest = 0

        self.library = LibraryBar(state.store.templates, lambda: self.template, self._apply_template)
        self.preset = QComboBox()
        self.preset.addItems([*PRESETS, "Custom"])
        self.width_box = QDoubleSpinBox(minimum=10, maximum=200, singleStep=1, suffix=" mm")
        self.height_box = QDoubleSpinBox(minimum=10, maximum=300, singleStep=1, suffix=" mm")
        self.orientation = QComboBox()
        self.orientation.addItems([o.value.title() for o in Orientation])
        self.padding, self.padding_label = _slider(0, 50), QLabel()
        self.bar_height, self.bar_label = _slider(30, 250), QLabel()

        self.sections = SectionList()
        up, down = QPushButton("↑"), QPushButton("↓")
        up.clicked.connect(lambda: self._move(-1))
        down.clicked.connect(lambda: self._move(1))
        self.align, self.slot = QComboBox(), QComboBox()
        self.align.addItems([a.value for a in Align])
        self.slot.addItems([s.value for s in Slot])
        self.size = QDoubleSpinBox(minimum=3, maximum=24, singleStep=0.5, suffix=" pt")
        self.bold = QCheckBox("Bold")

        page = QFormLayout()
        page.addRow("Label", self.preset)
        size_row = QHBoxLayout()
        size_row.addWidget(self.width_box)
        size_row.addWidget(QLabel("×"))
        size_row.addWidget(self.height_box)
        page.addRow("Size", size_row)
        page.addRow("Orientation", self.orientation)
        page.addRow(self.padding_label, self.padding)
        page.addRow(self.bar_label, self.bar_height)
        props = QFormLayout()
        props.addRow("Align", self.align)
        props.addRow("Position", self.slot)
        props.addRow("Size", self.size)
        props.addRow("", self.bold)
        moves = QHBoxLayout()
        moves.addWidget(up)
        moves.addWidget(down)
        moves.addStretch()
        sec_box = QGroupBox("Sections (drag or ↑↓ to reorder, tick to show)")
        sec_lay = QVBoxLayout(sec_box)
        sec_lay.addWidget(self.sections)
        sec_lay.addLayout(moves)
        sec_lay.addLayout(props)

        left = QVBoxLayout()
        left.addWidget(self.library)
        left.addLayout(page)
        left.addWidget(sec_box, 1)

        self.row = QSpinBox(minimum=1, maximum=1, prefix="Preview row ")
        self.preview = TagPreview(zoom=3)
        self.warnings = QLabel(wordWrap=True)
        self.warnings.setStyleSheet("color: #b54708")
        right = QVBoxLayout()
        right.addWidget(self.row)
        right.addWidget(self.preview, 0, Qt.AlignmentFlag.AlignHCenter)
        right.addWidget(self.warnings)
        right.addStretch()

        lay = QHBoxLayout(self)
        lay.addLayout(left, 3)
        lay.addLayout(right, 2)

        self.timer = QTimer(self, singleShot=True, interval=DEBOUNCE_MS)
        self.timer.timeout.connect(self._render)
        self._connect()
        state.designChanged.connect(self._on_design)
        state.batchChanged.connect(self._on_batch)
        state.rowsChanged.connect(self.timer.start)
        self._reload()
        self.timer.start()

    @property
    def template(self) -> Template:
        return self.state.design.template

    # --- wiring ------------------------------------------------------------
    def _connect(self) -> None:
        self.preset.currentTextChanged.connect(self._preset_changed)
        self.width_box.valueChanged.connect(lambda v: self._set(width_mm=v))
        self.height_box.valueChanged.connect(lambda v: self._set(height_mm=v))
        self.orientation.currentIndexChanged.connect(lambda i: self._set(orientation=list(Orientation)[i]))
        self.padding.valueChanged.connect(lambda v: self._set(padding_mm=v / 10))
        self.bar_height.valueChanged.connect(lambda v: self._set(barcode_height_mm=v / 10))
        self.sections.itemChanged.connect(self._visibility_changed)
        self.sections.currentRowChanged.connect(self._load_section)
        self.sections.reordered.connect(self._reorder)
        self.align.currentTextChanged.connect(lambda v: self._set_section(align=Align(v)))
        self.slot.currentTextChanged.connect(lambda v: self._set_section(slot=Slot(v)))
        self.size.valueChanged.connect(lambda v: self._set_section(size_pt=v))
        self.bold.toggled.connect(lambda v: self._set_section(bold=v))
        self.row.valueChanged.connect(self.timer.start)

    def _commit(self) -> None:
        self._own = True
        try:
            self.state.design_edited()
        finally:
            self._own = False
        self._update_labels()

    def _on_design(self) -> None:
        if not self._own:
            self._reload()
        self.timer.start()

    def _on_batch(self) -> None:
        self.row.setMaximum(max(1, len(self.state.batch.rows)))
        self.timer.start()

    # --- page settings -----------------------------------------------------
    def _set(self, **changes) -> None:
        for k, v in changes.items():
            setattr(self.template, k, v)
        if "width_mm" in changes or "height_mm" in changes:
            self._sync_preset()
        self._commit()

    def _preset_changed(self, name: str) -> None:
        if name in PRESETS:
            w, h = PRESETS[name]
            with _blocked(self.width_box, self.height_box):
                self.width_box.setValue(w)
                self.height_box.setValue(h)
            self._set(width_mm=w, height_mm=h)

    def _sync_preset(self) -> None:
        dims = (self.template.width_mm, self.template.height_mm)
        name = next((n for n, p in PRESETS.items() if sorted(p) == sorted(dims)), "Custom")
        with _blocked(self.preset):
            self.preset.setCurrentText(name)

    def _apply_template(self, template: Template) -> None:
        self.state.design.template = template.model_copy(deep=True)
        self.state.design_edited()

    # --- sections ----------------------------------------------------------
    def _section(self) -> Section | None:
        item = self.sections.currentItem()
        return next((s for s in self.template.sections if item and s.key == item.data(KEY)), None)

    def _set_section(self, **changes) -> None:
        if s := self._section():
            for k, v in changes.items():
                setattr(s, k, v)
            self._commit()

    def _load_section(self) -> None:
        s = self._section()
        for w in (self.align, self.slot, self.size, self.bold):
            w.setEnabled(s is not None)
        if s:
            with _blocked(self.align, self.slot, self.size, self.bold):
                self.align.setCurrentText(s.align.value)
                self.slot.setCurrentText(s.slot.value)
                self.size.setValue(s.size_pt)
                self.bold.setChecked(s.bold)

    def _visibility_changed(self, item: QListWidgetItem) -> None:
        key = item.data(KEY)
        for s in self.template.sections:
            if s.key == key:
                s.visible = item.checkState() == Qt.CheckState.Checked
        self._commit()

    def _reorder(self) -> None:
        order = {k: i for i, k in enumerate(self.sections.keys())}
        self.template.sections.sort(key=lambda s: order.get(s.key, len(order)))
        self._commit()

    def _move(self, delta: int) -> None:
        row = self.sections.currentRow()
        to = row + delta
        if row < 0 or not 0 <= to < self.sections.count():
            return
        with _blocked(self.sections):
            item = self.sections.takeItem(row)
            self.sections.insertItem(to, item)
            self.sections.setCurrentRow(to)
        self._reorder()

    # --- refresh -----------------------------------------------------------
    def _reload(self) -> None:
        t = self.template
        with _blocked(self.width_box, self.height_box, self.orientation, self.padding, self.bar_height):
            self.width_box.setValue(t.width_mm)
            self.height_box.setValue(t.height_mm)
            self.orientation.setCurrentIndex(list(Orientation).index(t.orientation))
            self.padding.setValue(round(t.padding_mm * 10))
            self.bar_height.setValue(round(t.barcode_height_mm * 10))
        self._sync_preset()
        current = self.sections.currentItem().data(KEY) if self.sections.currentItem() else None
        with _blocked(self.sections):
            self.sections.clear()
            for s in t.sections:
                item = QListWidgetItem(SPECIAL_SECTIONS.get(s.key, s.key))
                item.setData(KEY, s.key)
                item.setFlags(item.flags() | Qt.ItemFlag.ItemIsUserCheckable | Qt.ItemFlag.ItemIsDragEnabled)
                item.setFlags(item.flags() & ~Qt.ItemFlag.ItemIsDropEnabled)
                item.setCheckState(Qt.CheckState.Checked if s.visible else Qt.CheckState.Unchecked)
                self.sections.addItem(item)
                if s.key == current:
                    self.sections.setCurrentItem(item)
            if self.sections.currentRow() < 0 and self.sections.count():
                self.sections.setCurrentRow(0)
        self._load_section()
        self._update_labels()

    def _update_labels(self) -> None:
        self.padding_label.setText(f"Padding {self.template.padding_mm:.1f} mm")
        self.bar_label.setText(f"Barcode height {self.template.barcode_height_mm:.1f} mm")

    def _render(self) -> None:
        """Lay out off the UI thread; only the newest result is shown."""
        batch = self.state.batch
        values = batch.rows[self.row.value() - 1].values if batch and batch.rows else self.state.sample_values()
        design, dpi = self.state.design.model_copy(deep=True), self.state.print_settings.dpi
        gen = self._latest = next(self._generation)

        def work():
            d = layout(dict(values), design, dpi)
            return gen, d, to_svg(d)

        submit(work, on_done=self._show)

    def _show(self, result) -> None:
        gen, drawing, svg = result
        if gen == self._latest:
            self.preview.show_drawing(drawing, svg)
            self.warnings.setText("\n".join(f"⚠ {i.message}" for i in drawing.issues))


class _blocked:
    """Context manager: silence widgets' signals while setting them from code."""

    def __init__(self, *widgets):
        self.widgets = widgets

    def __enter__(self):
        for w in self.widgets:
            w.blockSignals(True)

    def __exit__(self, *exc):
        for w in self.widgets:
            w.blockSignals(False)
