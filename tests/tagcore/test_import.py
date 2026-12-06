import openpyxl

from tagcore import Batch, load, save


def test_csv_keeps_leading_zeros_and_skips_blank_rows(tmp_path):
    p = tmp_path / "a.csv"
    p.write_text("SKU,Name\n012345678905,Rice\n,\n000000000001,Tea\n", encoding="utf-8")
    t = load(p)
    assert [r["SKU"] for r in t.rows] == ["012345678905", "000000000001"]
    assert t.sheet_rows == [2, 4]


def test_xlsx_numbers_become_exact_text(tmp_path):
    p = tmp_path / "a.xlsx"
    wb = openpyxl.Workbook()
    wb.active.append(["SKU", "MRP", "Qty"])
    wb.active.append([123456789012, 149.0, 3])
    wb.active.append(["012345678905", 99.5, None])
    wb.save(p)
    t = load(p)
    assert t.rows == [{"SKU": "123456789012", "MRP": "149", "Qty": "3"},
                      {"SKU": "012345678905", "MRP": "99.5", "Qty": ""}]
    assert [r.copies for r in Batch.from_table(t).rows] == [3, 1]


def test_save_updates_only_changed_cells_in_place(tmp_path):
    p = tmp_path / "a.xlsx"
    wb = openpyxl.Workbook()
    wb.active.append(["SKU", "MRP"])
    wb.active.append([123456789012, 149])
    wb.active["B2"].number_format = "0.00"
    wb.save(p)
    t = load(p)
    t.rows[0]["SKU"] = "999999999999"
    save(t, p)
    ws = openpyxl.load_workbook(p).active
    assert ws["A2"].value == "999999999999"
    assert ws["B2"].value == 149 and ws["B2"].number_format == "0.00"
