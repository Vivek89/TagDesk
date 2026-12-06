/* TagDesk Lite – settings, the batch draft and the print log in IndexedDB, plus settings export/import. */
(function (TD) {
  "use strict";

  const VERSION = 2; // bump when the settings shape changes; older saved settings are replaced by defaults
  const LOG_MAX = 1000;
  let memory = null; // used when the browser blocks IndexedDB (e.g. some private windows)

  async function get(key) {
    if (memory) return memory.get(key);
    try {
      return await idbKeyval.get(key);
    } catch (e) {
      console.warn("IndexedDB unavailable; settings last until the page closes", e);
      memory = new Map();
      return undefined;
    }
  }

  async function set(key, value) {
    if (memory) return void memory.set(key, value);
    try {
      await idbKeyval.set(key, value);
    } catch (e) {
      memory = new Map([[key, value]]);
    }
  }

  function defaults() {
    return {
      version: VERSION,
      fields: TD.fields.DEFAULT_FIELDS(),
      template: TD.tag.defaultTemplate(),
      templates: {}, // saved with "Save template", shown under "Start from"
      company: { mfr: "", mkt: "", care: "", site: "" },
      dpi: 203,
      source: "excel",
      link: "",
    };
  }

  async function loadSettings() {
    const saved = await get("settings");
    return saved?.version === VERSION ? { ...defaults(), ...saved } : defaults();
  }

  const saveSettings = (s) => set("settings", s);
  const loadDraft = async () => {
    const d = await get("draft");
    return d?.version === VERSION ? d : null;
  };
  const saveDraft = (d) => set("draft", { ...d, version: VERSION });

  async function logPrint(entry) {
    const log = (await get("printLog")) || [];
    log.push(entry);
    await set("printLog", log.slice(-LOG_MAX));
  }

  const csvCell = (v) => (/[",\r\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));

  async function printLogCsv() {
    const log = (await get("printLog")) || [];
    const rows = [["Date", "Rows", "Tags", "Layout", "Printed without"],
      ...log.map((e) => [e.date, e.rows, e.tags, e.layout, (e.leftOff || []).join("; ")])];
    return rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
  }

  /** Columns, layouts and company details as one JSON file, to copy to other packing PCs. */
  function exportSettings(s) {
    const { fields, template, templates, company, dpi } = s;
    return JSON.stringify({ app: "TagDesk Lite", version: VERSION, exported: new Date().toISOString(), fields, template, templates, company, dpi }, null, 2);
  }

  /** Merge an exported file into the current settings (imported templates win on name clashes). */
  function importSettings(current, text) {
    const s = JSON.parse(text);
    if (!s || s.version !== VERSION || !Array.isArray(s.fields) || !s.template) throw new Error("This isn't a TagDesk Lite settings file.");
    return { ...current, fields: s.fields, template: s.template, templates: { ...current.templates, ...s.templates }, company: s.company || current.company, dpi: s.dpi || current.dpi };
  }

  TD.storage = { loadSettings, saveSettings, loadDraft, saveDraft, logPrint, printLogCsv, exportSettings, importSettings };
})(window.TagDesk);
