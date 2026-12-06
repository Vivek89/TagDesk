import pypdfium2 as pdfium
import pytest
from PySide6.QtCore import Qt

from tagcore import Level, load
from tagdesk_desktop.models.fields_model import FieldsModel
from tagdesk_desktop.models.rows_model import INCLUDE, QTY, RowsModel
from tagdesk_desktop.printing import PrintSettings, Route
from tagdesk_desktop.printing.driver_print import DriverRoute
from tagdesk_desktop.printing.raw_print import FileSink, RawRoute
from tagdesk_desktop.state import AppState
from tagdesk_desktop.storage import Store
from tagcore import ZplRenderer, Template


@pytest.fixture
def state(qapp, tmp_path, products_csv):
    s = AppState(Store(tmp_path / "t.db"))
    s.open(load(products_csv))
    return s


def column(model, name):
    return next(c for c in range(model.columnCount()) if model.headerData(c, Qt.Orientation.Horizontal) == name)


def test_rows_model_statuses_and_summary(state):
    model = RowsModel(state)
    assert model.rowCount() == 4
    assert [r.level for r in state.batch.rows] == [Level.OK, Level.OK, Level.ERROR, Level.ERROR]
    assert model.data(model.index(2, column(model, "SKU")), Qt.ItemDataRole.BackgroundRole) is not None
    assert state.batch.summary().tags == 3  # 2 + 1 copies from the Qty column

    model.setData(model.index(0, INCLUDE), Qt.CheckState.Unchecked.value, Qt.ItemDataRole.CheckStateRole)
    model.setData(model.index(1, QTY), "5")
    assert state.batch.summary().tags == 5
    assert state.batch.rows[1].values["Qty"] == "5"  # written back for saving
    assert "Qty" not in [f.name for f in state.design.fields]  # shown once, as the copy count


def test_editing_a_cell_fixes_the_row(state):
    model = RowsModel(state)
    model.setData(model.index(3, column(model, "MRP")), "120")
    assert state.batch.rows[3].level == Level.WARN  # date still amber, no longer red
    assert state.dirty


def test_column_editor_rename_keeps_section_and_grid_in_sync(state):
    fields, rows = FieldsModel(state), RowsModel(state)
    fields.setData(fields.index(2, 0), "Price")  # rename MRP
    assert any(s.key == "Price" for s in state.design.template.sections)
    assert column(rows, "Price")


def test_storage_round_trips_templates_and_settings(tmp_path):
    store = Store(tmp_path / "s.db")
    store.templates.put(Template(name="Wide", width_mm=50))
    store.set_setting("print", PrintSettings(route=Route.ZPL).model_dump(mode="json"))
    assert store.templates.names() == ["Wide"] and store.templates.get("Wide").width_mm == 50
    assert PrintSettings.model_validate(store.setting("print")).route == Route.ZPL


def test_driver_route_prints_one_exact_size_page_per_copy(state, tmp_path):
    out = tmp_path / "driver.pdf"
    DriverRoute(output_file=str(out)).print(state.batch.jobs(state.design, 300), lambda *_: True)
    pdf = pdfium.PdfDocument(out)
    assert len(pdf) == 3
    w, h = pdf[0].get_size()
    assert abs(w / 72 * 25.4 - 30) < 0.1 and abs(h / 72 * 25.4 - 55) < 0.1


def test_raw_route_writes_zpl_and_can_be_cancelled(state, tmp_path):
    out = tmp_path / "tags.zpl"
    jobs = state.batch.jobs(state.design, 203)
    RawRoute(lambda: ZplRenderer(203), FileSink(out)).print(jobs, lambda *_: True)
    zpl = out.read_text()
    assert zpl.count("^XA") == 2 and "^PQ2" in zpl

    out.unlink()
    RawRoute(lambda: ZplRenderer(203), FileSink(out)).print(jobs, lambda *_: False)
    assert not out.exists()


def test_main_window_builds(state, qtbot):
    from tagdesk_desktop.main import MainWindow

    window = MainWindow(state)
    qtbot.addWidget(window)
    window.show()
    assert window.windowTitle() == "TagDesk – products.csv"


def test_designer_preview_renders_in_background_and_follows_edits(state, qtbot):
    from tagdesk_desktop.views.designer_view import DesignerView

    view = DesignerView(state)
    qtbot.addWidget(view)
    qtbot.waitUntil(lambda: view.preview.renderer().isValid(), timeout=3000)
    portrait = view.preview.size()
    view.orientation.setCurrentIndex(1)  # landscape
    qtbot.waitUntil(lambda: view.preview.width() > portrait.width(), timeout=3000)
    assert state.design.template.page_size == (55, 30)


def test_batch_view_loads_a_file_in_the_background(qapp, qtbot, tmp_path, products_csv):
    from tagdesk_desktop.views.batch_view import BatchView

    st = AppState(Store(tmp_path / "b.db"))
    view = BatchView(st)
    qtbot.addWidget(view)
    view.open_source(str(products_csv))
    qtbot.waitUntil(lambda: st.batch is not None, timeout=3000)
    assert view.table.model().rowCount() == 4
    assert "4 selected" in view.summary.text()
