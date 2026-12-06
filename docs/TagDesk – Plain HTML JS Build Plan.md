# TagDesk – Plain HTML/JS Build Plan

Dec 6, 2026 · @Vivek

## Summary

TagDesk Lite runs entirely in the browser as plain HTML, CSS and JavaScript. There's no server, database, Python or build step: standard libraries load through plain script and link tags. One developer can build version 1 in about 5 weeks. Hosting costs under $1 a month, or nothing if it's served from an internal share.

Version 1 has the same features as the approved design (**Option B: batch print + tag designer**):

- Open .xlsx / .csv files, or a public Google Sheets link.
- An editable grid with red (wrong) and amber (empty) checks, plus "Print without them" for empty fields.
- A Preview button on each row, row selection checkboxes and an editable copy count per row.
- A column editor: add, remove, rename, tag label, source column or fixed value, type, on tag, CAPS, order.
- A tag designer: presets, portrait/landscape, padding, barcode height, sections that can be shown/hidden, reordered, aligned and put in L/R columns. Text auto-fits.
- Company details typed once per batch.
- Print through the browser at exact label size, plus a PDF export.

Choose this version for a few users on one or two packing PCs, a small budget, and no IT server. Choose the Python web or desktop plans when you need shared templates and history in one place, silent printing to network printers, or an audit trail.

## Architecture

One web page does everything. It reads the sheet, checks the rows, draws each tag as SVG at its real size in mm, and prints it. Only the page files themselves are hosted.

&#91;embedded content: TagDesk Lite architecture · one browser page, local storage, print dialog\]

- **No backend.** Files picked by the user never leave the PC. A Google Sheet is fetched straight from Google by the browser.
- **One rendering path.** The same SVG drawn for the preview is what goes to the printer, so what staff see is what prints.
- **Storage:** templates, column sets and company details live in the browser's IndexedDB, with Export/Import as JSON to share them between PCs.
- **Printing:** through the browser's print dialog at exact label size. An optional helper app (Zebra Browser Print for Zebra printers, or QZ Tray for others) adds silent printing later without changing the page's design.

## Libraries and tooling

Standard, widely used libraries do the heavy lifting, so the custom code stays small. Each one ships a ready-made browser build, loaded with a plain `<script>` or `<link>` tag from `assets/vendor/`. There is no bundler, no `npm install` for the app and no build step. Copy the folder and it runs, even straight from a shared drive.

| Need | Library (browser build) | What it saves writing |
| --- | --- | --- |
| Page layout, forms, tabs, dialogs | Bootstrap 5 (CSS + bundle JS) | Buttons, inputs, selects, the tab bar, the preview modal, toasts |
| Icons | Bootstrap Icons | Preview, move, remove, print and warning icons |
| Editable grid | Tabulator 6 (with its Bootstrap 5 theme) | Cell editing, red/amber cell styling, row selection, frozen columns, virtual scrolling for large sheets |
| Excel / CSV files | SheetJS Community Edition (`xlsx.full.min.js`) | Reading .xlsx/.xls/.csv as displayed text; writing the corrected .xlsx |
| Google Sheets CSV | Papa Parse | Robust CSV parsing: quotes, line breaks in cells, BOM, ₹ |
| Barcode | JsBarcode | Code 128 with automatic set C for numeric SKUs and the check digit, drawn straight into SVG |
| Drag and drop | SortableJS | Reordering tag sections and columns, with touch support |
| PDF export | jsPDF + svg2pdf.js | Vector PDF at exact label size with embedded fonts |
| Browser storage | idb-keyval | Simple get/set on IndexedDB |
| Fonts | Tinos and Inter (`.woff2` for the page, `.ttf` for PDF) | Same text measurements on every PC |
| Silent printing (optional) | Zebra Browser Print SDK or QZ Tray | Printing without the browser dialog |
| Tests (developer PC only) | Playwright | Barcode decode, print size and end-to-end checks; npm is used only here |

Vendored copies are pinned to exact versions and never edited. `assets/vendor/VERSIONS.md` records each version, download source and licence. Loading the same files from jsDelivr or cdnjs with integrity (SRI) hashes is an alternative for PCs that are always online. The vendored copies keep the app working offline and from a shared drive.

Custom code is limited to about nine small script files under one `TagDesk` namespace, covering columns, checks, tag layout, import, printing, storage and the screens. All custom styling lives in separate CSS files in `assets/css/` (see Project structure).

## Project structure

Library files and custom files never mix. Everything in `assets/vendor/` is a pinned, unmodified library build. All custom styling lives in separate files in `assets/css/`, loaded after Bootstrap so it can override Bootstrap without editing it. Custom scripts live in `assets/js/`.

