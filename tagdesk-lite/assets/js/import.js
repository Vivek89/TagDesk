/* TagDesk Lite – reading sheets (SheetJS for Excel, Papa Parse for CSV) and writing .xlsx files. */
(function (TD) {
  "use strict";

  const BLOCKED = "Google didn't let the page read this sheet. Share it as \"Anyone with the link · Viewer\", " +
    "or in Google Sheets choose File → Share → Publish to web → Comma-separated values (.csv) and paste that link.";

  /** A cell as text. Plain numbers keep every digit, so a 12-digit SKU never becomes 1.23E+11. */
  function cellText(c) {
    if (!c || c.v == null) return "";
    if (c.t === "n" && (!c.z || c.z === "General")) return Number.isInteger(c.v) ? String(c.v) : String(+c.v.toPrecision(15));
    return String(c.w ?? c.v).trim();
  }

  /**
   * Records → { name, headers, rows: [{ n, cells }] }. The first non-blank record is the header row,
   * blank rows are skipped, every value is text, and n is the row number as the sheet shows it.
   */
  function fromRecords(records, name) {
    const recs = records.map((r) => (r || []).map((c) => String(c ?? "").trim()));
    let first = 0;
    while (first < recs.length && !recs[first].some(Boolean)) first++;
    const head = recs[first] || [];
    const width = Math.max(head.length, ...recs.map((r) => r.length));
    const headers = Array.from({ length: width }, (_, i) => head[i] || "");
    const rows = [];
    for (let i = first + 1; i < recs.length; i++) {
      if (recs[i].some(Boolean)) rows.push({ n: i + 1, cells: headers.map((_, j) => recs[i][j] ?? "") });
    }
    return { name, headers, rows };
  }

  function sheetRecords(ws) {
    if (!ws || !ws["!ref"]) return [];
    const range = XLSX.utils.decode_range(ws["!ref"]);
    const out = [];
    for (let r = 0; r <= range.e.r; r++) {
      const row = [];
      for (let c = 0; c <= range.e.c; c++) row.push(cellText(ws[XLSX.utils.encode_cell({ r, c })]));
      out.push(row);
    }
    return out;
  }

  function fromSheet(workbook, sheet, name) {
    return { ...fromRecords(sheetRecords(workbook.Sheets[sheet]), name), sheet };
  }

  function parseCsv(text, name) {
    return fromRecords(Papa.parse(text.replace(/^﻿/, ""), { skipEmptyLines: false }).data, name);
  }

  /** Read a picked or dropped file. Excel files also return the workbook so another sheet can be chosen. */
  async function readFile(file) {
    if (/\.(csv|txt)$/i.test(file.name)) return { table: parseCsv(await file.text(), file.name) };
    const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", cellNF: true });
    return { table: fromSheet(workbook, workbook.SheetNames[0], file.name), workbook };
  }

  /** The CSV address for a Google Sheets share link (or a published-to-web link). */
  function csvUrl(link) {
    const url = link.trim();
    if (/output=csv|format=csv/.test(url)) return url;
    const gid = (/[#&?]gid=(\d+)/.exec(url) || [])[1];
    if (/\/spreadsheets\/d\/e\//.test(url)) return url.replace(/\/pub(html)?\b.*$/, "/pub") + `?output=csv${gid ? `&gid=${gid}` : ""}`;
    const id = (/\/spreadsheets\/d\/([\w-]+)/.exec(url) || [])[1];
    if (!id) throw new Error("That doesn't look like a Google Sheets link.");
    return `https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=${gid || 0}`;
  }

  async function readLink(link) {
    const url = csvUrl(link);
    let res;
    try {
      res = await fetch(url, { redirect: "follow" });
    } catch (e) {
      throw new Error(BLOCKED);
    }
    const text = res.ok ? await res.text() : "";
    if (!res.ok || /^\s*<(!doctype|html)/i.test(text)) throw new Error(BLOCKED);
    return { table: parseCsv(text, "Google Sheet") };
  }

  /** Write rows of text cells as .xlsx. Every cell is text, so SKUs stay exact when reopened in Excel. */
  function writeXlsx(headers, rows, sheet, filename) {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([headers, ...rows]), (sheet || "Sheet1").slice(0, 31));
    XLSX.writeFile(wb, filename);
  }

  /** A blank sheet with each column's name in the column it is read from. */
  function blankTemplate(fields) {
    const headers = [];
    for (const f of fields) {
      const i = TD.fields.colIndex(f);
      if (i >= 0) headers[i] = f.name;
    }
    writeXlsx(Array.from(headers, (h) => h || ""), [], "Sheet1", "tagdesk-template.xlsx");
  }

  TD.importer = { cellText, fromRecords, fromSheet, parseCsv, readFile, csvUrl, readLink, writeXlsx, blankTemplate };
})(window.TagDesk);
