# TagDesk – Windows Desktop Build Plan

Dec 6, 2026 · @Vivek

## Summary

TagDesk Desktop is a Windows 10/11 app, written in Python with Qt. It installs on the PC next to the label printer and works offline. One developer can build version 1 in about 9 weeks, or about 6 weeks if the web version is built first, because the engine is shared.

It has the same features as the approved design (**Option B: batch print + tag designer**):

- Open .xlsx / .csv files, or a Google Sheets link when online.
- Editable grid with red and amber checks, a Preview button on each row, a checkbox to pick which rows print, and a copy count per row.
- A column editor, a tag designer (portrait/landscape, sections, alignment, padding) and company details per batch.
- Print straight to the Windows printer driver, or send raw ZPL/TSPL; PDF export.

It uses the same **`tagcore`** package as the web plan for import, checks, barcode, layout and rendering. The desktop app adds only the Qt screens, Windows printing and the installer. Tags printed from either app are identical.

Choose the desktop app when the printer is plugged into one PC over USB, the network is unreliable, or there is no server to host the web app.

## Architecture

The Qt screens call `tagcore` directly, the same package the web server uses, so no server or network is needed to print.

&#91;embedded content: TagDesk Desktop architecture · Qt app, shared engine, local data, printing\]

- **Qt app (PySide6):** the screens from the approved design, as native windows. Previews are the SVG from `tagcore`, shown in a `QSvgWidget`.
- **`tagcore`:** unchanged from the web plan. The desktop app pins the same version, so tags match across both apps.
- **Local data:** SQLite in `%APPDATA%\TagDesk`. Templates and column sets can also be exported and imported as JSON, or kept in a shared network folder so several PCs use the same layouts.
- **Printing, two routes:**
  1. **Driver route (v1):** `QPrinter` with a custom page size of exactly 30 × 55 mm. It works with any installed label printer driver.
  2. **Raw route:** ZPL or TSPL bytes sent through `win32print`, for USB or network printers. This is the fastest route, with exact dot placement.

## Tech stack

PySide6 (Qt) gives a native Windows app in Python with a strong table widget and real printer support. Everything below the UI is shared with the web plan.

| Layer | Choice | Why |
| --- | --- | --- |
| Language | Python 3.12, managed with `uv` | Same as the web server; one lockfile for `tagcore` |
| UI | PySide6 (Qt 6) | Official Qt for Python (LGPL); native look; high-DPI support |
| Grid | `QTableView` with a custom `QAbstractTableModel` and delegates | Editable cells, red/amber colours, checkboxes, a Preview button per row; fast with thousands of rows |
| Designer list | `QListWidget` with internal drag-and-drop, plus ↑↓ buttons | Reorder sections by mouse or keyboard |
| Preview | `QSvgWidget` showing SVG from `tagcore` | The same drawing as the PDF and the web preview |
| Tag engine | `tagcore` + `reportlab` + `fonttools` (shared) | No duplicate logic between the apps |
| Data reading | `openpyxl`, `csv`, `httpx`, `gspread` (shared) | SKUs read as text |
| Storage | SQLite (stdlib `sqlite3` or SQLModel) in `%APPDATA%\TagDesk` | No database server; per-user settings |
| Printing | `QPrinter` with a custom `QPageSize` in mm; `pywin32` (`win32print`) for raw ZPL/TSPL | Any driver works; raw for speed and exact dots |
| Background work | `QThreadPool` workers | Loading large sheets and printing don't freeze the window |
| Packaging | PyInstaller (one-folder) + Inno Setup installer, signed with a code-signing certificate | A normal Start-menu install; fewer antivirus warnings |
| Updates | Version check against a shared folder or an internal URL; the installer upgrades in place | Simple and IT-friendly; can be deployed through Intune |
| Testing | pytest, `pytest-qt`, hypothesis, `zxing-cpp`, `pypdfium2` | UI, engine and barcode-decode tests |

## Project structure

The desktop app is a third package in the same repository as the web plan, so `tagcore` fixes reach both apps at once.

