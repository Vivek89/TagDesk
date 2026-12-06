// End to end: the flows staff actually use, driven through the real screens.
const fs = require("fs");
const { test, expect } = require("@playwright/test");
const { openApp, loadFixture, stubPrint, editCell } = require("./helpers.cjs");

const row = (page, i) => page.locator("#grid .tabulator-row").nth(i);
const summary = (page) => page.locator("#summary");

test("fix a red row, print another without its empty field, leave one out, print", async ({ page }) => {
  expect(await openApp(page)).toEqual([]);
  await loadFixture(page, "products.csv");
  await stubPrint(page);

  await editCell(page, 4, "sku", "199155592031"); // row 7 had no SKU
  await expect(row(page, 4)).toContainText("Ready");
  await expect(row(page, 4).locator(".badge-edited")).toBeVisible();

  await row(page, 2).locator("[data-act=drop]").click(); // row 5: MRP empty → print without it
  await expect(row(page, 2)).toContainText("Leaves off MRP ₹");

  await row(page, 3).locator("input[type=checkbox]").click(); // row 6 still has 13/2025: leave it out
  await expect(summary(page)).toHaveText("4 of 5 rows selected · 4 ready · 1 need fixing · 1 edited");
  await expect(page.locator("#print-btn")).toHaveText("Print 28 tags from 4 rows");

  await page.click("#print-btn");
  await expect.poll(() => page.evaluate(() => window.__printed)).toEqual([28]);
});

test("quick select, undo all edits and “print all without their empty fields”", async ({ page }) => {
  await openApp(page);
  await loadFixture(page, "products.csv");
  await page.click("#pick-none");
  await expect(summary(page)).toContainText("0 of 5 rows selected");
  await page.click("#pick-ready");
  await expect(summary(page)).toContainText("2 of 5 rows selected");
  await page.click("#pick-all");
  await expect(summary(page)).toContainText("5 of 5 rows selected");

  await page.click("#drop-all");
  await expect(summary(page)).toContainText("3 ready");
  await expect(page.locator("#drop-all")).toBeHidden();

  await editCell(page, 3, "mfd", "12/2025");
  await expect(summary(page)).toContainText("4 ready · 1 need fixing · 1 edited");
  await page.click("#undo-all");
  await expect(summary(page)).toContainText("0 edited");
  expect(await page.evaluate(() => TagDesk.app.values(TagDesk.app.rows()[3]).mfd)).toBe("13/2025");
});

test("editing a row makes the side preview follow it", async ({ page }) => {
  await openApp(page);
  await loadFixture(page, "products.csv");
  await expect(page.locator("#mini-row")).toHaveText("Row 2");
  await editCell(page, 1, "sz", "XXL");
  await expect(page.locator("#mini-row")).toHaveText("Row 3");
  await expect(page.locator("#mini-tag svg")).toContainText("XXL");
});

test("preview dialog: problems, print without, include, previous and next", async ({ page }) => {
  await openApp(page);
  await loadFixture(page, "products.csv");
  await row(page, 3).locator("[data-act=preview]").click();
  await expect(page.locator("#pv-title")).toHaveText("Row 6 · tag preview");
  await expect(page.locator("#pv-status")).toContainText("Fix before printing:");
  await expect(page.locator("#pv-status")).toContainText("MFD must be MM/YYYY, month 01–12");
  await expect(page.locator("#pv-print")).toBeDisabled();

  await page.click("#pv-prev");
  await expect(page.locator("#pv-title")).toHaveText("Row 5 · tag preview");
  await expect(page.locator("#pv-status")).toContainText("Empty on this row: MRP ₹");
  await expect(page.locator("#pv-status")).toContainText("normally required on retail packs");
  await page.click("#pv-status [data-act=drop]");
  await expect(page.locator("#pv-status")).toContainText("Left off this tag: MRP ₹");
  await expect(page.locator("#pv-print")).toHaveText("Print this row · 4 tags");

  await page.uncheck("#pv-include");
  await expect(summary(page)).toContainText("4 of 5 rows selected");
});

