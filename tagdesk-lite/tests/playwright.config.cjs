// Runs the app straight from disk (file://), exactly as it runs from a shared drive.
const { defineConfig, devices } = require("@playwright/test");

const projects = [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }];
// Edge on Windows packing PCs: EDGE=1 npm test (needs Microsoft Edge installed).
if (process.env.EDGE) projects.push({ name: "edge", use: { ...devices["Desktop Edge"], channel: "msedge" } });

module.exports = defineConfig({
  testDir: "specs",
  timeout: 60_000,
  fullyParallel: true,
  reporter: [["list"]],
  use: { viewport: { width: 1400, height: 900 }, acceptDownloads: true },
  projects,
});