```text
tagdesk/
  packages/
    tagcore/                  # shared engine (see the web plan)
    desktop/
      tagdesk_desktop/
        main.py               # QApplication, main window, tabs
        models/
          rows_model.py       # QAbstractTableModel over tagcore rows + checks
          fields_model.py     # column editor model
        views/
          batch_view.py       # source picker, column chips, grid, summary bar
          designer_view.py    # presets, orientation, sliders, section list, preview
          column_editor.py    # rename, tag label, source, type, on tag, CAPS, order
          preview_dialog.py   # full-size tag, issues, prev/next, include checkbox
          company_panel.py    # manufacturer, marketer, customer care, website
        printing/
          driver_print.py     # QPrinter + custom QPageSize, one tag per page
          raw_print.py        # win32print RAW jobs (ZPL/TSPL)
          printers.py         # list installed printers, saved defaults
        storage.py            # SQLite in %APPDATA%\TagDesk; JSON import/export
        workers.py            # QRunnable jobs for load and print
      resources/              # icons, fonts (shared), Qt stylesheet
      installer/
        tagdesk.spec          # PyInstaller
        tagdesk.iss           # Inno Setup script
  tests/desktop/              # pytest-qt tests
```

## Key components

The engine work (import, checks, barcode, auto-fit, PDF) is shared with the web plan and described there. The desktop-specific risks are Windows printing and keeping the window responsive.

**1. Batch print window**

- **Data source:** an Open file button, drag-and-drop of .xlsx/.csv onto the window, and a Google Sheets link field.
- **Grid:** a `RowsModel` wraps the `tagcore` rows. A delegate paints red or amber cells and a tooltip gives the reason. The first columns hold a checkbox and a Preview button.
- **Validation:** runs on every edit through the same `tagcore.validate`. The summary bar updates its selected, ready and need-fixing counts and the tag total.
- **Save edits:** written back to the Excel file with `openpyxl`, after asking whether to overwrite or save a copy.

**2. Tag designer and column editor**

- Presets, orientation toggle, padding and barcode-height sliders, and a section list. Each section has show/hide, alignment, L/R column, drag and ↑↓.
- The column editor is a table with the same controls as the approved design. Changes re-run validation and the preview straight away.
- Templates and column sets are saved in SQLite, with Export/Import to JSON so layouts can move between PCs.

**3. Preview**

- `tagcore` renders SVG, shown in a `QSvgWidget` at real size: 30 mm = 30 mm on a calibrated screen, using the screen's logical DPI.
- Rendering waits until 150 ms after the last edit and runs on a worker thread, so typing never lags.

**4. Printing on Windows**

- **Driver route (v1):** `QPrinter` set to the chosen printer, with a custom `QPageSize` of 30 × 55 mm (or 55 × 30 mm), zero margins and full-page mode. Each tag page is drawn from the PDF, or straight from the `tagcore` drawing commands, at the printer's native DPI so bars land on whole dots.
- **Raw route:** `win32print.StartDocPrinter` with the RAW datatype sends `tagcore`'s ZPL/TSPL. The printer then does the copy counting itself (`^PQ` in ZPL), which is fastest for large batches.
- **Printer settings** are saved per PC: default printer, route, dpi, and darkness/speed for raw mode.
- Every print run is stored in the local print history with its user, rows and tag count.

**5. Responsiveness and safety**

- Loading files and printing run in `QThreadPool` workers with a progress bar and a Cancel button.
- Unsaved edits trigger a prompt on close. The last batch reopens on start-up.

## Build phases

Version 1 takes about 9 weeks for one full-time developer on its own. If the web app is built first, the dashed phases are already done and the desktop app takes about 6 weeks.

&#91;embedded content: Desktop build phases by week · 9 phases, go-live at end of week 9\]

0. **Decisions, sample files:** the printer model, dpi and language, the barcode type, real sheets, and the Windows versions in use.
1. **tagcore engine (shared):** a command line turns a CSV into a correct PDF; barcodes decode in tests.
2. **Import, checks (shared):** real Excel files load with SKUs intact; red/amber rules pass their tests.
3. **Qt shell, storage:** main window, tabs, settings, SQLite in `%APPDATA%`, crash logging.
4. **Batch print window:** open, edit, select, preview and export a PDF from the desktop.
5. **Designer, column editor:** presets, drag reorder, portrait/landscape and custom columns, shown in the preview and the PDF.
6. **Windows printing:** the driver route checked on the real printer; the raw route if the printer speaks ZPL/TSPL.
7. **Installer, signing:** a signed setup.exe that installs and upgrades cleanly on a fresh Windows 10 and 11 machine.
8. **Warehouse pilot, fixes:** one week of real dispatches on the warehouse PC. Sign-off means tags print and scan correctly.

## Test plan

The release gate is the same as the web app's: every tag decodes back to its SKU and fits its label. On top of that, the installer must work on a clean Windows PC.

