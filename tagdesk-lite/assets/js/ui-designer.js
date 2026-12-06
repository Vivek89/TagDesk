/* TagDesk Lite – the column editor (opened from Batch print) and the Tag designer screen. */
(function (TD) {
  "use strict";

  const $ = (s) => document.querySelector(s);
  const esc = (s) => TD.util.esc(s);
  const settings = () => TD.state.settings;
  const fields = () => settings().fields;
  const ARROW = {
    up: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"></path></svg>',
    down: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M19 12l-7 7-7-7"></path></svg>',
  };
  const TRASH = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"></path></svg>';
  const ALIGN = {
    left: '<path d="M4 6h16M4 12h10M4 18h14"></path>',
    center: '<path d="M4 6h16M7 12h10M5 18h14"></path>',
    right: '<path d="M4 6h16M10 12h10M6 18h14"></path>',
  };
  const GRIP = '<svg class="grip" width="16" height="16" viewBox="0 0 24 24" fill="#64748B" aria-hidden="true"><circle cx="9" cy="6" r="1.6"></circle><circle cx="15" cy="6" r="1.6"></circle><circle cx="9" cy="12" r="1.6"></circle><circle cx="15" cy="12" r="1.6"></circle><circle cx="9" cy="18" r="1.6"></circle><circle cx="15" cy="18" r="1.6"></circle></svg>';

  const FORMATS = [["bold", "B", "Bold"], ["italic", "I", "Italic"]];

  /** B / I toggles for how a field's value prints on the tag. */
  function formatButtons(f) {
    return `<div class="fmt" role="group" aria-label="Formatting for ${esc(f.name)}">${FORMATS.map(([k, text, label]) =>
      `<button type="button" class="seg sm fmt-${k}" data-act="fmt" data-val="${k}" aria-pressed="${TD.fields.formatOn(f, k)}" ` +
      `aria-label="${label}: ${esc(f.name)}" title="${label}">${text}</button>`).join("")}</div>`;
  }

  function toggleFormat(f, k) {
    f[k] = !TD.fields.formatOn(f, k);
    TD.app.designChanged();
  }

  /** − 100% + buttons for a field's or section's text size, next to the rest of the tag. */
  function stepper(act, scale, name, cls) {
    const { min, max } = TD.tag.SCALE_RANGE, now = scale || 1;
    return `<div class="stepper" role="group" aria-label="Text size for ${esc(name)}">` +
      `<button type="button" class="${cls}" data-act="${act}" data-val="-1" aria-label="Smaller ${esc(name)}" title="Smaller"${now <= min ? " disabled" : ""}>−</button>` +
      `<output class="${now === 1 ? "" : "changed"}">${Math.round(now * 100)}%</output>` +
      `<button type="button" class="${cls}" data-act="${act}" data-val="1" aria-label="Bigger ${esc(name)}" title="Bigger"${now >= max ? " disabled" : ""}>+</button></div>`;
  }

  /** Re-render a list, then put keyboard focus back on the same control. */
  function keepFocus(container, render) {
    const el = document.activeElement;
    const key = container.contains(el) ? el.closest("[data-key],[data-id]") : null;
    const sel = key && el.dataset.act ? `[data-act="${el.dataset.act}"]${el.dataset.val ? `[data-val="${el.dataset.val}"]` : ""}` : null;
    const attr = key?.dataset.key ? `[data-key="${CSS.escape(key.dataset.key)}"]` : key ? `[data-id="${CSS.escape(key.dataset.id)}"]` : null;
    render();
    if (attr && sel) container.querySelector(`${attr} ${sel}`)?.focus();
  }

  // =============================================================================================
  // Column editor
  // =============================================================================================
  let open = false;
  let ownEdit = false; // the editor itself changed a text value: don't re-render under the user's cursor

  const columns = {
    init() {
      $("#done-cols").onclick = () => columns.toggle(false);
      $("#reset-cols").onclick = () => {
        if (!confirm("Put the columns back to the defaults?")) return;
        settings().fields = TD.fields.DEFAULT_FIELDS();
        if (TD.state.batch) TD.fields.match(fields(), TD.state.batch.headers);
        TD.app.fieldsChanged();
      };
      $("#add-col").onclick = () => {
        fields().push(TD.fields.newField(fields()));
        TD.app.fieldsChanged();
        $("#cols-body tr:last-child input[data-prop=name]")?.select();
      };
      $("#cols-body").addEventListener("change", onChange);
      $("#cols-body").addEventListener("click", onClick);
      TD.app.on("fields", () => open && !ownEdit && keepFocus($("#cols-body"), render));
      TD.app.on("batch", () => open && render());
    },

    toggle(force) {
      open = force ?? !open;
      $("#col-editor").hidden = !open;
      $("#toggle-cols").textContent = open ? "Close column editor" : "Edit columns";
      $("#toggle-cols").setAttribute("aria-expanded", String(open));
      if (open) {
        render();
        $("#col-editor").scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    },
  };

  function onChange(e) {
    const el = e.target, prop = el.dataset.prop;
    if (!prop) return;
    const f = fields().find((x) => x.key === el.closest("tr").dataset.key);
    const v = el.type === "checkbox" ? el.checked : el.value;
    if (prop === "name" && !v.trim()) { el.value = f.name; return; }
    f[prop] = typeof v === "string" ? v.trim() : v;
    ownEdit = !["src", "type"].includes(prop); // those change which controls the row shows
    try {
      TD.app.fieldsChanged();
    } finally {
      ownEdit = false;
    }
  }

  function onClick(e) {
    const btn = e.target.closest("button[data-act]");
    if (!btn) return;
    const list = fields(), i = list.findIndex((f) => f.key === btn.closest("tr").dataset.key), act = btn.dataset.act;
    if (act === "size" || act === "fmt") {
      if (act === "size") list[i].size = TD.tag.nextScale(list[i].size, +btn.dataset.val);
      else toggleFormat(list[i], btn.dataset.val);
      keepFocus($("#cols-body"), render);
      return TD.app.designChanged();
    }
    if (act === "remove") list.splice(i, 1);
    else if (act === "up") [list[i - 1], list[i]] = [list[i], list[i - 1]];
    else if (act === "down") [list[i + 1], list[i]] = [list[i], list[i + 1]];
    TD.app.fieldsChanged();
  }

  function render() {
    const headers = TD.state.batch?.headers || [];
    const list = fields();
    const option = (v, l, cur) => `<option value="${esc(v)}"${v === cur ? " selected" : ""}>${esc(l)}</option>`;
    $("#cols-body").innerHTML = list.map((f, i) => {
      const special = TD.fields.isSpecial(f), fixed = TD.fields.isFixed(f);
      const extra = fixed ? ["fixed", "Same on every tag", "Fixed value"] : f.type === "number" ? ["unit", "Unit, e.g. m", "Unit"] : f.type === "choice" ? ["opts", "Choices, comma-separated", "Choices"] : null;
      const srcOptions = TD.fields.LETTERS.map((l, j) => option(l, `Column ${l}${headers[j] ? ` · ${headers[j]}` : ""}`, f.src)).join("") +
        (special ? "" : option("fixed", "Fixed value", f.src));
      return `<tr data-key="${esc(f.key)}">
        <td><input class="cell-input" style="width:118px" data-prop="name" value="${esc(f.name)}" aria-label="Column name"></td>
        <td>${special ? `<span class="note">${f.type === "barcode" ? "Printed as the barcode" : "Number of copies"}</span>`
          : `<input class="cell-input" style="width:104px" data-prop="tag" value="${esc(f.tag)}" aria-label="Label on tag for ${esc(f.name)}">`}</td>
        <td><select class="cell-input" style="width:${headers.length ? 150 : 112}px" data-prop="src" aria-label="Where ${esc(f.name)} comes from">${srcOptions}</select></td>
        <td>${special ? `<span class="type-name">${TD.fields.SPECIAL[f.type]}</span>`
          : `<select class="cell-input" style="width:118px" data-prop="type" aria-label="Type of ${esc(f.name)}">${Object.entries(TD.fields.TYPES).map(([k, l]) => option(k, l, f.type)).join("")}</select>`}</td>
        <td>${extra ? `<input class="cell-input" style="width:132px" data-prop="${extra[0]}" value="${esc(f[extra[0]])}" placeholder="${extra[1]}" aria-label="${extra[2]} for ${esc(f.name)}">` : ""}</td>
        <td>${special ? "" : `<input type="checkbox" data-prop="onTag" aria-label="Print ${esc(f.name)} on the tag"${f.onTag ? " checked" : ""}>`}</td>
        <td>${special || f.type === "price" ? "" : `<input type="checkbox" data-prop="caps" aria-label="Print ${esc(f.name)} in capitals"${f.caps ? " checked" : ""}>`}</td>
        <td>${special ? "" : formatButtons(f)}</td>
        <td>${special ? "" : stepper("size", f.size, f.name, "icon-btn")}</td>
        <td><div class="btn-row nowrap" style="gap:4px">
          <button type="button" class="icon-btn" data-act="up" aria-label="Move ${esc(f.name)} up"${i === 0 ? " disabled" : ""}>${ARROW.up}</button>
          <button type="button" class="icon-btn" data-act="down" aria-label="Move ${esc(f.name)} down"${i === list.length - 1 ? " disabled" : ""}>${ARROW.down}</button>
        </div></td>
        <td><button type="button" class="btn-remove" data-act="remove" aria-label="Remove column ${esc(f.name)}" title="Remove column"${special ? " disabled" : ""}>${TRASH}</button></td>
      </tr>`;
    }).join("");
  }

  // =============================================================================================
  // Tag designer
  // =============================================================================================
  const tpl = () => settings().template;

  /** Change the layout. Anything but padding and barcode height makes it "Custom". */
  function setLayout(patch, { keepPreset = false } = {}) {
    Object.assign(tpl(), patch);
    if (!keepPreset) Object.assign(tpl(), { preset: null, saved: null });
    TD.app.designChanged();
  }

  const designer = {
    init() {
      $("#presets").onclick = (e) => {
        const btn = e.target.closest("button");
        if (!btn) return;
        const t = tpl();
        if (btn.dataset.preset) TD.app.setTemplate({ ...t, ...TD.tag.presetLayout(btn.dataset.preset), saved: null });
        else TD.app.setTemplate({ ...structuredClone(settings().templates[btn.dataset.saved]), saved: btn.dataset.saved });
      };
      $("#orients").onclick = (e) => {
        const btn = e.target.closest("button[data-orient]");
        if (btn) setLayout({ orient: btn.dataset.orient });
      };
      $("#d-pad").oninput = (e) => setLayout({ pad: +e.target.value }, { keepPreset: true });
      $("#d-bar").oninput = (e) => setLayout({ barH: +e.target.value }, { keepPreset: true });
      $("#d-name").onchange = (e) => { tpl().name = e.target.value.trim(); TD.app.designChanged(); };
      $("#save-tpl").onclick = saveTemplate;
      $("#use-layout").onclick = () => TD.util.showTab("batch");
      initSections();
      $("#col-sizes").onclick = onSizeClick;
      for (const type of ["settings", "template", "design"]) TD.app.on(type, renderAll);
      for (const type of ["sel", "rows", "fields"]) TD.app.on(type, renderPreview);
    },
  };

  // ---- text size per column (A− / A+ / Auto) ---------------------------------------------------
  let shownColumns = []; // the columns of the tag in the preview, with their automatic sizes

  /** A− / A+ start from the size the column has now (the automatic one, if none was chosen). */
  function onSizeClick(e) {
    const btn = e.target.closest("button[data-act]");
    if (!btn) return;
    const col = shownColumns.find((c) => c.key === btn.closest("[data-col]").dataset.col);
    const { min, max, step } = TD.tag.SIZE_RANGE;
    const sizes = { ...(tpl().colSize || {}) };
    const now = col.chosen ? col.pt : Math.floor(col.autoPt / step) * step;
    if (btn.dataset.act === "auto") delete sizes[col.key];
    else sizes[col.key] = Math.round(Math.min(max, Math.max(min, now + (btn.dataset.act === "bigger" ? step : -step))) / step) * step;
    keepFocus($("#col-sizes"), () => setLayout({ colSize: sizes }, { keepPreset: true }));
  }

  function renderSizes(d) {
    shownColumns = d.columns;
    const { min, max } = TD.tag.SIZE_RANGE;
    $("#col-sizes").innerHTML = d.columns.map((c) => {
      const name = c.key === "P" ? "All text" : c.label;
      const over = d.issues.some((i) => i.overflow && i.col === c.key);
      return `<div class="size-ctl" data-col="${c.key}" data-id="${c.key}">
        <span class="size-name">${esc(name)}</span>
        <button type="button" class="seg" data-act="smaller" aria-label="Smaller text: ${esc(name)}" title="Smaller"${c.pt <= min ? " disabled" : ""}>A−</button>
        <output class="${over ? "over" : ""}" aria-live="polite">${c.pt.toFixed(2).replace(/0$/, "")} pt<small>${c.chosen ? (over ? "too big" : "chosen") : "auto"}</small></output>
        <button type="button" class="seg" data-act="bigger" aria-label="Bigger text: ${esc(name)}" title="Bigger"${c.pt >= max ? " disabled" : ""}>A+</button>
        <button type="button" class="seg" data-act="auto" aria-pressed="${!c.chosen}" title="Fit the text to the tag">Auto</button>
      </div>`;
    }).join("");
  }

  function initSections() {
    const list = $("#sections");
    Sortable.create(list, {
      handle: ".grip",
      animation: 150,
      onEnd: () => {
        const order = [...list.children].map((li) => li.dataset.id);
        setLayout({ blocks: [...tpl().blocks].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)) });
      },
    });
    list.addEventListener("change", (e) => {
      if (e.target.closest(".sub-field")) return onDetailChange(e);
      if (e.target.dataset.act !== "on") return;
      const blocks = tpl().blocks.map((b) => (b.id === e.target.closest("li").dataset.id ? { ...b, on: e.target.checked } : b));
      setLayout({ blocks });
    });
    list.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-act]");
      if (!btn) return;
      if (btn.closest(".sub-field")) return onDetailClick(btn);
      const blocks = [...tpl().blocks], i = blocks.findIndex((b) => b.id === btn.closest("li").dataset.id);
      const act = btn.dataset.act;
      if (act === "expand") {
        if (expanded.has(blocks[i].id)) expanded.delete(blocks[i].id); else expanded.add(blocks[i].id);
        return keepFocus($("#sections"), () => renderSections(tpl(), tpl().orient === "landscape"));
      }
      if (act === "scale") {
        blocks[i] = { ...blocks[i], scale: TD.tag.nextScale(blocks[i].scale, +btn.dataset.val) };
        return setLayout({ blocks }, { keepPreset: true });
      }
      if (act === "col" || act === "align") blocks[i] = { ...blocks[i], [act]: btn.dataset.val };
      else if (act === "up" && i > 0) [blocks[i - 1], blocks[i]] = [blocks[i], blocks[i - 1]];
      else if (act === "down" && i < blocks.length - 1) [blocks[i + 1], blocks[i]] = [blocks[i], blocks[i + 1]];
      else return;
      setLayout({ blocks });
    });
  }

  // ---- the fields inside "Product details" ---------------------------------------------------
  const expanded = new Set(); // sections opened with the expand button (only Product details has one)
  const isDetail = (f) => !TD.fields.isSpecial(f) && f.type !== "price"; // fields printed in Product details
  const SUB_GRIP = GRIP.replace('class="grip"', 'class="sub-grip"');
  const CHEVRON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"></path></svg>';

  /** Put the detail fields in a new order, keeping the other fields where they are. */
  function reorderDetails(keys) {
    const list = fields(), ordered = keys.map((k) => list.find((f) => f.key === k));
    let n = 0;
    settings().fields = list.map((f) => (isDetail(f) ? ordered[n++] : f));
    TD.app.fieldsChanged();
  }

  function onDetailChange(e) {
    const el = e.target, f = fields().find((x) => x.key === el.closest(".sub-field").dataset.key);
    if (el.dataset.act === "tag") f.tag = el.value.trim();
    else if (el.dataset.act === "onTag" || el.dataset.act === "caps") f[el.dataset.act] = el.checked;
    else return;
    TD.app.fieldsChanged();
  }

  function onDetailClick(btn) {
    const key = btn.closest(".sub-field").dataset.key, act = btn.dataset.act;
    if (act === "size" || act === "fmt") {
      const f = fields().find((x) => x.key === key);
      if (act === "fmt") return toggleFormat(f, btn.dataset.val);
      f.size = TD.tag.nextScale(f.size, +btn.dataset.val);
      return TD.app.designChanged();
    }
    const keys = fields().filter(isDetail).map((f) => f.key), i = keys.indexOf(key), j = act === "fup" ? i - 1 : i + 1;
    if (j < 0 || j >= keys.length) return;
    [keys[i], keys[j]] = [keys[j], keys[i]];
    reorderDetails(keys);
  }

  function renderDetailFields() {
    const list = fields().filter(isDetail);
    return `<div class="sub-fields" id="sub-details">
      <p class="hint-s m0">Each field prints as one line: its label, then its value. Changes here also show in Edit columns.</p>
      <ol class="sub-list" aria-label="Fields in Product details">${list.map((f, i) => `
        <li class="sub-field${f.onTag ? "" : " off"}" data-key="${esc(f.key)}">
          ${SUB_GRIP}
          <input type="checkbox" data-act="onTag" aria-label="Print ${esc(f.name)} on the tag" title="Print on the tag"${f.onTag ? " checked" : ""}>
          <input class="cell-input" data-act="tag" value="${esc(f.tag)}" placeholder="${esc(f.name)}" aria-label="Label on tag for ${esc(f.name)}" style="width:130px">
          <span class="sub-src">${esc(f.name)} · ${TD.fields.isFixed(f) ? "fixed value" : `column ${f.src}`}</span>
          <label class="sub-caps"><input type="checkbox" data-act="caps"${f.caps ? " checked" : ""}> CAPS</label>
          ${formatButtons(f)}
          ${stepper("size", f.size, f.name, "seg icon")}
          <div class="group">
            <button type="button" class="seg icon" data-act="fup" aria-label="Move ${esc(f.name)} up" title="Move up"${i === 0 ? " disabled" : ""}>${ARROW.up}</button>
            <button type="button" class="seg icon" data-act="fdown" aria-label="Move ${esc(f.name)} down" title="Move down"${i === list.length - 1 ? " disabled" : ""}>${ARROW.down}</button>
          </div>
        </li>`).join("")}
      </ol>
    </div>`;
  }

  function saveTemplate() {
    const name = $("#d-name").value.trim();
    if (!name) return TD.util.toast("Give the template a name first.", "warning");
    tpl().name = name;
    tpl().saved = name;
    settings().templates[name] = structuredClone(tpl());
    TD.app.designChanged();
    TD.util.toast(`Saved template “${name}”.`, "success");
  }

  function renderAll() {
    const t = tpl(), [W, H] = TD.tag.pageSize(t), land = t.orient === "landscape";
    const short = Math.min(t.width, t.height), long = Math.max(t.width, t.height);

    const presetBtn = (attr, title, sub, pressed) =>
      `<button type="button" class="preset" ${attr} aria-pressed="${pressed}"><span class="title">${esc(title)}</span><span class="sub">${esc(sub)}</span></button>`;
    $("#presets").innerHTML =
      Object.entries(TD.tag.PRESETS).map(([k, p]) => presetBtn(`data-preset="${k}"`, p.title, p.sub, t.preset === k)).join("") +
      Object.keys(settings().templates).map((n) => presetBtn(`data-saved="${esc(n)}"`, n, "Saved template", !t.preset && t.saved === n)).join("");

    $("#orients").innerHTML = [["portrait", `Portrait ${short} × ${long}`, 10, 16], ["landscape", `Landscape ${long} × ${short}`, 16, 10]]
      .map(([o, label, w, h]) => `<button type="button" class="pill" data-orient="${o}" aria-pressed="${t.orient === o}">` +
        `<span class="orient-icon" style="width:${w}px;height:${h}px"></span>${label}</button>`).join("");

    $("#d-pad").value = t.pad;
    $("#pad-note").textContent = `${t.pad}% · ${((Math.min(W, H) * t.pad) / 100).toFixed(1)} mm`;
    $("#d-bar").value = t.barH;
    $("#bar-note").textContent = `${t.barH} mm`;
    $("#sec-hint").textContent = `Drag or use the arrows to reorder${land ? " · L / R picks the column" : ""} · − / + makes a section's text smaller or bigger`;
    if (document.activeElement !== $("#d-name")) $("#d-name").value = t.name || "";
    $("#design-preview").style.flexBasis = `${W * 10 + 34}px`;

    keepFocus($("#sections"), () => renderSections(t, land));
    renderPreview();
  }

  function renderSections(t, land) {
    const n = t.blocks.length;
    const seg = (act, val, label, pressed, inner, icon = false) =>
      `<button type="button" class="seg${icon ? " icon" : ""}" data-act="${act}" data-val="${val}" aria-pressed="${pressed}" aria-label="${esc(label)}" title="${esc(label)}">${inner}</button>`;
    $("#sections").innerHTML = t.blocks.map((b, i) => {
      const name = TD.tag.BLOCKS[b.id], open = expanded.has(b.id);
      const expand = b.id === "details"
        ? `<button type="button" class="seg icon expand" data-act="expand" aria-expanded="${open}" aria-controls="sub-details" ` +
          `aria-label="${open ? "Hide" : "Show"} the fields in ${esc(name)}" title="${open ? "Hide" : "Show"} its fields">${CHEVRON}</button>`
        : "";
      const count = b.id === "details" ? `<span class="sub-count">${fields().filter(isDetail).length} fields</span>` : "";
      return `<li data-id="${b.id}" class="${b.on ? "" : "off"}">
        ${GRIP}${expand}
        <label class="sec-name"><input type="checkbox" data-act="on"${b.on ? " checked" : ""}>${esc(name)}${count}</label>
        ${land ? `<div class="group" role="group" aria-label="Column for ${esc(name)}">${[["L", "left"], ["R", "right"]]
          .map(([c, w]) => seg("col", c, `${name} in ${w} column`, (b.col || "L") === c, c)).join("")}</div>` : ""}
        <div class="group" role="group" aria-label="Alignment for ${esc(name)}">${Object.entries(ALIGN)
          .map(([a, path]) => seg("align", a, `Align ${name} ${a}`, (b.align || "left") === a,
            `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">${path}</svg>`, true)).join("")}</div>
        ${b.id === "barcode" ? "" : stepper("scale", b.scale, name, "seg icon")}
        <div class="group">
          <button type="button" class="seg icon" data-act="up" aria-label="Move ${esc(name)} up" title="Move up"${i === 0 ? " disabled" : ""}>${ARROW.up}</button>
          <button type="button" class="seg icon" data-act="down" aria-label="Move ${esc(name)} down" title="Move down"${i === n - 1 ? " disabled" : ""}>${ARROW.down}</button>
        </div>
        ${b.id === "details" && open ? renderDetailFields() : ""}
      </li>`;
    }).join("");
    const sub = $("#sections .sub-list");
    if (sub) Sortable.create(sub, { handle: ".sub-grip", animation: 150, onEnd: () => reorderDetails([...sub.children].map((li) => li.dataset.key)) });
  }

  function renderPreview() {
    if ($("#page-design").hidden && !TD.state.settings) return;
    const row = TD.app.selectedRow(), d = TD.app.drawing(row);
    $("#design-sub").textContent = `${TD.tag.sizeLabel(tpl())} · ${row ? `sample: row ${row.n}` : "sample tag"}`;
    $("#design-tag").innerHTML = TD.tag.toScreenSvg(d, 10);
    keepFocus($("#col-sizes"), () => renderSizes(d));
    $("#design-issues").innerHTML = d.issues.map((i) =>
      `<li class="${i.level === TD.checks.RED ? "red" : "amber"}">${i.level === TD.checks.RED ? "✕" : "⚠"} ${esc(i.message)}</li>`).join("");
  }

  TD.ui = TD.ui || {};
  TD.ui.columns = columns;
  TD.ui.designer = designer;
})(window.TagDesk);
