"""tagcore SOURCE -o tags.pdf  — turn a sheet into tags without the UI."""
import argparse
import sys
from pathlib import Path

from . import RAW_RENDERERS, Batch, Design, PdfRenderer, load


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="tagcore", description=__doc__)
    p.add_argument("source", help=".xlsx, .csv or Google Sheets link")
    p.add_argument("-o", "--out", default="tags.pdf", help="output .pdf, .zpl or .tspl")
    p.add_argument("--design", help="design JSON (default: guessed from the headers)")
    p.add_argument("--dpi", type=int, default=300)
    args = p.parse_args(argv)

    table = load(args.source)
    design = Design.model_validate_json(Path(args.design).read_text()) if args.design else Design.from_headers(table.headers)
    batch = Batch.from_table(table)
    batch.validate(design)
    for n, row in zip(table.sheet_rows, batch.rows):
        for issue in row.issues:
            print(f"row {n}: {issue.level.name}: {issue.message}", file=sys.stderr)

    fmt = Path(args.out).suffix.lstrip(".").lower()
    renderer = RAW_RENDERERS[fmt](args.dpi) if fmt in RAW_RENDERERS else PdfRenderer()
    Path(args.out).write_bytes(renderer.batch(batch.jobs(design, args.dpi)))
    s = batch.summary()
    print(f"{s.tags} tags from {s.ready} rows -> {args.out} ({s.need_fixing} rows need fixing)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
