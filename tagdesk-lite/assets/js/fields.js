/* TagDesk Lite – columns: field types, the default column set, matching sheet headers and reading values. */
window.TagDesk = window.TagDesk || {};
(function (TD) {
  "use strict";

  const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
  // Types a user can pick. "barcode" and "copies" are special: one of each, always present.
  const TYPES = { text: "Text", number: "Number", price: "Price (₹)", monthyear: "Month / year", choice: "Choice list" };
  const SPECIAL = { barcode: "Barcode (SKU)", copies: "Copies" };

  // Header spellings that mean the same column (compared lower case, letters and digits only).
  const ALIASES = {
    colour: "color", article: "style", articleno: "style", stylecode: "style", code: "size", sizecode: "size",
    barcode: "sku", ean: "sku", itemcode: "sku", productname: "product", item: "product", itemname: "product",
    mrp: "mrp", mrpinr: "mrp", price: "mrp", maxretailprice: "mrp", mfg: "mfd", mfgdate: "mfd", mfddate: "mfd",
    quantity: "qty", copies: "qty", labels: "qty", tags: "qty", netqty: "netquantity", chestsize: "chest",
  };
  const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const canon = (s) => ALIASES[norm(s)] || norm(s);

  /**
   * A column. src is a sheet column letter ("A"…"Z") or "fixed" (the same text on every tag).
   * size is its text size on the tag next to the other lines: 1 = 100%.
   * bold / italic format its value on the tag (the label keeps the tag's own style).
   */
  function field(key, name, src, type = "text", extra = {}) {
    return { key, name, tag: name, src, type, unit: "", opts: "", fixed: "", caps: false, onTag: true, size: 1,
             bold: true, italic: false, ...extra };
  }

  const DEFAULT_FIELDS = () => [
    field("sku", "SKU", "A", "barcode", { tag: "" }),
    field("st", "Style", "B", "text", { caps: true }),
    field("c", "Colour", "C", "text", { tag: "Color", caps: true }),
    field("g", "Gender", "D", "choice", { opts: "Mens, Womens, Unisex, Kids", caps: true }),
    field("p", "Product", "E"),
    field("mfd", "MFD", "F", "monthyear"),
    field("sz", "Size", "G", "text", { tag: "Code" }),
    field("ch", "Chest", "H", "number", { tag: "Chest Size", unit: "m" }),
    field("nq", "Net quantity", "fixed", "text", { tag: "Net Quantity", fixed: "1 Number" }),
    field("mrp", "MRP ₹", "I", "price", { tag: "MRP" }),
    field("q", "Qty", "J", "copies", { tag: "" }),
  ];

  const isSpecial = (f) => f.type in SPECIAL;
  /** Is a formatting option on? Bold is on unless switched off (the design's tag is all bold). */
  const formatOn = (f, k) => (k === "bold" ? f.bold !== false : !!f[k]);
  const isFixed = (f) => f.src === "fixed";
  const colIndex = (f) => (isFixed(f) ? -1 : LETTERS.indexOf(f.src));
  const options = (f) => String(f.opts || "").split(",").map((o) => o.trim()).filter(Boolean);

  /**
   * Point each sheet field at the header with the same name (or an alias). Fields whose name isn't
   * found keep their column letter. Returns the fields whose column isn't in the sheet at all.
   */
  function match(fields, headers) {
    const byName = new Map();
    headers.forEach((h, i) => byName.has(canon(h)) || byName.set(canon(h), i));
    for (const f of fields) {
      if (isFixed(f)) continue;
      const i = [f.name, f.tag].map((n) => byName.get(canon(n))).find((x) => x !== undefined);
      if (i !== undefined && i < LETTERS.length) f.src = LETTERS[i];
    }
    return fields.filter((f) => !isFixed(f) && colIndex(f) >= headers.length);
  }

  /** Raw text of every field for one row of cells: { key: value }. A leading "#" on the SKU is dropped ("#1991…" → "1991…"). */
  function values(cells, fields) {
    const out = {};
    for (const f of fields) {
      const v = String(isFixed(f) ? f.fixed : cells[colIndex(f)] ?? "").trim();
      out[f.key] = f.type === "barcode" ? v.replace(/^#\s*/, "") : v;
    }
    return out;
  }

  /** How a value reads on the tag: unit after numbers, CAPS. */
  function format(f, v) {
    if (!v) return "";
    if (f.type === "number" && f.unit) v = `${v} ${f.unit}`;
    return f.caps ? v.toUpperCase() : v;
  }

  function uniqueKey(fields) {
    let n = fields.length + 1;
    while (fields.some((f) => f.key === `x${n}`)) n++;
    return `x${n}`;
  }

  /** A new column on the first letter no field uses yet (or a fixed value when all 26 are taken). */
  function newField(fields) {
    const used = new Set(fields.map((f) => f.src));
    return field(uniqueKey(fields), "New column", LETTERS.find((l) => !used.has(l)) || "fixed");
  }

  TD.fields = { LETTERS, TYPES, SPECIAL, DEFAULT_FIELDS, field, isSpecial, formatOn, isFixed, colIndex, options, canon, match, values, format, newField };
})(window.TagDesk);