```text
tagdesk-lite/
  index.html                 # the one page; <link> and <script> tags in load order
  assets/
    css/                     # custom CSS only, one file per concern
      theme.css              # colours, fonts, Bootstrap CSS-variable overrides
      app.css                # header, tabs, panels, summary bar
      grid.css               # Tabulator look, red/amber cells, selected row
      designer.css           # presets, sliders, section list, preview frame
      tag.css                # the tag itself: mm sizes, fonts, block spacing
      print.css              # @page size, one tag per page, hides the app
    js/                      # custom JavaScript, classic scripts, one TagDesk namespace
      fields.js              # column types, default columns, header matching
      checks.js              # red (wrong) and amber (empty) rules
      tag.js                 # layout, auto-fit, tag SVG using JsBarcode
      import.js              # SheetJS and Papa Parse wrappers
      print.js               # print pages, PDF export with jsPDF
      storage.js             # idb-keyval, settings export/import, print log
      ui-batch.js            # Tabulator grid, preview modal, summary bar
      ui-designer.js         # tag designer and column editor (SortableJS)
      app.js                 # start-up, tab switching, shared state
    vendor/                  # pinned library builds, never edited
      bootstrap/  bootstrap-icons/  tabulator/  sheetjs/  papaparse/
      jsbarcode/  sortablejs/  jspdf/  svg2pdf/  idb-keyval/
      VERSIONS.md            # version, source and licence of each
    fonts/                   # Tinos, Inter (.woff2 for the page, .ttf for PDF)
  tests/                     # Playwright tests + fixture sheets (developer PC only)
```

Load order in `index.html`. Library CSS comes first, then the custom files, so the custom rules win. Scripts use `defer` so they run in order after the page loads:

```html
<link rel="stylesheet" href="assets/vendor/bootstrap/bootstrap.min.css">
<link rel="stylesheet" href="assets/vendor/bootstrap-icons/bootstrap-icons.min.css">
<link rel="stylesheet" href="assets/vendor/tabulator/tabulator_bootstrap5.min.css">
<link rel="stylesheet" href="assets/css/theme.css">
<link rel="stylesheet" href="assets/css/app.css">
<link rel="stylesheet" href="assets/css/grid.css">
<link rel="stylesheet" href="assets/css/designer.css">
<link rel="stylesheet" href="assets/css/tag.css">
<link rel="stylesheet" href="assets/css/print.css" media="print">

<script defer src="assets/vendor/bootstrap/bootstrap.bundle.min.js"></script>
<script defer src="assets/vendor/tabulator/tabulator.min.js"></script>
<script defer src="assets/vendor/sheetjs/xlsx.full.min.js"></script>
<script defer src="assets/vendor/papaparse/papaparse.min.js"></script>
<script defer src="assets/vendor/jsbarcode/JsBarcode.all.min.js"></script>
<script defer src="assets/vendor/sortablejs/Sortable.min.js"></script>
<script defer src="assets/vendor/jspdf/jspdf.umd.min.js"></script>
<script defer src="assets/vendor/svg2pdf/svg2pdf.umd.min.js"></script>
<script defer src="assets/vendor/idb-keyval/idb-keyval-iife.min.js"></script>
<script defer src="assets/js/fields.js"></script>
<!-- … the other assets/js files … -->
<script defer src="assets/js/app.js"></script>
```

Plain classic scripts are used rather than ES modules, because browsers refuse to load modules from a page opened straight from disk. This way the same folder works from a shared drive, an intranet server or S3.

## Data and storage

Settings that should last are kept in the browser's IndexedDB. The rows being printed stay in memory and in the source file. Everything can be exported as one JSON file.

| Object | Contents | Where it lives |
| --- | --- | --- |
| Column set | Fields: key, name, tag label, source (header, letter or fixed value), type, unit, choices, on tag, CAPS, order | IndexedDB; export/import as JSON |
| Tag template | Orientation, width and height in mm, padding %, barcode height, blocks (id, visible, L/R column, align) | IndexedDB; export/import as JSON |
| Company details | Manufacturer, marketer, customer care, website | IndexedDB; editable per batch |
| Current batch | Loaded rows, edits, selection, "print without empty fields" choices | Memory, plus an autosave draft in IndexedDB so a page refresh loses nothing |
| Print log | Date, row count, tag count, template name | IndexedDB on that PC, last 1,000 runs; downloadable as CSV |
| Settings | Default template, column set and minimum text size | IndexedDB |

Sharing between PCs: one **Export settings** button downloads a single `tagdesk-settings.json` with all column sets, templates and company details. **Import** on another PC loads it. A shared drive copy of that file becomes the team's master.

## Key components

Printing at exact size is the part to prove first. Everything else is already working in the design mockups and only needs hardening.

**1. Import**

