// Unit level: barcode, checks, column matching, tag text and auto-fit, in real Chromium (real font measurement).
const { test, expect } = require("@playwright/test");
const { openApp } = require("./helpers.cjs");

// Reference patterns from the desktop app's independent Code 128 encoder (tagcore/barcode.py).
const VECTORS = {
  "012345678905": "11010011100110011011001110110111010111011000100001011001101101111010001001100110110011001100011101011",
  "890123456789": "11010011100110110111101100110110011101101110101110110001000010110011011011110110000101001100011101011",
  "ABC-123": "1101001000010100011000100010110001000100011010011011100100111001101100111001011001011100101100001001100011101011",
  "SKU 12": "11010010000110111010001011000111011011101110110110011001001110011011001110010110000101001100011101011",
};

test.beforeEach(async ({ page }) => {
  expect(await openApp(page)).toEqual([]);
});

test("Code 128 matches reference patterns (set C for numeric SKUs, check digit)", async ({ page }) => {
  const patterns = await page.evaluate((values) => Object.fromEntries(values.map((v) => {
    const m = TagDesk.barcode.modules(v);
    const bits = Array(m.width).fill("0");
    for (const [start, n] of m.bars) for (let i = start; i < start + n; i++) bits[i] = "1";
    return [v, bits.join("")];
  })), Object.keys(VECTORS));
  expect(patterns).toEqual(VECTORS);
});

test("bars land on whole printer dots at 203, 300 and 600 dpi, at most about 0.25 mm wide", async ({ page }) => {
  const result = await page.evaluate(() => [203, 300, 600].map((dpi) => {
    TagDesk.state.settings.dpi = dpi;
    const bars = TagDesk.app.drawing(null).items.find((i) => i.t === "bars");
    const dot = 25.4 / dpi, whole = (v) => Math.abs(v / dot - Math.round(v / dot)) < 1e-6;
    return { module: bars.module, whole: whole(bars.module) && whole(bars.x) };
  }));
  for (const r of result) {
    expect(r.whole).toBe(true);
    expect(r.module).toBeLessThanOrEqual(0.26);
  }
});

const CASES = [
  ["barcode", "", 2], ["barcode", "199155591041", 0], ["barcode", "AB-12", 0], ["barcode", "AB 12", 2], ["barcode", "123456789012345678901", 2],
  ["copies", "", 2], ["copies", "3", 0], ["copies", "0", 2], ["copies", "2.5", 2],
  ["price", "7999", 0], ["price", "7999.50", 0], ["price", "₹1,249", 0], ["price", "abc", 2], ["price", "", 1],
  ["number", "1.11", 0], ["number", "1.1.1", 2],
  ["monthyear", "12/2025", 0], ["monthyear", "13/2025", 2], ["monthyear", "2025-12", 2],
  ["choice", "mens", 0], ["choice", "Other", 2],
  ["text", "", 1], ["text", "anything", 0],
];

test("checks: red for wrong values, amber for empty ones, SKU and Qty always needed", async ({ page }) => {
  const levels = await page.evaluate((cases) => cases.map(([type, value]) => {
    const f = TagDesk.fields.field("x", "X", "A", type, { opts: "Mens, Womens" });
    return Math.max(0, ...TagDesk.checks.row({ x: value }, [f]).map((i) => i.level));
  }), CASES);
  expect(levels).toEqual(CASES.map((c) => c[2]));
});

test("a leading # on the SKU is dropped, so the row passes and the barcode encodes the bare SKU", async ({ page }) => {
  const r = await page.evaluate(() => {
    const fields = TagDesk.fields.DEFAULT_FIELDS();
    const cells = (sku) => [sku, "Sweat Shirt", "", "", "", "", "", "", "7999", "1"];
    return ["#199155591041", "# AB-12", "199155591041"].map((sku) => {
      const v = TagDesk.fields.values(cells(sku), fields);
      return { sku: v.sku, red: TagDesk.checks.row(v, fields).filter((i) => i.level === TagDesk.checks.RED).length };
    });
  });
  expect(r).toEqual([{ sku: "199155591041", red: 0 }, { sku: "AB-12", red: 0 }, { sku: "199155591041", red: 0 }]);
});

