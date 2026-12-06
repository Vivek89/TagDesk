import pypdfium2 as pdfium
import pytest
import zxingcpp

from tagcore import Batch, Design, PdfRenderer, code128, load
from tagcore.barcode import _WIDTHS, BarcodeError


def test_every_symbol_is_11_modules_and_stop_is_13():
    assert len(_WIDTHS) == 107
    assert all(sum(map(int, w)) == 11 for w in _WIDTHS[:-1])
    assert sum(map(int, _WIDTHS[-1])) == 13


@pytest.mark.parametrize("value", ["012345678905", "890123456789", "ABC-123", "7"])
def test_pattern_length(value):
    pattern = code128(value)
    symbols = len(value) // 2 if value.isdigit() and len(value) % 2 == 0 else len(value)
    assert len(pattern) == 11 * (symbols + 2) + 13


def test_rejects_non_ascii():
    with pytest.raises(BarcodeError):
        code128("café")


@pytest.mark.parametrize("dpi", [203, 300])
def test_every_printable_fixture_row_decodes_back_to_its_sku(products_csv, dpi):
    table = load(products_csv)
    design = Design.from_headers(table.headers)
    batch = Batch.from_table(table)
    batch.validate(design)
    rows = batch.printable()
    pdf = pdfium.PdfDocument(PdfRenderer().batch([(d, 1) for d, _ in batch.jobs(design, dpi)]))
    for page, row in zip(pdf, rows):
        image = page.render(scale=600 / 72).to_pil()
        decoded = [r.text for r in zxingcpp.read_barcodes(image)]
        assert decoded == [row.values["SKU"]]
