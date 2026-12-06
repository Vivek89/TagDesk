# TagDesk

Batch-print product tags (30 × 55 mm by default) from Excel, CSV or Google Sheets.
See [the build plan](docs/TagDesk%20–%20Windows%20Desktop%20Build%20Plan.md).

```
packages/
  tagcore/            shared engine: import → checks → layout → render (SVG, PDF, ZPL, TSPL)
  desktop/            PySide6 app: screens, Windows printing, installer
tests/                pytest (engine) + pytest-qt (desktop)
```

## How it fits together

```
sheet ──load──▶ Table ──Batch──▶ rows + checks (red/amber)
                                   │
            Design (columns + template + company)
                                   │
                         layout() ─▶ Drawing  (primitives in mm)
                                   │
        ┌──────────┬──────────┬────┴─────┬───────────┐
       SVG        PDF        ZPL        TSPL      QPainter
    (preview)  (export)  (raw print) (raw print) (driver print)
```

- **One display list.** `layout()` produces a `Drawing`; every output is a `Renderer` subclass
  (template method), so the preview, PDF and printed tag always match. Bars are snapped to whole printer dots.
- **Pluggable pieces.** Sheet `Loader`s, validation `RULES`, `RAW_RENDERERS` and print `Route`s
  (driver or raw → `Sink`) are small strategies; add one without touching the others.
- **Desktop.** `AppState` is the single source of truth; views and Qt models observe its signals.
  SQLite (`%APPDATA%\TagDesk`) stores templates, column sets, settings and print history.
  Loading, previews and printing run on the thread pool.

## Develop

```sh
uv sync --all-groups
uv run tagdesk                                    # the app
uv run tagcore tests/fixtures/products.csv -o tags.pdf   # engine only (.pdf/.zpl/.tspl)
uv run pytest
```

## Release (Windows)

CI on `windows-latest` runs the tests, builds the one-folder app with PyInstaller and
`dist/TagDesk-Setup-x.y.z.exe` with Inno Setup. Sign both with the code-signing certificate.
For updates, put `latest.json` (`{"version": "0.2.0", "installer": "\\\\share\\TagDesk-Setup-0.2.0.exe"}`)
in a shared folder or URL and set it under *Help → Check for updates*.