| Level | What is tested | How | Passes when |
| --- | --- | --- | --- |
| Engine (shared) | Barcode vectors, decode of every fixture row, auto-fit property tests, import fixtures, validation table | The `tagcore` suite from the web plan, run on Windows in CI | All green on `windows-latest` |
| Qt models | Rows model statuses and colours, selection totals, column editor changes, designer reorder | pytest-qt, no screen needed | Model output matches the expected status per row |
| Qt screens | Open file, edit a cell, leave off an empty field, preview dialog prev/next, print button totals | pytest-qt driving the real widgets | Each flow ends in the expected state |
| Print output | Driver route renders to a PDF printer; raw route writes the ZPL to a file printer | Compare page size, page count and barcode decode | Size exact; page count = selected Qty; 100% decode |
| Performance | A 5,000-row sheet: load, check, scroll, print 500 tags | Timed test | Load under 3 s; grid stays smooth; printing doesn't freeze the window |
| Installer | Install, upgrade, uninstall on fresh Windows 10 and 11 VMs, with and without admin rights | Manual checklist on VMs | Starts from the Start menu; settings survive an upgrade |
| Printer acceptance | Test batch on the real printer and label stock, both routes | Ruler, plus the warehouse's own scanners | Size within ±0.5 mm; first-scan read on 20 of 20 tags; text readable |
| User acceptance | One week of real dispatches on the warehouse PC | Warehouse staff with a feedback form | No blocking issues |

## Packaging, install and updates

Staff get a signed `TagDesk-Setup-x.y.z.exe` that installs like any Windows app. Python doesn't need to be installed on the PC.

1. **Build:** GitHub Actions on `windows-latest` runs the tests, then PyInstaller in one-folder mode. One-folder starts faster than one-file and triggers fewer antivirus false alarms.
2. **Installer:** Inno Setup creates Start-menu and desktop shortcuts and installs per user (no admin needed) or per machine. Uninstall keeps the user's templates in `%APPDATA%`.
3. **Signing:** sign the .exe and the installer with the company's code-signing certificate, which avoids SmartScreen warnings. Without one, IT may need to allow-list the app.
4. **Distribution:** a shared network folder or Microsoft Intune for managed PCs.
5. **Updates:** on start-up, the app reads `latest.json` from the shared folder or an internal URL, offers the new installer, and upgrades in place. Settings and templates are kept.
6. **Shared layouts:** an optional "templates folder" setting points every PC at the same JSON templates and column sets on a network share. Each PC keeps a local copy for offline use.

## Risks, open questions and choosing between web and desktop

Build `tagcore` first whichever app comes first. Choose the desktop app if the printer hangs off one PC by USB; choose the web app if several people or sites print to network printers.

|  | Web app | Desktop app |
| --- | --- | --- |
| Build time alone | About 10 weeks | About 9 weeks |
| Second app if the other exists | About 7 weeks (UI and server only) | About 6 weeks (UI and installer only) |
| Needs a server | Yes, one internal VM | No |
| Works offline | No | Yes (except Google Sheets) |
| Printing | PDF via the browser dialog; silent raw printing to network printers | Direct to any Windows driver or raw; USB and network |
| Updates | Once, on the server | Installer on each PC (automated with the update check or Intune) |
| Shared templates and history | Built in (one database) | Via a shared folder; history stays per PC |
| Best for | Many users, several PCs, network printers | One packing station, USB printer, weak network |

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Printer is 203 dpi | Small text blurs on a 30 mm tag | Confirm in phase 0; prefer 300 dpi; the designer warns on small text |
| Driver scaling or margins | Tags print shrunk or offset | Custom page size, zero margins, full-page mode; the raw route avoids the driver |
| Antivirus flags a PyInstaller app | Blocked install or start | Code signing; one-folder build; IT allow-list |
| Different templates on different PCs | Inconsistent tags | Shared templates folder; template version shown on screen |
| Fields left off the tag | Retail packs may need MRP, MFD and net quantity by law | A warning in the app; print history records what was left off |

Open questions to settle in phase 0:

- [ ] Printer make, model, dpi and language (ZPL or TSPL); USB or network
- [ ] Barcode type: is every SKU 12 digits, and Code 128 or EAN-13/UPC?
- [ ] Number of packing PCs and their Windows versions; whether IT allows per-user installs
- [ ] Whether a code-signing certificate is available
- [ ] Which app to build first: web, desktop, or both
