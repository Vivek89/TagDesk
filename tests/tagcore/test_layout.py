import pypdfium2 as pdfium
from hypothesis import given, settings
from hypothesis import strategies as st

from tagcore import Bars, Design, Orientation, PdfRenderer, Text, TsplRenderer, ZplRenderer, layout, to_svg
from tagcore.layout import text_width

HEADERS = ["Product", "SKU", "MRP", "Net Qty"]
words = st.text(st.characters(min_codepoint=32, max_codepoint=126), min_size=1, max_size=80)


@settings(max_examples=60, deadline=None)
@given(name=words, qty=words, landscape=st.booleans(), dpi=st.sampled_from([203, 300, 600]))
def test_everything_stays_inside_the_tag(name, qty, landscape, dpi):
    design = Design.from_headers(HEADERS)
    design.template.orientation = Orientation.LANDSCAPE if landscape else Orientation.PORTRAIT
    design.company.manufacturer = "Acme Foods Pvt Ltd"
    d = layout({"Product": name, "SKU": "012345678905", "MRP": "149", "Net Qty": qty}, design, dpi)
    eps = 1e-6
    for item in d.items:
        if isinstance(item, Text):
            assert text_width(item.text, item.size_pt, item.bold) <= item.w + 1e-3
            assert 0 <= item.x and item.x + item.w <= d.width_mm + eps
            assert item.size_pt >= design.template.min_font_pt - eps
        else:
            assert isinstance(item, Bars)
            assert 0 <= item.x and item.x + item.module * len(item.pattern) <= d.width_mm + eps
            assert abs(item.module / (25.4 / dpi) - round(item.module / (25.4 / dpi))) < 1e-6  # whole dots
    if not any("taller" in i.message for i in d.issues):
        assert all(i.y <= d.height_mm for i in d.items)


def test_landscape_swaps_page_size():
    design = Design.from_headers(HEADERS)
    assert layout({}, design).width_mm == 30
    design.template.orientation = Orientation.LANDSCAPE
    assert (layout({}, design).width_mm, layout({}, design).height_mm) == (55, 30)


def test_left_and_right_halves_share_a_line():
    design = Design.from_headers(HEADERS)
    for s in design.template.sections:
        s.slot = {"MRP": "left", "Net Qty": "right"}.get(s.key, s.slot)
    d = layout({"Product": "Rice", "SKU": "012345678905", "MRP": "149", "Net Qty": "1 kg"}, design)
    texts = {i.text: i for i in d.items if isinstance(i, Text)}
    assert texts["MRP: 149"].y == texts["Net Qty: 1 kg"].y
    assert texts["MRP: 149"].x < texts["Net Qty: 1 kg"].x


def test_all_renderers_draw_the_same_drawing():
    design = Design.from_headers(HEADERS)
    d = layout({"Product": "Rice ^~_", "SKU": "012345678905", "MRP": "149"}, design, 203)
    svg = to_svg(d)
    zpl = ZplRenderer(203).batch([(d, 3)]).decode()
    tspl = TsplRenderer(203).batch([(d, 3)]).decode()
    assert svg.startswith("<svg") and 'width="30mm"' in svg
    assert zpl.count("^XA") == 1 and "^PQ3" in zpl and "Rice _5E_7E_5F" in zpl
    assert "SIZE 30 mm,55 mm" in tspl and "PRINT 1,3" in tspl
    assert zpl.count("^GB") == tspl.count("BAR ") == sum(1 for i in d.items if isinstance(i, Bars) for _ in i.runs())
    assert len(pdfium.PdfDocument(PdfRenderer().batch([(d, 3)]))) == 3