test("a page refresh keeps the batch, edits, ticks and “print without” choices", async ({ page }) => {
  await openApp(page);
  await loadFixture(page, "products.csv");
  await editCell(page, 4, "sku", "199155592031");
  await row(page, 2).locator("[data-act=drop]").click();
  await row(page, 1).locator("input[type=checkbox]").click();
  await page.waitForTimeout(1000); // draft autosave
  await page.reload();
  await page.waitForFunction(() => TagDesk.ready && TagDesk.state.batch);
  const s = await page.evaluate(() => TagDesk.app.rows().map((r) => [r.n, r.status, r.picked, TagDesk.app.edited(r)]));
  expect(s).toEqual([[2, "good", true, false], [3, "good", false, false], [5, "dropped", true, false], [6, "hard", true, false], [7, "good", true, true]]);
});

test("column editor: rename, fixed value, column letter and locked SKU", async ({ page }) => {
  await openApp(page);
  await loadFixture(page, "products.csv");
  await page.click("#toggle-cols");
  await expect(page.locator("#col-editor")).toBeVisible();

  const product = page.locator("#cols-body tr[data-key=p]");
  await product.locator("[data-prop=name]").fill("Item");
  await product.locator("[data-prop=name]").press("Tab");
  await expect(page.locator("#grid .tabulator-col[tabulator-field=p]")).toContainText("Item");

  await page.locator("#cols-body tr[data-key=nq] [data-prop=fixed]").fill("2 Numbers");
  await page.locator("#cols-body tr[data-key=nq] [data-prop=fixed]").press("Tab");
  await expect(page.locator("#mini-tag svg")).toContainText("2 Numbers");

  await page.locator("#cols-body tr[data-key=sz] [data-prop=src]").selectOption("fixed");
  await expect(page.locator("#cols-body tr[data-key=sz] [data-prop=fixed]")).toBeVisible();
  await expect(page.locator("#chips")).toContainText("Size ← fixed value");

  await expect(page.locator("#cols-body tr[data-key=sku] [data-act=remove]")).toBeDisabled();
  await page.click("#add-col");
  await expect(page.locator("#cols-body tr")).toHaveCount(12);
  await page.click("#done-cols");
  await expect(page.locator("#col-editor")).toBeHidden();
});

test("designer: presets, orientation, sections and saved templates change the preview", async ({ page }) => {
  await openApp(page);
  await page.click("#tab-design");
  const svg = page.locator("#design-tag svg");
  await expect(svg).toHaveAttribute("viewBox", "0 0 30 55");

  await page.click("#presets [data-preset=land]");
  await expect(svg).toHaveAttribute("viewBox", "0 0 55 30");
  await expect(page.locator("#sections li[data-id=details] [data-act=col]")).toHaveCount(2);

  await expect(svg).toContainText("Incl. of all Taxes");
  await page.locator("#sections li[data-id=price] input[data-act=on]").uncheck();
  await expect(svg).not.toContainText("Incl. of all Taxes");
  await expect(page.locator("#presets [data-preset=land]")).toHaveAttribute("aria-pressed", "false"); // now Custom

  await page.click("#sections li[data-id=details] [data-act=up]");
  expect(await page.evaluate(() => TagDesk.state.settings.template.blocks[0].id)).toBe("details");
  await expect(page.locator("#sections li[data-id=details] [data-act=up]")).toBeDisabled();

  await page.fill("#d-name", "Shelf tag");
  await page.click("#save-tpl");
  await expect(page.locator("#presets [data-saved='Shelf tag']")).toHaveAttribute("aria-pressed", "true");
  await page.click("#use-layout");
  await expect(page.locator("#page-batch")).toBeVisible();
  await expect(page.locator("#layout-name")).toHaveText("Custom · landscape");
});

test("settings exported on one PC import identically on another", async ({ browser }) => {
  const pcA = await (await browser.newContext()).newPage();
  await openApp(pcA);
  await pcA.fill("#fx-mfr", "M/s. Acme Apparel");
  await pcA.click("#tab-design");
  await pcA.click("#presets [data-preset=bottom]");
  await pcA.click("button:has-text('Settings')");
  const [download] = await Promise.all([pcA.waitForEvent("download"), pcA.click("#export-settings")]);
  const file = await download.path();
  const settingsA = JSON.parse(fs.readFileSync(file, "utf8"));
  expect(settingsA.template.preset).toBe("bottom");

  const pcB = await (await browser.newContext()).newPage();
  await openApp(pcB);
  await pcB.setInputFiles("#settings-input", file);
  await pcB.waitForFunction(() => TagDesk.state.settings.template.preset === "bottom");
  const settingsB = await pcB.evaluate(() => TagDesk.state.settings);
  expect(settingsB.template).toEqual(settingsA.template);
  expect(settingsB.fields).toEqual(settingsA.fields);
  await expect(pcB.locator("#fx-mfr")).toHaveValue("M/s. Acme Apparel");
});

