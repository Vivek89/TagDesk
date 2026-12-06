/* TagDesk Lite – start-up, shared state, and the events the screens listen to.
 *
 * State lives in TD.state. Screens change it only through TD.app, which then emits one of:
 *   settings  everything was replaced (start-up, import)
 *   fields    columns were added, removed or edited
 *   template  a different layout was chosen
 *   design    layout, company details or printer dpi edited (redraw tags)
 *   batch     a new sheet was loaded
 *   rows      cell values, selection, "print without" or check results changed
 *   sel       the row being edited (and previewed) changed
 */
(function (TD) {
  "use strict";

  TD.VERSION = "0.2.0";
  const $ = (s) => document.querySelector(s);
  const bus = new EventTarget();
  const SAMPLE = { sku: "199155591041", st: "4RE200G501", c: "Passion Plum", g: "Mens", p: "Sweat Shirt", mfd: "12/2025", sz: "M", ch: "1.11", mrp: "7999", q: "8" };
  const SAMPLE_BY_TYPE = { barcode: "199155591041", copies: "1", price: "7999", monthyear: "12/2025", number: "1" };

  /** Run fn once things have been quiet for ms. flush() runs a pending call now. */
  function debounce(fn, ms) {
    let timer = null, pending = null;
    const run = () => {
      clearTimeout(timer);
      timer = null;
      const args = pending;
      pending = null;
      if (args) fn(...args);
    };
    const debounced = (...args) => {
      pending = args;
      clearTimeout(timer);
      timer = setTimeout(run, ms);
    };
    debounced.flush = run;
    return debounced;
  }

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  TD.util = {
    $, esc, debounce,
    download(filename, data, type = "application/octet-stream") {
      const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }));
      const a = Object.assign(document.createElement("a"), { href: url, download: filename });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    toast(message, variant = "dark") {
      const el = document.createElement("div");
      el.className = `toast text-bg-${variant} border-0`;
      el.setAttribute("role", variant === "danger" ? "alert" : "status");
      el.innerHTML = `<div class="toast-body">${esc(message)}</div>`;
      $("#toasts").append(el);
      el.addEventListener("hidden.bs.toast", () => el.remove());
      bootstrap.Toast.getOrCreateInstance(el, { delay: variant === "danger" ? 10000 : 5000 }).show();
    },
    showTab(name) {
      document.querySelectorAll("[role=tab]").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.tab === name)));
      $("#page-batch").hidden = name !== "batch";
      $("#page-design").hidden = name !== "design";
      app.emit(`tab:${name}`);
    },
  };

  const state = (TD.state = { settings: null, batch: null, workbook: null, file: null, sel: 0 });
  const fields = () => state.settings.fields;
  // Settings are small, so they are saved straight away: a refresh right after a change keeps it.
  const saveSettingsSoon = Object.assign(() => TD.storage.saveSettings(state.settings), { flush() {} });
  const saveDraftSoon = debounce(() => {
    const b = state.batch;
    if (b) TD.storage.saveDraft({ name: b.name, sheet: b.sheet, headers: b.headers, sel: state.sel, rows: b.rows.map(({ n, cells, orig, picked, drop }) => ({ n, cells, orig, picked, drop })) });
  }, 600);

  // Save anything still waiting when the page is refreshed or closed.
  window.addEventListener("pagehide", () => {
    saveSettingsSoon.flush();
    saveDraftSoon.flush();
  });

  const app = (TD.app = {
    on: (type, fn) => bus.addEventListener(type, fn),
    emit: (type) => bus.dispatchEvent(new Event(type)),

    // ---- batch -------------------------------------------------------------------------------
    /** Make a table the current batch. Returns the fields whose column isn't in the sheet. */
    loadTable(table, { workbook = null, file = null, restore = null } = {}) {
      state.workbook = workbook;
      state.file = file;
      const missing = TD.fields.match(fields(), table.headers);
      state.batch = {
        name: table.name, sheet: table.sheet, headers: table.headers,
        rows: table.rows.map((r, i) => ({
          id: i + 1, n: r.n, cells: [...r.cells], orig: [...(r.orig || r.cells)], picked: r.picked ?? true, drop: r.drop ?? false,
        })),
      };
      state.batch.rows.forEach(app.check);
      state.sel = Math.min(restore?.sel ?? 0, Math.max(0, state.batch.rows.length - 1));
      saveSettingsSoon();
      for (const type of ["fields", "batch", "rows", "sel"]) app.emit(type);
      saveDraftSoon();
      return missing;
    },

    rows: () => state.batch?.rows || [],
    row: (id) => state.batch.rows[id - 1],
    values: (row) => TD.fields.values(row.cells, fields()),
    edited: (row) => row.cells.some((v, i) => v !== row.orig[i]),
    check(row) {
      row.issues = TD.checks.row(app.values(row), fields());
      row.status = TD.checks.status(row.issues, row.drop);
    },
    copies(row) {
      const f = fields().find((x) => x.type === "copies");
      return f ? parseInt(app.values(row)[f.key], 10) || 0 : 1;
    },
    /** Names of the empty fields a row would print without. */
    emptyFields: (row) => row.issues.filter((i) => i.level === TD.checks.AMBER).map((i) => fields().find((f) => f.key === i.key)?.name || i.key),

    rowsChanged() {
      app.emit("rows");
      saveDraftSoon();
    },

    editCell(id, key, value) {
      const f = fields().find((x) => x.key === key), row = app.row(id);
      row.cells[TD.fields.colIndex(f)] = String(value ?? "").trim();
      app.check(row);
      app.select(id - 1);
      app.rowsChanged();
    },

    select(index) {
      if (state.sel === index) return;
      state.sel = index;
      app.emit("sel");
      saveDraftSoon();
    },

    setPicked(ids) {
      for (const r of app.rows()) r.picked = ids.has(r.id);
      app.rowsChanged();
    },

    setDrop(id, drop) {
      const row = app.row(id);
      row.drop = drop;
      app.check(row);
      app.rowsChanged();
    },

    dropAll() {
      for (const r of app.rows()) if (r.status === "soft") { r.drop = true; app.check(r); }
      app.rowsChanged();
    },

    undoAll() {
      for (const r of app.rows()) { r.cells = [...r.orig]; app.check(r); }
      app.emit("batch");
      app.rowsChanged();
    },

    /** Selected rows that can print (ready, or printing without their empty fields). */
    printable: () => app.rows().filter((r) => r.picked && TD.checks.printable(r.status)),

    summary() {
      const rows = app.rows(), picked = rows.filter((r) => r.picked), printable = app.printable();
      const ready = rows.filter((r) => TD.checks.printable(r.status)).length;
      return {
        total: rows.length, picked: picked.length, ready, errors: rows.length - ready, edited: rows.filter(app.edited).length,
        blocked: picked.length - printable.length, soft: rows.filter((r) => r.status === "soft").length,
        rows: printable.length, tags: printable.reduce((n, r) => n + app.copies(r), 0),
      };
    },

    // ---- tags --------------------------------------------------------------------------------
    /** The laid-out tag for a row, or for sample values when there is no row. */
    drawing(row) {
      const values = row ? app.values(row) : Object.fromEntries(fields().map((f) =>
        [f.key, TD.fields.isFixed(f) ? f.fixed : SAMPLE[f.key] ?? SAMPLE_BY_TYPE[f.type] ?? TD.fields.options(f)[0] ?? f.name]));
      return TD.tag.layout(TD.tag.content(values, fields(), state.settings.company), state.settings.template, state.settings.dpi);
    },
    svg: (row) => TD.tag.toSvg(app.drawing(row)),
    selectedRow: () => app.rows()[state.sel] || null,

    // ---- design ------------------------------------------------------------------------------
    fieldsChanged() {
      app.rows().forEach(app.check);
      saveSettingsSoon();
      for (const type of ["fields", "rows", "design"]) app.emit(type);
      saveDraftSoon();
    },

    designChanged() {
      saveSettingsSoon();
      app.emit("design");
    },

    setTemplate(template) {
      state.settings.template = template;
      app.designChanged();
      app.emit("template");
    },

    /** Replace all settings (start-up or import) and tell every screen. */
    applySettings(settings) {
      state.settings = settings;
      app.rows().forEach(app.check);
      saveSettingsSoon();
      for (const type of ["settings", "fields", "template", "design", "rows"]) app.emit(type);
    },
  });

  function initSettingsMenu() {
    $("#export-settings").onclick = () =>
      TD.util.download("tagdesk-settings.json", TD.storage.exportSettings(state.settings), "application/json");
    $("#import-settings").onclick = () => $("#settings-input").click();
    $("#settings-input").onchange = async (e) => {
      const file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      try {
        app.applySettings(TD.storage.importSettings(state.settings, await file.text()));
        TD.util.toast("Settings imported.", "success");
      } catch (err) {
        TD.util.toast(`Couldn't import settings: ${err.message}`, "danger");
      }
    };
    $("#download-log").onclick = async () => TD.util.download("tagdesk-print-log.csv", await TD.storage.printLogCsv(), "text/csv");
    $("#dpi").onchange = (e) => {
      state.settings.dpi = +e.target.value;
      app.designChanged();
    };
    document.querySelectorAll("[role=tab]").forEach((t) => (t.onclick = () => TD.util.showTab(t.dataset.tab)));
    const updateHeader = () => {
      $("#dpi").value = String(state.settings.dpi);
      $("#stock-label").textContent = TD.tag.sizeLabel(state.settings.template);
    };
    app.on("settings", updateHeader);
    app.on("design", updateHeader);
  }

  async function boot() {
    // Text is measured with the tag fonts, so wait for them before laying anything out.
    const fonts = ["700 16px Tinos", "400 16px Tinos", "italic 400 16px Tinos", "italic 700 16px Tinos", "400 16px Inter", "500 16px Inter", "600 16px Inter"];
    await Promise.all(fonts.map((f) => document.fonts.load(f))).catch(() => {});
    initSettingsMenu();
    TD.ui.batch.init();
    TD.ui.columns.init();
    TD.ui.designer.init();
    app.applySettings(await TD.storage.loadSettings());

    const draft = await TD.storage.loadDraft();
    if (draft?.rows?.length) {
      app.loadTable(draft, { restore: draft });
      TD.util.toast(`Reopened your last batch: ${draft.name}`);
    }
    TD.ready = true;
    document.documentElement.dataset.ready = "true";
  }

  document.addEventListener("DOMContentLoaded", () => boot().catch((e) => {
    console.error(e);
    document.body.insertAdjacentHTML("afterbegin", `<div class="alert alert-danger m-2">TagDesk couldn't start: ${esc(e.message)}</div>`);
  }));
})(window.TagDesk);
