"""Code 128 (sets B and C) as a module pattern: '1' = bar, '0' = space."""

_WIDTHS = """
212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232
122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122
321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311
211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113
213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422
121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111
241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121
412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412
211214 211232 2331112
""".split()
START_B, START_C, STOP = 104, 105, 106


class BarcodeError(ValueError):
    pass


def code128(value: str) -> str:
    if not value:
        raise BarcodeError("Barcode value is empty")
    if value.isascii() and value.isdigit() and len(value) % 2 == 0:
        codes = [START_C] + [int(value[i : i + 2]) for i in range(0, len(value), 2)]
    elif all(32 <= ord(ch) < 127 for ch in value):
        codes = [START_B] + [ord(ch) - 32 for ch in value]
    else:
        raise BarcodeError(f"{value!r} has characters a barcode can't hold")
    check = (codes[0] + sum(i * c for i, c in enumerate(codes[1:], 1))) % 103
    return "".join(_modules(_WIDTHS[c]) for c in [*codes, check, STOP])


def _modules(widths: str) -> str:
    return "".join(("1" if i % 2 == 0 else "0") * int(w) for i, w in enumerate(widths))
