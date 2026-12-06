// Output level: barcodes decode, print pages and the exported PDF are exact size with one page per copy.
const fs = require("fs");
const { test, expect } = require("@playwright/test");
const { PDFDocument } = require("pdf-lib");
const { openApp, loadFixture, stubPrint } = require("./helpers.cjs");

const mm = (pt) => (pt * 25.4) / 72;

/** Render tags to PNG at 2 pixels per printer dot, in the page. */
function renderTags(page, dpi, preset, extraSkus) {
  return page.evaluate(async ({ dpi, preset, extraSkus }) => {
    const { app, tag, state } = TagDesk;
    state.settings.dpi = dpi;
    Object.assign(state.settings.template, tag.presetLayout(preset));
    const tags = app.printable().map((r) => ({ sku: app.values(r).sku, d: app.drawing(r) }));
    for (const sku of extraSkus) {
      tags.push({ sku, d: tag.layout(tag.content({ sku, p: "Test", q: "1" }, state.settings.fields, {}), state.settings.template, dpi) });
    }
    const out = [];
    for (const { sku, d } of tags) {
      const img = new Image();
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(tag.toSvg(d));
      await img.decode();
      const k = (dpi / 25.4) * 2;
      const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(d.width * k), height: Math.round(d.height * k) });
      const g = canvas.getContext("2d");
      g.fillStyle = "#fff";
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.drawImage(img, 0, 0, canvas.width, canvas.height);
      out.push({ sku, png: canvas.toDataURL("image/png").split(",")[1] });
    }
    return out;
  }, { dpi, preset, extraSkus });
}

for (const dpi of [203, 300]) {
  for (const preset of ["top", "land"]) {
    test(`every tag decodes back to its SKU at ${dpi} dpi (${preset === "land" ? "two columns" : "portrait"})`, async ({ page }) => {
      const { readBarcodes } = await import("zxing-wasm/reader");
      await openApp(page);
      await loadFixture(page, "products.csv");
      const tags = await renderTags(page, dpi, preset, ["000000000000", "999999999999", "ABC-123-XYZ"]);
      expect(tags.length).toBe(5);
      for (const { sku, png } of tags) {
        const results = await readBarcodes(Buffer.from(png, "base64"), { formats: ["Code128"] });
        expect(results.map((r) => r.text), `SKU ${sku}`).toEqual([sku]);
      }
    });
  }
}

test("print pages: one page per copy at exactly 30 × 55 mm, and 55 × 30 in landscape", async ({ page }) => {
  await openApp(page);
  await loadFixture(page, "products.csv");
  await stubPrint(page);
  await page.click("#print-btn");
  await expect.poll(() => page.evaluate(() => window.__printed)).toEqual([14]);

  for (const [orient, w, h] of [["portrait", 30, 55], ["landscape", 55, 30]]) {
    await page.evaluate((o) => {
      TagDesk.state.settings.template.orient = o;
      const pages = TagDesk.app.printable().flatMap((r) => Array(TagDesk.app.copies(r)).fill(TagDesk.app.svg(r)));
      const [pw, ph] = TagDesk.tag.pageSize(TagDesk.state.settings.template);
      TagDesk.print.prepare(pages, pw, ph);
    }, orient);
    const pdf = await PDFDocument.load(await page.pdf({ preferCSSPageSize: true, printBackground: true }));
    expect(pdf.getPageCount()).toBe(14);
    for (const p of pdf.getPages()) {
      expect(mm(p.getWidth())).toBeCloseTo(w, 1);
      expect(mm(p.getHeight())).toBeCloseTo(h, 1);
    }
  }
});

test("PDF export: one page per tag copy at exact size, with the tag fonts embedded", async ({ page }) => {
  await openApp(page);
  await loadFixture(page, "products.csv");
  await page.evaluate(() => { TagDesk.state.settings.company.site = "www.acme.example"; });
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#export-pdf")]);
  expect(download.suggestedFilename()).toBe("products-tags.pdf");
  const bytes = fs.readFileSync(await download.path());
  const pdf = await PDFDocument.load(bytes);
  expect(pdf.getPageCount()).toBe(14);
  for (const p of pdf.getPages()) {
    expect(mm(p.getWidth())).toBeCloseTo(30, 1);
    expect(mm(p.getHeight())).toBeCloseTo(55, 1);
  }
  const text = bytes.toString("latin1");
  expect(text).toMatch(/\/BaseFont \/[A-Z+]*Tinos/);

  expect(text).toMatch(/\/BaseFont \/[A-Z+]*Inter/);
});


test("PDF export embeds the regular, italic and bold italic styles when fields use them", async ({ page }) => {
  await openApp(page);
  await loadFixture(page, "products.csv");
  await page.evaluate(() => {
    const set = (key, fmt) => Object.assign(TagDesk.state.settings.fields.find((f) => f.key === key), fmt);
    set("st", { bold: false }); set("c", { bold: false, italic: true }); set("p", { italic: true });
    TagDesk.app.designChanged();
  });
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#export-pdf")]);
  const text = fs.readFileSync(await download.path()).toString("latin1");
  // jsPDF names every style "Tinos", so count the embedded Tinos font descriptors: one per style
  expect(text.match(/\/FontName \/Tinos\b/g).length).toBe(4);
});