test("designer: A− / A+ change one column's text size, Auto puts it back, and too-big text warns before printing", async ({ page }) => {
  await openApp(page);
  await loadFixture(page, "products.csv");
  await stubPrint(page);
  await page.fill("#fx-mfr", "M/s. Acme Apparel Pvt Ltd\nPlot 12, Industrial Area\nTiruppur – 641604, Tamil Nadu");
  await page.fill("#fx-mkt", "Acme Brands Pvt Ltd\nMG Road\nBengaluru – 560001, Karnataka");
  await page.fill("#fx-care", "Manager – At the above Marketer address\nPhone: 1800 123 4567");
  await page.click("#tab-design");
  await page.click("#presets [data-preset=land]");
  const left = page.locator("#col-sizes [data-col=L]"), right = page.locator("#col-sizes [data-col=R]");
  await expect(left).toContainText("Left column");
  await expect(left.locator("output")).toContainText("auto");
  const ptOf = async (key) => page.evaluate((k) => TagDesk.app.drawing(TagDesk.app.selectedRow()).columns.find((c) => c.key === k).pt, key);
  const autoLeft = await ptOf("L"), autoRight = await ptOf("R");

  await left.locator("[data-act=smaller]").click();
  await left.locator("[data-act=smaller]").click();
  await expect(left.locator("output")).toContainText("chosen");
  expect(await ptOf("L")).toBeCloseTo(Math.floor(autoLeft / 0.25) * 0.25 - 0.5, 5);
  expect(await ptOf("R")).toBeCloseTo(autoRight, 5); // the other column is untouched
  await expect(left.locator("[data-act=smaller]")).toBeFocused(); // keyboard focus stays put

  for (let i = 0; i < 12; i++) await right.locator("[data-act=bigger]").click();
  await expect(right.locator("output")).toContainText("too big");
  await expect(page.locator("#design-issues")).toContainText("Right column text at");

  await page.click("#use-layout");
  page.once("dialog", (d) => d.dismiss()); // "Print anyway?" → Cancel
  await page.click("#print-btn");
  await expect.poll(() => page.evaluate(() => window.__printed)).toEqual([]);

  await page.click("#tab-design");
  await right.locator("[data-act=auto]").click();
  await expect(right.locator("output")).toContainText("auto");
  expect(await ptOf("R")).toBeCloseTo(autoRight, 5);
});

test("make one field bigger in Edit columns, and one section bigger in the designer", async ({ page }) => {
  await openApp(page);
  await loadFixture(page, "products.csv");
  const sizeOf = (text) => page.evaluate((t) => TagDesk.app.drawing(TagDesk.app.selectedRow()).items.find((i) => i.text === t).size, text);

  await page.click("#toggle-cols");
  const size = page.locator("#cols-body tr[data-key=sz] .stepper");
  for (let i = 0; i < 5; i++) await size.locator("[data-val='1']").click();
  await expect(size.locator("output")).toHaveText("150%");
  await expect(size.locator("[data-val='1']")).toBeFocused();
  await expect(page.locator("#cols-body tr[data-key=sku] .stepper")).toHaveCount(0); // the barcode has no size
  expect((await sizeOf("S")) / (await sizeOf("PASSION PLUM"))).toBeCloseTo(1.5, 5);

  await page.click("#tab-design");
  const price = page.locator("#sections li[data-id=price] .stepper");
  await price.locator("[data-val='1']").click();
  await price.locator("[data-val='1']").click();
  await expect(price.locator("output")).toHaveText("120%");
  await expect(page.locator("#sections li[data-id=barcode] .stepper")).toHaveCount(0);
  await expect(page.locator("#presets [data-preset=top]")).toHaveAttribute("aria-pressed", "true"); // still the same layout

  // saved as soon as it changes: wait for the browser to finish writing it, then refresh
  await expect.poll(() => page.evaluate(async () => (await idbKeyval.get("settings")).template.blocks.find((b) => b.id === "price").scale)).toBe(1.2);
  await page.reload();
  await page.waitForFunction(() => TagDesk.ready);
  expect(await page.evaluate(() => [
    TagDesk.state.settings.fields.find((f) => f.key === "sz").size,
    TagDesk.state.settings.template.blocks.find((b) => b.id === "price").scale,
  ])).toEqual([1.5, 1.2]);
});