- SheetJS reads the first sheet, or one the user picks, with every cell as displayed text. A 12-digit SKU never becomes 1.99E+11, and leading zeros stay.
- Headers are matched to columns by name (ignoring case and spaces, with aliases such as Color = Colour), with the column letter as fallback.
- Google Sheets: paste the share link; the page turns it into the CSV endpoint, fetches it and parses it with Papa Parse. If Google blocks the request, the page explains how to publish the sheet as CSV.
- Save edits: download a corrected .xlsx with SheetJS. A browser cannot overwrite the original file silently, so the user saves it over the old one.

**2. Checks**

- The same rules as the design: red for a wrong value, amber for an empty one (can print without it). SKU and Qty are always required.
- They plug into Tabulator's cell validators and formatters and re-run only for the edited row, so a 5,000-row sheet stays responsive.

**3. Barcode**

- JsBarcode draws Code 128 straight into the tag's SVG in `CODE128` auto mode. That mode picks set C for numeric SKUs and adds the check digit.
- Its `width` option (module width) comes from a printer-dpi setting so bars land on whole printer dots: 203 dpi → 2 dots (0.25 mm); 300 dpi → 3 dots (0.254 mm). `margin` gives a 10-module quiet zone. `displayValue` is off, because the tag layout prints the grouped digits itself.

**4. Layout and auto-fit**

- Blocks are laid out in one column (portrait) or two (landscape), with hidden and empty lines dropped.
- Each column binary-searches its font size using the browser's own text measurement (`canvas.measureText` or SVG `getBBox`) until it fills the space.
- A warning appears in the designer when text falls below the minimum size (default 5 pt).

**5. Printing**

- A hidden print area gets one `<div>` per tag, sized 30 × 55 mm, with a page break after each. Copies repeat the same SVG.
- The separate print.css (loaded with media="print") sets `@page { size: 30mm 55mm; margin: 0 }` and hides the rest of the app.
- Large runs print in chunks of 500 tags to keep the browser fast.
- **Setup per packing PC, once:** add a 30 × 55 mm paper size in the printer driver. In the Chrome/Edge dialog choose Margins: None, Scale: 100, and no headers or footers. The browser remembers these per printer.
- **Optional, no dialog at all:** start Chrome on the packing PC with `--kiosk-printing` so prints go straight to the default printer. Or add the Zebra Browser Print / QZ Tray helper to send ZPL directly.

**6. PDF export**

- jsPDF with svg2pdf turns the same SVGs into a vector PDF, one tag per page at exact size, with fonts embedded. Use it for emailing, archiving or printing from another PC.

**7. Designer and column editor**

- These are the screens from the approved design, built with Bootstrap components (forms, tabs, modal) and styled in designer.css.
- Section reordering uses SortableJS drag-and-drop plus ↑↓ buttons for keyboard users. All changes save to IndexedDB at once and redraw the preview.

## Build phases

Version 1 takes about 5 weeks for one full-time developer. The first two days prove that a browser prints a scannable 30 × 55 mm tag on your printer, because everything else depends on it. Using Bootstrap, Tabulator and JsBarcode instead of hand-written dialogs, grid and barcode code leaves about a week of buffer inside the 5 weeks.

&#91;embedded content: Plain HTML/JS build phases by week · go-live at end of week 5\]

0. **Print test on real printer (2 days):** a one-page HTML prints a fixed tag at exact size through Chrome and Edge. Measure it with a ruler and scan it with the warehouse scanners. Confirm the dpi, the paper-size setup and the kiosk-printing option.
1. **Core logic, tests:** columns, checks, layout, auto-fit and the tag SVG around JsBarcode, the vendored libraries and VERSIONS.md, with barcode-decode tests.
2. **Import, grid, preview:** Excel/CSV/Google Sheets loading, the editable grid with red/amber cells, selection, the Preview dialog and "Print without them".
3. **Designer, column editor:** presets, orientation, sliders, section reordering, the column editor and company details.
4. **Printing, PDF, storage:** print pages in chunks, PDF export, IndexedDB, settings export/import and the print log.
5. **Warehouse pilot, fixes:** one week of real dispatches on the packing PCs. Sign-off means tags print at size and scan first time.

Adding the Zebra Browser Print or QZ Tray helper for printing without the dialog takes about one more week, if it's wanted.

## Test plan

The release gate matches the other plans: every tag decodes back to its SKU and fits its label, proven in tests on each change and on the real printer before go-live.

