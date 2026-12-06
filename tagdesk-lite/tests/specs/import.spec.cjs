// Import level: real fixture files through the real file input.
const fs = require("fs");
const { test, expect } = require("@playwright/test");
const { openApp, loadFixture, ROOT } = require("./helpers.cjs");
const XLSX = require(`${ROOT}/assets/vendor/sheetjs/xlsx.full.min.js`);

const snapshot = (page) => page.evaluate(() => {
  const rows = TagDesk.app.rows(), v = (r) => TagDesk.app.values(r);
  return {
    n: rows.map((r) => r.n),
    sku: rows.map((r) => v(r).sku),
    mfd: rows.map((r) => v(r).mfd),
    status: rows.map((r) => r.status),
    copies: rows.map((r) => TagDesk.app.copies(r)),
  };
});

test("CSV: byte-order mark, blank rows, leading zeros, and each kind of problem", async ({ page }) => {
  expect(await openApp(page)).toEqual([]);
  await loadFixture(page, "products.csv");
  const s = await snapshot(page);
  expect(s.n).toEqual([2, 3, 5, 6, 7]); // row numbers as the sheet shows them
  expect(s.sku).toEqual(["199155591034", "199155591041", "199155591065", "099155592017", ""]);
  expect(s.status).toEqual(["good", "good", "soft", "hard", "hard"]);
  expect(s.copies).toEqual([6, 8, 4, 10, 10]);
  await expect(page.locator("#summary")).toHaveText("5 of 5 rows selected · 2 ready · 3 need fixing · 0 edited");
  await expect(page.locator("#blocked")).toHaveText("3 selected rows need fixing and won’t print");
  await expect(page.locator("#drop-all")).toHaveText("Print 1 row without its empty fields");
  await expect(page.locator("#print-btn")).toHaveText("Print 14 tags from 2 rows");
  await expect(page.locator(".cellbox.hard")).toHaveCount(2);
  await expect(page.locator(".cellbox.soft")).toHaveCount(1);
});

test("XLSX: headers in another order and spelling, numeric SKUs, formats and dates as Excel shows them", async ({ page }) => {
  await openApp(page);
  await loadFixture(page, "products.xlsx");
  const s = await snapshot(page);
  expect(s.sku).toEqual(["199155591034", "000000000017"]);
  expect(s.mfd).toEqual(["12/2025", "11/2025"]);
  expect(s.copies).toEqual([2, 1]);
  expect(s.status).toEqual(["good", "good"]);
  await expect(page.locator("#chips")).toContainText("SKU ← column A");
  await expect(page.locator("#chips")).toContainText("Style ← column C");
  await expect(page.locator("#chips")).toContainText("Qty ← column J");

  await expect(page.locator("#b-sheet option")).toHaveText(["Dispatch", "Other"]);
  await page.selectOption("#b-sheet", "Other");
  await page.waitForFunction(() => TagDesk.state.batch.sheet === "Other");
  expect((await snapshot(page)).sku).toEqual(["555555555555"]);
});

test("Save edits writes an .xlsx with every cell as text", async ({ page }) => {
  await openApp(page);
  await loadFixture(page, "products.csv");
  await page.evaluate(() => TagDesk.app.editCell(5, "sku", "199155592031"));
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#save-xlsx")]);
  expect(download.suggestedFilename()).toBe("products.xlsx");
  const ws = XLSX.read(fs.readFileSync(await download.path())).Sheets.Sheet1;
  expect(ws.A1.v).toBe("SKU");
  expect(ws.A5).toMatchObject({ t: "s", v: "099155592017" });
  expect(ws.A6).toMatchObject({ t: "s", v: "199155592031" });
});

test("the blank Excel template puts each column's name in its column", async ({ page }) => {
  await openApp(page);
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#blank-template")]);
  const ws = XLSX.read(fs.readFileSync(await download.path())).Sheets.Sheet1;
  expect(["A1", "B1", "I1", "J1"].map((c) => ws[c].v)).toEqual(["SKU", "Style", "MRP ₹", "Qty"]);
});