test("designer: expand Product details and change its fields one by one", async ({ page }) => {
  await openApp(page);
  await loadFixture(page, "products.csv");
  await page.click("#tab-design");
  const details = page.locator("#sections li[data-id=details]");
  const expand = details.locator("[data-act=expand]");
  const svg = page.locator("#design-tag svg");
  const field = (key) => page.locator(`#sections .sub-field[data-key=${key}]`);
  const sizeOf = (text) => page.evaluate((t) => TagDesk.app.drawing(TagDesk.app.selectedRow()).items.find((i) => i.text === t).size, text);

  await expect(details).toContainText("8 fields");
  await expect(page.locator("#sub-details")).toHaveCount(0);
  await expand.click();
  await expect(expand).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#sections .sub-field")).toHaveCount(8);
  await expect(page.locator("#sections .sub-field .sub-src").first()).toHaveText("Style · column B");

  // hide one field
  await field("g").locator("[data-act=onTag]").uncheck();
  await expect(svg).not.toContainText("Gender");
  // rename the label of another
  await field("sz").locator("[data-act=tag]").fill("Size");
  await field("sz").locator("[data-act=tag]").press("Tab");
  await expect(svg).toContainText("Size");
  // CAPS on a third
  await field("p").locator("[data-act=caps]").check();
  await expect(svg).toContainText("SWEAT SHIRT");
  // make only one line bigger
  for (let i = 0; i < 3; i++) await field("ch").locator(".stepper [data-val='1']").click();
  await expect(field("ch").locator(".stepper output")).toHaveText("130%");
  expect((await sizeOf("1.06 m")) / (await sizeOf("4RE200G501"))).toBeCloseTo(1.3, 5);
  // move a field up, keyboard focus stays on the button
  await field("mfd").locator("[data-act=fup]").click();
  await expect(field("mfd").locator("[data-act=fup]")).toBeFocused();
  const order = await page.evaluate(() => TagDesk.state.settings.fields.map((f) => f.key));
  expect(order.indexOf("mfd")).toBeLessThan(order.indexOf("p"));
  expect(order[0]).toBe("sku"); // fields outside Product details stay where they were

  // the same settings show in Edit columns, and the panel stays open after each change
  await expect(page.locator("#sub-details")).toBeVisible();
  await page.click("#tab-batch");
  await page.click("#toggle-cols");
  await expect(page.locator("#cols-body tr[data-key=g] [data-prop=onTag]")).not.toBeChecked();
  await expect(page.locator("#cols-body tr[data-key=sz] [data-prop=tag]")).toHaveValue("Size");
  await expect(page.locator("#cols-body tr[data-key=ch] .stepper output")).toHaveText("130%");

  await page.click("#tab-design");
  await expand.click();
  await expect(page.locator("#sub-details")).toHaveCount(0);
});

test("bold and italic buttons in Edit columns and the designer", async ({ page }) => {
  await openApp(page);
  await loadFixture(page, "products.csv");
  const mini = page.locator("#mini-tag svg");

  await page.click("#toggle-cols");
  const product = page.locator("#cols-body tr[data-key=p] .fmt");
  await expect(product.locator("button")).toHaveText(["B", "I"]); // only bold and italic
  await expect(product.locator("[data-val=bold]")).toHaveAttribute("aria-pressed", "true");
  await product.locator("[data-val=italic]").click();
  await expect(product.locator("[data-val=italic]")).toHaveAttribute("aria-pressed", "true");
  await expect(product.locator("[data-val=italic]")).toBeFocused();
  await expect(page.locator("#cols-body tr[data-key=sku] .fmt")).toHaveCount(0);
  expect(await mini.innerHTML()).toMatch(/font-style="italic"[^>]*>Sweat Shirt</);

  // the same buttons in the designer's expanded Product details
  await page.click("#tab-design");
  await page.click("#sections li[data-id=details] [data-act=expand]");
  await page.locator("#sections .sub-field[data-key=st] [data-val=bold]").click();
  expect(await page.evaluate(() => TagDesk.state.settings.fields.find((f) => f.key === "st").bold)).toBe(false);
  expect(await page.locator("#design-tag svg").innerHTML()).toMatch(/font-weight="normal"[^>]*>4RE200G501</);
});
