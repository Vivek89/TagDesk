/* TagDesk Lite – Batch print screen: data source, column chips, side preview, rows grid, details, print bar
 * and the row preview dialog. */
(function (TD) {
  "use strict";

  const $ = (s) => document.querySelector(s);
  const esc = (s) => TD.util.esc(s);
  const ICON = {
    check: (c = "#047857", s = 15) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"></path></svg>`,
    error: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#B91C1C" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M12 7v6M12 16.5v.5"></path></svg>`,
    empty: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#B45309" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M8 12h8"></path></svg>`,
    eye: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"></path><circle cx="12" cy="12" r="3"></circle></svg>`,
  };
  // Column widths come from what is in each column (header and values), so short columns like Size stay
  // narrow and longer ones like MRP get room. Together they always fit the grid: no sideways scrolling.
  const FIXED_COLS = 40 + 72 + 160; // tick box, Row, Status (smallest)
  const CELL_EXTRA = 26; // cell padding + the input-style box's padding and border
  const measureCtx = document.createElement("canvas").getContext("2d");
  function textPx(text, weight = 400) {
    measureCtx.font = `${weight} 13px Inter`;
    return measureCtx.measureText(String(text)).width;
  }
  let table = null;
  let built = false; // true once Tabulator has finished building the current table
  let previewIndex = null;

  const settings = () => TD.state.settings;
  const sheetFields = () => settings().fields.filter((f) => !TD.fields.isFixed(f));

  function init() {
    initSource();
    initRows();
    document.querySelectorAll("[data-company]").forEach((el) => el.addEventListener("input", () => {
      settings().company[el.dataset.company] = el.value;
      TD.app.designChanged();
    }));
    $("#go-design").onclick = () => TD.util.showTab("design");
    $("#save-xlsx").onclick = saveXlsx;
    $("#export-pdf").onclick = () => output(TD.app.printable(), "pdf");
    $("#print-btn").onclick = () => output(TD.app.printable(), "print");
    $("#drop-all").onclick = () => { TD.app.dropAll(); refreshGrid(); };
    $("#toggle-cols").onclick = () => TD.ui.columns.toggle();
    $("#chips").onclick = (e) => e.target.closest(".chip") && TD.ui.columns.toggle(true);
    initPreview();

    TD.app.on("settings", fillSettings);
    TD.app.on("fields", () => { renderChips(); buildGrid(); });
    TD.app.on("batch", onBatch);
    TD.app.on("rows", () => { updateSummary(); renderSide(); });
    // only re-style rows here: re-formatting would close a cell editor that just opened
    TD.app.on("sel", () => { if (built) table.getRows("visible").forEach(styleRow); renderSide(); });
    TD.app.on("design", () => { renderSide(); updateSummary(); });
    TD.app.on("tab:batch", () => table?.redraw(true));
  }

  // ---- 1 · data source -----------------------------------------------------------------------
  function initSource() {
    document.querySelectorAll("#source-pills .pill").forEach((p) => (p.onclick = () => setSource(p.dataset.source)));
    $("#browse").onclick = () => $("#file-input").click();
    $("#file-input").onchange = (e) => {
      const file = e.target.files[0];
      e.target.value = "";
      if (file) openFile(file);
    };
    $("#load-rows").onclick = reloadFile;
    $("#b-sheet").onchange = () => loadSheet($("#b-sheet").value);
    $("#load-link").onclick = openLink;
    $("#b-link").onkeydown = (e) => e.key === "Enter" && openLink();
    $("#b-link").onchange = () => { settings().link = $("#b-link").value.trim(); TD.app.designChanged(); };
    $("#blank-template").onclick = (e) => { e.preventDefault(); TD.importer.blankTemplate(settings().fields); };

    // drop an .xlsx or .csv anywhere on the window
    document.addEventListener("dragover", (e) => [...e.dataTransfer.types].includes("Files") && e.preventDefault());
    document.addEventListener("drop", (e) => {
      const file = e.dataTransfer.files[0];
      if (!file) return;
      e.preventDefault();
      setSource("excel");
      TD.util.showTab("batch");
      openFile(file);
    });
  }

  function setSource(source) {
    settings().source = source;
    document.querySelectorAll("#source-pills .pill").forEach((p) => p.setAttribute("aria-pressed", String(p.dataset.source === source)));
    $("#src-excel").hidden = source !== "excel";
    $("#src-sheets").hidden = source !== "sheets";
    $("#save-xlsx").textContent = source === "excel" ? "Save edits to the Excel file" : "Download edits as Excel";
    TD.app.designChanged();
  }

  const confirmDiscard = () => !TD.app.rows().some(TD.app.edited) || confirm("Loading the rows again discards your edits. Continue?");

  async function openFile(file) {
    if (!confirmDiscard()) return;
    try {
      const { table: t, workbook } = await TD.importer.readFile(file);
      $("#b-path").value = file.name;
      showMissing(TD.app.loadTable(t, { workbook, file }));
    } catch (e) {
      TD.util.toast(`Couldn't open ${file.name}: ${e.message}`, "danger");
    }
  }

  function reloadFile() {
    const { workbook, file } = TD.state;
    if (workbook) loadSheet($("#b-sheet").value);
    else if (file) openFile(file);
    else $("#file-input").click();
  }

  function loadSheet(sheet) {
    if (!confirmDiscard()) return;
    const { workbook, file, batch } = TD.state;
    showMissing(TD.app.loadTable(TD.importer.fromSheet(workbook, sheet, batch.name), { workbook, file }));
  }

  async function openLink() {
    const link = $("#b-link").value.trim();
    if (!link || !confirmDiscard()) return;
    settings().link = link;
    try {
      showMissing(TD.app.loadTable((await TD.importer.readLink(link)).table));
    } catch (e) {
      TD.util.toast(e.message, "danger");
    }
  }

  function showMissing(missing) {
    if (missing.length) {
      TD.util.toast(`Not in this sheet: ${missing.map((f) => `${f.name} (column ${f.src})`).join(", ")}. Pick their column under Edit columns.`, "warning");
    }
  }

  function onBatch() {
    const { batch, workbook } = TD.state;
    const picker = $("#b-sheet");
    picker.disabled = !workbook;
    picker.innerHTML = (workbook ? workbook.SheetNames : [batch.sheet || "Sheet1"]).map((n) => `<option${n === batch.sheet ? " selected" : ""}>${esc(n)}</option>`).join("");
    if (!$("#b-path").value && settings().source === "excel") $("#b-path").value = batch.name;
    renderChips();
    buildGrid();
  }

  function fillSettings() {
    const s = settings();
    setSource(s.source || "excel");
    $("#b-link").value = s.link || "";
    document.querySelectorAll("[data-company]").forEach((el) => { el.value = s.company[el.dataset.company] || ""; });
  }

  // ---- 2 · column chips and the side preview -------------------------------------------------
  function renderChips() {
    const headers = TD.state.batch?.headers;
    $("#chips").innerHTML = settings().fields.map((f) => {
      const fixed = TD.fields.isFixed(f), i = TD.fields.colIndex(f);
      const missing = headers && !fixed && i >= headers.length;
      const title = fixed ? `Fixed value: ${f.fixed}` : headers?.[i] ? `Sheet header: ${headers[i]}` : "";
      return `<button type="button" class="chip${missing ? " missing" : ""}" title="${esc(title)}">${missing ? "✕" : ICON.check("#047857", 14)}` +
        `${esc(f.name)} ← ${fixed ? "fixed value" : `column ${f.src}`}</button>`;
    }).join("");
  }

  function renderSide() {
    const row = TD.app.selectedRow(), t = settings().template;
    $("#mini-row").textContent = row ? `Row ${row.n}` : "Sample tag";
    $("#mini-layout").textContent = TD.tag.layoutName(t);
    $("#layout-name").textContent = TD.tag.layoutName(t);
    $("#mini-tag").innerHTML = TD.tag.toScreenSvg(TD.app.drawing(row), 6.2);
  }

  // ---- 3 · rows grid -------------------------------------------------------------------------
  function initRows() {
    $("#pick-all").onclick = () => table?.selectRow();
    $("#pick-none").onclick = () => table?.deselectRow();
    $("#pick-ready").onclick = () => {
      if (!table) return;
      table.deselectRow();
      table.selectRow(TD.app.rows().filter((r) => TD.checks.printable(r.status)).map((r) => r.id));
    };
    $("#undo-all").onclick = () => TD.app.undoAll();
  }

  function buildGrid() {
    const b = TD.state.batch;
    $("#grid-empty").hidden = !!b;
    if (table) table.destroy();
    table = null;
    if (!b) return;
    const widths = columnWidths(b);
    table = new Tabulator("#grid", {
      data: b.rows.map((r) => ({ _id: r.id, ...TD.app.values(r) })),
      index: "_id",
      layout: "fitColumns",
      maxHeight: "62vh",
      selectableRows: "highlight", // rows are picked with the checkboxes; clicking a cell edits it
      rowFormatter: styleRow,
      columns: [
        { formatter: "rowSelection", titleFormatter: "rowSelection", hozAlign: "center", headerSort: false, width: 40,
          titleFormatterParams: { rowRange: "all" } },
        { title: "Row", width: 72, headerSort: false, formatter: rowCell,
          cellClick: (e, cell) => e.target.closest("[data-act=preview]") && openPreview(cell.getRow().getData()._id - 1) },
        ...sheetFields().map((f) => ({
          title: f.name, field: f.key, minWidth: widths[f.key], widthGrow: widths[f.key] / 100, headerSort: false, editor: "input",
          cssClass: f.type === "barcode" ? "mono" : "", formatter: valueCell,
          cellEditing: (cell) => TD.app.select(cell.getRow().getData()._id - 1),
        })),
        { title: "Status", minWidth: 160, widthGrow: 1.8, headerSort: false, formatter: statusCell, cellClick: statusAction },
      ],
    });
    // Tabulator reports selection changes while it builds; only listen once the saved ticks are applied.
    const picked = b.rows.filter((r) => r.picked).map((r) => r.id);
    built = false;
    table.on("tableBuilt", () => {
      table.selectRow(picked);
      built = true;
    });
    table.on("rowSelectionChanged", (data) => built && TD.app.setPicked(new Set(data.map((d) => d._id))));
    table.on("cellEdited", (cell) => {
      TD.app.editCell(cell.getRow().getData()._id, cell.getField(), cell.getValue());
      cell.getRow().reformat();
    });
  }

  /**
   * Each field column's smallest width: its widest header or value (first 300 rows), within 40–240 px.
   * If they don't all fit, the widest columns are narrowed first; the SKU never is, as staff must read it in full.
   */
  function columnWidths(b) {
    const fields = sheetFields(), sample = b.rows.slice(0, 300).map((r) => TD.app.values(r));
    const want = Object.fromEntries(fields.map((f) => {
      const widest = Math.max(textPx(f.name, 600) - CELL_EXTRA + 12, ...sample.map((v) => textPx(v[f.key] || "")));
      return [f.key, Math.min(240, Math.max(40, Math.ceil(widest) + CELL_EXTRA))];
    }));
    // the grid may be on a hidden tab while columns are edited in the designer: estimate its width then
    const gridW = $("#grid").clientWidth || Math.min(window.innerWidth, 1280) - 72;
    const room = gridW - FIXED_COLS - 4, sku = fields.find((f) => f.type === "barcode");
    const others = fields.filter((f) => f !== sku), skuW = sku ? want[sku.key] : 0;
    const total = others.reduce((s, f) => s + want[f.key], 0);
    if (skuW + total > room) {
      // Narrow only the widest columns, to one common cap, so short values (Size, Qty, MRP) stay whole.
      const fitsUnder = (cap) => others.reduce((s, f) => s + Math.min(want[f.key], cap), 0) <= room - skuW;
      let lo = 36, hi = 240;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (fitsUnder(mid)) lo = mid; else hi = mid; }
      for (const f of others) want[f.key] = Math.min(want[f.key], lo);
    }
    return want;
  }

  /** Re-style every row (cheap: only what Tabulator has rendered). */
  function refreshGrid() {
    if (built) table.getRows("visible").forEach((r) => r.reformat());
  }

  function styleRow(row) {
    const r = TD.app.row(row.getData()._id), el = row.getElement();
    el.classList.toggle("row-sel", TD.state.sel === r.id - 1);
    el.classList.toggle("row-hard", r.status === "hard");
    el.classList.toggle("row-soft", r.status === "soft");
    el.classList.toggle("row-unpicked", !r.picked);
  }

  function rowCell(cell) {
    const r = TD.app.row(cell.getRow().getData()._id);
    return `<div class="rowcell"><span class="n">${r.n}</span><button type="button" class="pv-btn" data-act="preview" aria-label="Preview row ${r.n}" title="Preview row ${r.n}">${ICON.eye}</button></div>`;
  }

  function valueCell(cell) {
    const r = TD.app.row(cell.getRow().getData()._id), issue = r.issues.find((i) => i.key === cell.getField());
    const cls = issue ? (issue.level === TD.checks.RED ? " hard" : " soft") : "";
    const value = cell.getValue() ?? "";
    return `<span class="cellbox${cls}" title="${esc(issue?.message || value)}">${esc(value)}</span>`;
  }

  function statusCell(cell) {
    const r = TD.app.row(cell.getRow().getData()._id);
    const edited = TD.app.edited(r) ? '<span class="badge-edited">edited</span>' : "";
    const empty = esc(TD.app.emptyFields(r).join(", "));
    if (r.status === "hard") {
      const hard = r.issues.filter((i) => i.level === TD.checks.RED);
      return `<span class="st st-hard">${ICON.error}${esc(hard[0].message)}${hard.length > 1 ? ` (+${hard.length - 1} more)` : ""}</span>${edited}`;
    }
    if (r.status === "soft") {
      return `<div class="st-stack"><span class="st st-soft">${ICON.empty}Empty: ${empty}</span>` +
        `<button type="button" class="btn-drop" data-act="drop">Print without them</button></div>${edited}`;
    }
    if (r.status === "dropped") {
      return `<div class="st-stack"><span class="st st-good">${ICON.check()}Ready</span>` +
        `<span class="st-note">Leaves off ${empty} · <button type="button" class="link-btn" data-act="undrop">undo</button></span></div>${edited}`;
    }
    return `<span class="st st-good">${ICON.check()}Ready</span>${edited}`;
  }

  function statusAction(e, cell) {
    const act = e.target.closest("[data-act]")?.dataset.act;
    if (act === "drop" || act === "undrop") {
      TD.app.setDrop(cell.getRow().getData()._id, act === "drop");
      cell.getRow().reformat();
    }
  }

  // ---- action bar ----------------------------------------------------------------------------
  function updateSummary() {
    const b = TD.state.batch;
    ["#save-xlsx", "#export-pdf"].forEach((s) => ($(s).disabled = !b));
    if (!b) {
      $("#summary").textContent = "No rows loaded";
      $("#print-btn").textContent = "Nothing to print";
      $("#print-btn").disabled = true;
      return;
    }
    const s = TD.app.summary();
    $("#summary").innerHTML = `<strong>${s.picked} of ${s.total} rows selected</strong> · <span class="ok">${s.ready} ready</span> · ` +
      `<span class="bad">${s.errors} need fixing</span> · ${s.edited} edited`;
    $("#blocked").hidden = !s.blocked;
    $("#blocked").textContent = `${s.blocked} selected row${s.blocked === 1 ? " needs" : "s need"} fixing and won’t print`;
    $("#drop-all").hidden = !s.soft;
    $("#drop-all").textContent = s.soft === 1 ? "Print 1 row without its empty fields" : `Print ${s.soft} rows without their empty fields`;
    $("#print-btn").textContent = s.tags ? `Print ${s.tags} tag${s.tags === 1 ? "" : "s"} from ${s.rows} row${s.rows === 1 ? "" : "s"}` : "Nothing to print";
    $("#print-btn").disabled = $("#export-pdf").disabled = !s.tags;
  }

  const baseName = () => (TD.state.batch?.name || "tags").replace(/\.[^.]+$/, "");

  /** Save every column, including any typed in here that the sheet didn't have. */
  function saveXlsx() {
    const b = TD.state.batch;
    const width = Math.max(b.headers.length, ...b.rows.map((r) => r.cells.length));
    const headers = Array.from({ length: width }, (_, i) => b.headers[i] || settings().fields.find((f) => TD.fields.colIndex(f) === i)?.name || "");
    TD.importer.writeXlsx(headers, b.rows.map((r) => Array.from({ length: width }, (_, i) => r.cells[i] ?? "")), b.sheet, `${baseName()}.xlsx`);
  }

  async function output(rows, kind) {
    const drawings = rows.map((r) => TD.app.drawing(r));
    const jobs = drawings.map((d, i) => ({ svg: TD.tag.toSvg(d), copies: TD.app.copies(rows[i]) })).filter((j) => j.copies > 0);
    if (!jobs.length) return;
    const overfull = rows.filter((r, i) => drawings[i].issues.some((x) => x.overflow)).map((r) => r.n);
    if (overfull.length && !confirm(`On ${overfull.length === 1 ? "row" : "rows"} ${overfull.join(", ")} the text doesn't fit the tag, ` +
      "so some lines would be cut off. Print anyway?\n\nTo fix it, make the text smaller in the Tag designer or set it back to Auto.")) return;
    const [w, h] = TD.tag.pageSize(settings().template);
    try {
      if (kind === "pdf") return await TD.print.exportPdf(jobs, w, h, `${baseName()}-tags.pdf`);
      const tags = await TD.print.printJobs(jobs, w, h);
      const leftOff = [...new Set(rows.filter((r) => r.status === "dropped").flatMap(TD.app.emptyFields))];
      await TD.storage.logPrint({ date: new Date().toISOString(), rows: rows.length, tags, layout: TD.tag.layoutName(settings().template), leftOff });
    } catch (e) {
      TD.util.toast(e.message, "danger");
    }
  }

  // ---- row preview dialog --------------------------------------------------------------------
  function initPreview() {
    const modal = $("#preview-modal");
    modal.addEventListener("hidden.bs.modal", () => { previewIndex = null; });
    $("#pv-prev").onclick = () => showPreview(previewIndex - 1);
    $("#pv-next").onclick = () => showPreview(previewIndex + 1);
    $("#pv-include").onchange = (e) => table?.getRow(previewIndex + 1)?.[e.target.checked ? "select" : "deselect"]();
    $("#pv-status").onclick = (e) => {
      const act = e.target.closest("[data-act]")?.dataset.act;
      if (act) { TD.app.setDrop(previewIndex + 1, act === "drop"); table?.getRow(previewIndex + 1)?.reformat(); showPreview(previewIndex); }
    };
    $("#pv-print").onclick = () => output([TD.app.rows()[previewIndex]], "print");
    TD.app.on("rows", () => previewIndex !== null && showPreview(previewIndex));
    TD.app.on("design", () => previewIndex !== null && showPreview(previewIndex));
  }

  function openPreview(index) {
    showPreview(index);
    bootstrap.Modal.getOrCreateInstance($("#preview-modal")).show();
  }

  function showPreview(index) {
    const rows = TD.app.rows();
    previewIndex = Math.max(0, Math.min(index, rows.length - 1));
    TD.app.select(previewIndex);
    const r = rows[previewIndex], t = settings().template, copies = TD.app.copies(r);
    const empty = esc(TD.app.emptyFields(r).join(", "));
    const legal = r.issues.some((i) => i.level === TD.checks.AMBER && ["price", "monthyear"].includes(settings().fields.find((f) => f.key === i.key)?.type));
    const d = TD.app.drawing(r);
    $("#pv-tag").innerHTML = TD.tag.toScreenSvg(d, 10);
    $("#pv-title").textContent = `Row ${r.n} · tag preview`;
    $("#pv-sub").textContent = `Shown at actual proportions · ${TD.tag.sizeLabel(t)} · ${TD.tag.layoutName(t)}`;
    $("#pv-status").innerHTML = {
      good: `<div class="pv-good">${ICON.check("#047857", 18)}Ready to print</div>`,
      hard: `<div class="pv-hard"><strong>Fix before printing:</strong>${r.issues.filter((i) => i.level === TD.checks.RED).map((i) => `<div>• ${esc(i.message)}</div>`).join("")}</div>`,
      soft: `<div class="pv-soft"><div>Empty on this row: <strong>${empty}</strong>. The preview shows the tag with those lines left off.</div>` +
        `<button type="button" class="btn-d" data-act="drop">Print without these fields</button></div>`,
      dropped: `<div class="pv-dropped">Left off this tag: <strong>${empty}</strong> · <button type="button" class="link-btn" data-act="undrop">put them back</button></div>`,
    }[r.status] + (legal && r.status !== "hard" ? '<div class="pv-legal">MRP, MFD and net quantity are normally required on retail packs in India. Check before these tags go on sale.</div>' : "") +
      d.issues.filter((i) => i.level === TD.checks.AMBER).map((i) => `<div class="pv-legal">⚠ ${esc(i.message)}</div>`).join("");
    $("#pv-copies").textContent = String(copies);
    $("#pv-include").checked = r.picked;
    $("#pv-prev").disabled = previewIndex === 0;
    $("#pv-next").disabled = previewIndex === rows.length - 1;
    $("#pv-print").textContent = `Print this row · ${copies} tag${copies === 1 ? "" : "s"}`;
    $("#pv-print").disabled = !TD.checks.printable(r.status) || !copies;
  }

  TD.ui = TD.ui || {};
  TD.ui.batch = { init, grid: () => table, openFile };
})(window.TagDesk);
