import pytest

from tagcore import Field, FieldType, Level, validate

FIELDS = [
    Field(name="SKU", source="SKU", type=FieldType.BARCODE, required=True, length=12),
    Field(name="MRP", source="MRP", type=FieldType.NUMBER),
    Field(name="MFD", source="MFD", type=FieldType.DATE),
]


@pytest.mark.parametrize("row, expected", [
    ({"SKU": "012345678905", "MRP": "149", "MFD": "2026-11-01"}, []),
    ({"SKU": "", "MRP": "149", "MFD": "2026-11-01"}, [(Level.ERROR, "SKU")]),
    ({"SKU": "12345", "MRP": "149", "MFD": "2026-11-01"}, [(Level.ERROR, "SKU")]),
    ({"SKU": "012345678905", "MRP": "abc", "MFD": "2026-11-01"}, [(Level.ERROR, "MRP")]),
    ({"SKU": "012345678905", "MRP": "₹1,249", "MFD": "11/2026"}, []),
    ({"SKU": "012345678905", "MRP": "149", "MFD": "soon"}, [(Level.WARN, "MFD")]),
    ({"SKU": "012345678905", "MRP": "", "MFD": "2026-11-01"}, [(Level.WARN, "MRP")]),
])
def test_rules(row, expected):
    assert [(i.level, i.field) for i in validate([row], FIELDS)[0]] == expected


def test_duplicate_skus_are_amber():
    row = {"SKU": "012345678905", "MRP": "1", "MFD": "2026-01-01"}
    issues = validate([row, dict(row)], FIELDS)
    assert all([(i.level, i.field) for i in r] == [(Level.WARN, "SKU")] for r in issues)