test("row status: empty fields print only after “Print without them”", async ({ page }) => {
  const s = await page.evaluate(() => {
    const { status } = TagDesk.checks, amber = [{ level: 1 }], red = [{ level: 2 }, { level: 1 }];
    return [status([], false), status(amber, false), status(amber, true), status(red, true)];
  });
  expect(s).toEqual(["good", "soft", "dropped", "hard"]);
});

test("columns follow the sheet's headers by name or alias, and keep their letter otherwise", async ({ page }) => {
  const r = await page.evaluate(() => {
    const fields = TagDesk.fields.DEFAULT_FIELDS();
    const missing = TagDesk.fields.match(fields, ["Barcode", "Product", "Article", "Color", "Gender", "MFD", "Code", "Chest", "MRP"]);
    return { src: Object.fromEntries(fields.map((f) => [f.name, f.src])), missing: missing.map((f) => f.name) };
  });
  expect(r.src).toEqual({ SKU: "A", Product: "B", Style: "C", Colour: "D", Gender: "E", MFD: "F", Size: "G", Chest: "H", "Net quantity": "fixed", "MRP ₹": "I", Qty: "J" });
  expect(r.missing).toEqual(["Qty"]);
});

test("tag text: units, CAPS, price and the digits under the bars", async ({ page }) => {
  const r = await page.evaluate(() => {
    const F = TagDesk.fields;
    return [
      F.format(F.field("a", "Chest", "A", "number", { unit: "m" }), "1.11"),
      F.format(F.field("a", "Colour", "A", "text", { caps: true }), "Passion Plum"),
      TagDesk.tag.money("7999"), TagDesk.tag.money("₹1,249.5"), TagDesk.tag.money("abc"),
      TagDesk.barcode.text("199155591041"), TagDesk.barcode.text("AB-12"),
    ];
  });
  expect(r).toEqual(["1.11 m", "PASSION PLUM", "7 999.00", "1 249.50", "—", "1 991555 91041", "AB-12"]);
});

test("Google Sheets links become CSV addresses", async ({ page }) => {
  const urls = await page.evaluate(() => [
    TagDesk.importer.csvUrl("https://docs.google.com/spreadsheets/d/abc123/edit#gid=42"),
    TagDesk.importer.csvUrl("https://docs.google.com/spreadsheets/d/e/2PACX-x/pubhtml"),
  ]);
  expect(urls).toEqual([
    "https://docs.google.com/spreadsheets/d/abc123/export?format=csv&gid=42",
    "https://docs.google.com/spreadsheets/d/e/2PACX-x/pub?output=csv",
  ]);
});

