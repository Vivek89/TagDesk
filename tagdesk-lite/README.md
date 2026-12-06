# TagDesk Lite

Batch-print product tags straight from the browser: plain HTML, CSS and JavaScript, with no server, no
database and no build step. Open `index.html` from a shared drive, an intranet server or S3.
See [the build plan](../docs/TagDesk%20–%20Plain%20HTML%20JS%20Build%20Plan.md).

## Use it

The screens follow the approved design (Option B: batch print + tag designer).

1. Open `index.html` in Chrome or Edge. Pick the printer's dpi in the header once.
2. **Batch print**
   1. *Choose the data source:* an .xlsx/.csv file (or drop one anywhere on the window), or a Google Sheets link.
   2. *Columns:* each field is matched to the sheet's header by name, else read from its column letter.
      **Edit columns** renames fields, changes the label on the tag, the column (or a fixed value),
      the type, unit or choices, On tag, CAPS and order.
   3. *Check and edit the rows:* red cells are wrong and block the row; amber cells are empty and the row
      prints only after **Print without them**. Click a cell to fix it; the side preview follows the row.
   4. *Details printed on every tag:* manufacturer, marketer, customer complaints contact, website.
   Then **Print** (or **Export PDF**, or **Save edits to the Excel file**).
3. **Tag designer:** start from a layout, set orientation, padding and barcode height, then show/hide,
   reorder, align and (in landscape) place sections in the L or R column. **Save template** adds it to
   "Start from".
4. **Settings → Export settings** saves the columns, layouts and company details to one
   `tagdesk-settings.json`. Import it on the other packing PCs.

**Printer setup, once per PC:** add a 30 × 55 mm paper size in the printer driver. In the print dialog
choose Margins **None**, Scale **100** and no headers or footers; the browser remembers this per printer.
For no dialog at all, start Chrome with `--kiosk-printing`.

## How it's built

```
index.html                 the one page; library <link>/<script> tags first, then ours
assets/css/                custom styles only, loaded after Bootstrap (one file per concern)
assets/js/                 classic scripts under one TagDesk namespace
  fields.js                columns: types, default set, column letters, header matching
  checks.js                red/amber rules, one per field type
  tag.js                   barcode (JsBarcode), sections + auto-fit → drawing → SVG
  import.js                SheetJS / Papa Parse in, corrected .xlsx out
  print.js                 print pages at exact size (chunks of 500); PDF via jsPDF + svg2pdf
  storage.js               IndexedDB (idb-keyval): settings, batch draft, print log; JSON export
  ui-batch.js              batch print screen: source, chips, grid (Tabulator), preview dialog, print
  ui-designer.js           column editor and tag designer (SortableJS)
  app.js                   shared state, events, start-up
assets/vendor/             pinned, unmodified library builds — see VERSIONS.md
assets/fonts/              Inter + IBM Plex Mono (screens), Tinos Bold (tag); pdf-fonts.js for PDF export
tests/                     Playwright, developer PC only
tools/vendor.mjs           re-downloads the pinned libraries and fonts
```

- **One drawing, one SVG.** `tag.layout()` turns a row into text and bars in mm; `tag.toSvg()` draws it.
  The preview, the printed page and the PDF all use that SVG, so what staff see is what prints.
  Bars are snapped to whole printer dots for the chosen dpi.
- **Screens talk through `TagDesk.app`.** It owns the state and emits events (`batch`, `rows`, `columns`,
  `design`, `template`, `settings`) that the screens listen to, so screens never call each other.
- **Classic scripts, not modules,** because browsers refuse ES modules on pages opened from disk.

## Develop

```sh
cd tagdesk-lite/tests
npm ci                       # Playwright, zxing-wasm, pdf-lib (tests only)
npx playwright install chromium
npm test                     # EDGE=1 npm test also runs in Microsoft Edge
npm run fixtures             # rebuild fixtures/products.csv and .xlsx
node ../tools/vendor.mjs     # re-download vendored libraries after changing a version
```