| Level | What is tested | How | Passes when |
| --- | --- | --- | --- |
| Unit: barcode | Set B/C choice, check digit, bar widths at 203 and 300 dpi | Playwright test page comparing JsBarcode output with known vectors | Patterns match exactly |
| Decode | Every fixture row rendered to an image, then read back | Playwright screenshot of the SVG at printer dpi + `@zxing/library` | 100% of rows decode to their SKU |
| Auto-fit | Long and short values, both orientations, every preset | Playwright (real font measurement in Chromium) | No overflow; warning shown below the minimum size |
| Import | Leading zeros, SKUs Excel stored as numbers, blank rows, renamed headers, CSV with BOM and ₹ | Fixture files | Values match what Excel shows |
| Checks | Every field type; hard vs empty; SKU and Qty always required | Table-driven checks run in Chromium by Playwright | Each case gets the right colour and message |
| Print output | Selected rows → print pages; PDF export | Playwright `page.pdf()` and the jsPDF file, checked for page size and count | Page size 30 × 55 mm (or 55 × 30); pages = sum of selected Qty |
| End to end | Load sheet → fix a red row → print without an empty field → select rows → print | Playwright in Chrome and Edge | Same result in both browsers |
| Storage | Refresh mid-batch; export settings on PC A, import on PC B | Playwright + manual | Nothing lost; layouts identical on both PCs |
| Printer acceptance | Test batch on the real printer and label stock | Ruler + the warehouse's scanners | Size within ±0.5 mm; first-scan read on 20 of 20 tags; text readable |
| User acceptance | One week of real dispatches | Packing staff with a feedback form | No blocking issues |

## Hosting, release and cost

The app is just files, so hosting is cheap or free. Pick by who needs to reach it.

| Option | Monthly cost | Best when | Notes |
| --- | --- | --- | --- |
| The folder on a shared drive | Nothing | One site, a few PCs, no IT involvement | Copy the whole folder; plain script tags work when index.html is opened straight from disk. Update by replacing the folder |
| Internal web server (IIS or similar) | Nothing extra | IT already runs an intranet server | Normal URL; can be installed as an app (below) |
| AWS S3 + CloudFront | Under $1 at this volume; about $0.50 more for a Route 53 domain | Several sites, or staff outside the office network | HTTPS via a free ACM certificate. Locking it to office IPs needs WAF, which adds a few dollars. The page holds no business data, so this is optional |

Whichever option you choose:

- **Installable and offline:** a web app manifest and service worker let staff install TagDesk to the Start menu like an app, when it's served from a web address rather than a shared drive. It then opens without the network, except for Google Sheets.
- **Release:** GitHub Actions runs the tests, then uploads the folder to S3 and clears the CloudFront cache, or zips it for the shared drive. Nothing is compiled or bundled.
- **Version** shows in the footer. After an update, installed copies offer a "Reload for new version" banner.
- **Settings backup:** remind each site to keep its `tagdesk-settings.json` export on the shared drive.

## Risks, open questions and comparison

The main risk is browser printing. It has to be proven on your printer in the first two days, before anything else is built.

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Print dialog scales or adds margins | Tags print shrunk or offset | Exact `@page` size in print.css; a 30 × 55 mm paper size in the driver; dialog set to Margins None / Scale 100 (remembered per printer); kiosk printing on dedicated PCs |
| Printer is 203 dpi | Small text blurs | Confirm in phase 0; prefer 300 dpi; minimum-size warning in the designer |
| A library update changes behaviour | Grid, barcode or PDF output differs | Versions pinned in `assets/vendor/`; update one library at a time, record it in VERSIONS.md, re-run the tests and a printer check |
| Settings differ between PCs | Inconsistent tags | One shared settings file; template name and version printed in the print log |
| Browser data cleared | Templates lost on that PC | Autosave plus a prompt to export settings weekly; re-import from the shared file |
| Google blocks the CSV fetch for a sheet | Sheet won't load | Publish the sheet as CSV, or add Google sign-in (Sheets API) later |
| Fields left off the tag | Retail packs may need MRP, MFD and net quantity by law | A warning when they're left off; recorded in the print log |

|  | Plain HTML/JS | Python web app | Windows desktop app |
| --- | --- | --- | --- |
| Build time | About 5 weeks | About 10 weeks | About 9 weeks |
| Running cost | Nothing to under $1/month | \~$15–150/month on AWS, or an internal server | Nothing (installed on each PC) |
| Printing | Browser dialog; silent with kiosk mode or a helper app | PDF via the browser, or silent raw printing to network printers | Direct to any Windows driver, or raw |
| Shared templates and history | Via an exported settings file; history per PC | Built in | Via a shared folder; history per PC |
| Install | None (a link or a file); optional app install | None (a link) | Installer on each PC |
| Best for | A few users, one or two PCs, small budget | Many users and sites, network printers, audit trail | One packing station with a USB printer and weak network |

Open questions to settle in phase 0:

- [ ] Printer make, model and dpi; whether its driver accepts a 30 × 55 mm custom paper size
- [ ] Barcode type: is every SKU 12 digits, and Code 128 or EAN-13/UPC?
- [ ] Chrome or Edge on the packing PCs, and whether kiosk printing is acceptable
- [ ] Hosting: shared drive, intranet server, or S3 + CloudFront
- [ ] Whether Google Sheets are shared by link, or must stay private