test("auto-fit: every preset, both orientations, long and short values stay inside the tag", async ({ page }) => {
  const failures = await page.evaluate(() => {
    let seed = 11;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const word = () => Array.from({ length: 1 + Math.floor(rnd() * 12) }, () => "abcdefghijklmnopqrstuvwxyzMW0123456789"[Math.floor(rnd() * 38)]).join("");
    const text = (n) => Array.from({ length: 1 + Math.floor(rnd() * n) }, word).join(" ");
    const { tag, state } = TagDesk, fields = state.settings.fields, FONTS = { Tinos: tag.SERIF, Inter: tag.SANS }, out = [];
    for (const key of Object.keys(tag.PRESETS)) {
      for (const orient of ["portrait", "landscape"]) {
        for (const dpi of [203, 300]) {
          for (let i = 0; i < 12; i++) {
            const t = { ...tag.defaultTemplate(), ...tag.presetLayout(key), orient, pad: Math.floor(rnd() * 21) };
            const values = { sku: "199155591041", st: text(2), c: text(3), g: "Mens", p: text(4), mfd: "12/2025", sz: "M", ch: "1.11", mrp: "7999", q: "1" };
            const company = { mfr: `${text(4)}\n${text(6)}`, mkt: text(5), care: `Phone: ${text(2)}`, site: word() + ".example" };
            const d = tag.layout(tag.content(values, fields, company), t, dpi);
            const overflow = d.issues.some((x) => x.message.includes("doesn't fit"));
            for (const it of d.items) {
              const w = it.t === "bars" ? it.module * (it.bars.at(-1)[0] + it.bars.at(-1)[1]) : tag.width(it.text, it.size, FONTS[it.font], it.ls);
              const where = `${key} ${orient} ${dpi}dpi #${i}`;
              if (!overflow && (it.x < -1e-6 || it.x + w > d.width + 1e-3)) out.push(`${where}: "${it.text || "bars"}" sticks out sideways`);
              if (!overflow && it.y > d.height + 1e-6) out.push(`${where}: below the bottom edge`);
            }
          }
        }
      }
    }
    return out;
  });
  expect(failures).toEqual([]);
});

test("a warning appears when the text would be smaller than the minimum size", async ({ page }) => {
  const messages = await page.evaluate(() => {
    const { tag, state } = TagDesk;
    const t = { ...tag.defaultTemplate(), ...tag.presetLayout("land"), minFont: 6 };
    const company = { mfr: "M/s. Acme\nPlot 12\nTiruppur", mkt: "Acme Brands\nMG Road\nBengaluru", care: "Phone: 1800 123 4567", site: "acme.example" };
    return tag.layout(tag.content({ sku: "199155591041", p: "Sweat Shirt", mrp: "7999", q: "1" }, state.settings.fields, company), t, 203).issues.map((i) => i.message);
  });
  expect(messages.join("\n")).toMatch(/below the 6 pt minimum/);
});

test("text size per column: a chosen size replaces auto-fit, and a too-big one is flagged on its column", async ({ page }) => {
  const r = await page.evaluate(() => {
    const { tag, state } = TagDesk, fields = state.settings.fields;
    const c = tag.content({ sku: "199155591041", st: "4RE200G501", p: "Sweat Shirt", mrp: "7999", q: "1" }, fields, {
      mfr: "M/s. Acme Apparel Pvt Ltd\nPlot 12, Industrial Area\nTiruppur – 641604", mkt: "Acme Brands Pvt Ltd\nMG Road\nBengaluru – 560001",
      care: "Manager – At the above address\nPhone: 1800 123 4567", site: "acme.example",
    });
    const land = { ...tag.defaultTemplate(), ...tag.presetLayout("land") };
    const sizes = (d) => Object.fromEntries(d.columns.map((col) => [col.key, +col.pt.toFixed(2)]));
    const auto = tag.layout(c, land, 203);
    const smaller = tag.layout(c, { ...land, colSize: { L: 3 } }, 203);
    const tooBig = tag.layout(c, { ...land, colSize: { R: 9 } }, 203);
    const portrait = tag.layout(c, { ...tag.defaultTemplate(), colSize: { L: 3 } }, 203); // L belongs to landscape only
    return {
      auto: auto.columns.map((col) => col.chosen), autoOverflow: auto.issues.some((i) => i.overflow),
      smaller: sizes(smaller), leftAuto: +auto.columns[0].autoPt.toFixed(2), rightKept: +auto.columns[1].pt.toFixed(2),
      tooBig: tooBig.issues.filter((i) => i.overflow).map((i) => i.col),
      portraitChosen: portrait.columns[0].chosen,
    };
  });
  expect(r.auto).toEqual([false, false]);
  expect(r.autoOverflow).toBe(false);
  expect(r.smaller).toEqual({ L: 3, R: r.rightKept }); // only the left column changed
  expect(r.leftAuto).toBeGreaterThan(3);
  expect(r.tooBig).toEqual(["R"]);
  expect(r.portraitChosen).toBe(false);
});

