const path = require("path");
const { pathToFileURL } = require("url");

const ROOT = path.join(__dirname, "..", "..");
const APP = pathToFileURL(path.join(ROOT, "index.html")).href;
const FIXTURES = path.join(__dirname, "..", "fixtures");

/** Open the app from disk and wait until it has started. Returns the list of page errors seen. */
async function openApp(page) {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(APP);
  await page.waitForFunction(() => window.TagDesk && window.TagDesk.ready);
  return errors;
}

async function loadFixture(page, name) {
  await page.setInputFiles("#file-input", path.join(FIXTURES, name));
  await page.waitForFunction((n) => TagDesk.state.batch && TagDesk.state.batch.name === n, name);
}

/** Replace window.print so tests can count the pages that would print. */
async function stubPrint(page) {
  await page.evaluate(() => {
    window.__printed = [];
    window.print = () => window.__printed.push(document.querySelectorAll("#print-area .tag-page").length);
  });
}

/** Edit a grid cell the way a user does: click, type, Enter. */
async function editCell(page, rowIndex, field, value) {
  const cell = page.locator(".tabulator-row").nth(rowIndex).locator(`.tabulator-cell[tabulator-field="${field}"]`);
  await cell.click();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type(value);
  await page.keyboard.press("Enter");
}

const MM_PER_PT = 25.4 / 72;

module.exports = { ROOT, APP, FIXTURES, openApp, loadFixture, stubPrint, editCell, MM_PER_PT };