test("text size per field and per section: only that line or section changes, and the tag still fits", async ({ page }) => {
  const r = await page.evaluate(() => {
    const { tag, state } = TagDesk;
    const fields = structuredClone(state.settings.fields);
    const values = { sku: "199155591041", st: "4RE200G501", c: "Black", g: "Mens", p: "Sweat Shirt", mfd: "12/2025", sz: "M", ch: "1.11", mrp: "7999", q: "1" };
    const t = tag.defaultTemplate();
    const sizeOf = (d, text) => d.items.find((i) => i.text === text).size;
    const before = tag.layout(tag.content(values, fields, {}), t, 203);
    fields.find((f) => f.key === "sz").size = 1.8; // the Size line ("Code M")
    const bigSize = tag.layout(tag.content(values, fields, {}), t, 203);
    const bigPrice = tag.layout(tag.content(values, state.settings.fields, {}),
      { ...t, blocks: t.blocks.map((b) => (b.id === "price" ? { ...b, scale: 1.5 } : b)) }, 203);
    return {
      sizeRatio: sizeOf(bigSize, "M") / sizeOf(bigSize, "BLACK"),
      styleBefore: sizeOf(before, "BLACK"), styleAfter: sizeOf(bigSize, "BLACK"),
      priceRatio: sizeOf(bigPrice, "₹ 7 999.00") / sizeOf(bigPrice, "BLACK"),
      priceBefore: sizeOf(before, "₹ 7 999.00") / sizeOf(before, "BLACK"),
      overflow: [bigSize, bigPrice].some((d) => d.issues.some((i) => i.overflow)),
      steps: [tag.nextScale(1, 1), tag.nextScale(2.5, 1), tag.nextScale(0.5, -1), tag.nextScale(undefined, -1)],
    };
  });
  expect(r.sizeRatio).toBeCloseTo(1.8, 5);
  expect(r.styleAfter).toBeLessThanOrEqual(r.styleBefore); // the rest shrinks a little to make room, if needed
  expect(r.priceRatio).toBeCloseTo(r.priceBefore * 1.5, 5);
  expect(r.overflow).toBe(false);
  expect(r.steps).toEqual([1.1, 2.5, 0.5, 0.9]);
});

test("formatting a field's value: bold and italic", async ({ page }) => {
  const r = await page.evaluate(() => {
    const { tag, state } = TagDesk, fields = structuredClone(state.settings.fields), t = tag.defaultTemplate();
    const set = (key, fmt) => Object.assign(fields.find((f) => f.key === key), fmt);
    set("st", { bold: false }); set("c", { italic: true }); set("p", { bold: false, italic: true });
    const values = { sku: "199155591041", st: "4RE200G501", c: "Black", g: "Mens", p: "Sweat Shirt", mfd: "12/2025", sz: "M", ch: "1.11", mrp: "7999", q: "1" };
    const d = tag.layout(tag.content(values, fields, {}), t, 203);
    const item = (text) => d.items.find((i) => i.text === text);
    const look = (text) => `${item(text).weight}/${item(text).style}`;
    return {
      looks: [look("4RE200G501"), look("BLACK"), look("Sweat Shirt"), look("MENS"), look("Style")],
      sameSize: item("Sweat Shirt").size === item("MENS").size,
      svgItalic: tag.toSvg(d).includes('font-style="italic"'),
    };
  });
  // regular, bold italic, regular italic, the default bold, and the label keeps the tag's bold
  expect(r.looks).toEqual(["normal/normal", "bold/italic", "normal/italic", "bold/normal", "bold/normal"]);
  expect(r.sameSize).toBe(true);
  expect(r.svgItalic).toBe(true);
});
