// Downloads the pinned library builds into assets/vendor/ and the fonts into assets/fonts/,
// then writes assets/vendor/VERSIONS.md. Developer PC only:  node tools/vendor.mjs
// To update a library, change its version here, re-run, then re-run the tests and a printer check.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const npm = (pkg, version, path) => `https://cdn.jsdelivr.net/npm/${pkg}@${version}/${path}`;

const LIBS = [
  { name: "Bootstrap", dir: "bootstrap", version: "5.3.9", licence: "MIT", files: {
    "bootstrap.min.css": npm("bootstrap", "5.3.9", "dist/css/bootstrap.min.css"),
    "bootstrap.bundle.min.js": npm("bootstrap", "5.3.9", "dist/js/bootstrap.bundle.min.js") } },
  { name: "Bootstrap Icons", dir: "bootstrap-icons", version: "1.13.2", licence: "MIT", files: {
    "bootstrap-icons.min.css": npm("bootstrap-icons", "1.13.2", "font/bootstrap-icons.min.css"),
    "fonts/bootstrap-icons.woff2": npm("bootstrap-icons", "1.13.2", "font/fonts/bootstrap-icons.woff2"),
    "fonts/bootstrap-icons.woff": npm("bootstrap-icons", "1.13.2", "font/fonts/bootstrap-icons.woff") } },
  { name: "Tabulator", dir: "tabulator", version: "6.7.1", licence: "MIT", files: {
    "tabulator.min.js": npm("tabulator-tables", "6.7.1", "dist/js/tabulator.min.js"),
    "tabulator_bootstrap5.min.css": npm("tabulator-tables", "6.7.1", "dist/css/tabulator_bootstrap5.min.css") } },
  { name: "SheetJS Community Edition", dir: "sheetjs", version: "0.20.3", licence: "Apache-2.0", files: {
    "xlsx.full.min.js": "https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js" } },
  { name: "Papa Parse", dir: "papaparse", version: "5.7.1", licence: "MIT", files: {
    "papaparse.min.js": npm("papaparse", "5.7.1", "papaparse.min.js") } },
  { name: "JsBarcode", dir: "jsbarcode", version: "3.12.3", licence: "MIT", files: {
    "JsBarcode.all.min.js": npm("jsbarcode", "3.12.3", "dist/JsBarcode.all.min.js") } },
  { name: "SortableJS", dir: "sortablejs", version: "1.15.7", licence: "MIT", files: {
    "Sortable.min.js": npm("sortablejs", "1.15.7", "Sortable.min.js") } },
  { name: "jsPDF", dir: "jspdf", version: "4.2.1", licence: "MIT", files: {
    "jspdf.umd.min.js": npm("jspdf", "4.2.1", "dist/jspdf.umd.min.js") } },
  { name: "svg2pdf.js", dir: "svg2pdf", version: "2.9.0", licence: "MIT", files: {
    "svg2pdf.umd.min.js": npm("svg2pdf.js", "2.9.0", "dist/svg2pdf.umd.min.js") } },
  { name: "idb-keyval", dir: "idb-keyval", version: "6.3.0", licence: "Apache-2.0", files: {
    "idb-keyval.umd.js": npm("idb-keyval", "6.3.0", "dist/umd.js") } },
];
const INTER = { version: "4.1", url: "https://github.com/rsms/inter/releases/download/v4.1/Inter-4.1.zip" };
const TINOS_COMMIT = "84b6886414da172f80f966b3789c8271d39f3578";
const TINOS = { commit: TINOS_COMMIT, url: (style) => `https://raw.githubusercontent.com/google/fonts/${TINOS_COMMIT}/ofl/tinos/Tinos-${style}.ttf` };
const PLEX = { version: "5.3.2", url: npm("@fontsource/ibm-plex-mono", "5.3.2", "files/ibm-plex-mono-latin-500-normal.woff2") };

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

async function download(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

function save(path, buf) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, buf);
}

const rows = [];
for (const lib of LIBS) {
  for (const [file, url] of Object.entries(lib.files)) {
    const buf = await download(url);
    save(join(ROOT, "assets/vendor", lib.dir, file), buf);
    rows.push(`| ${lib.name} | ${lib.version} | \`${lib.dir}/${file}\` | ${lib.licence} | ${url} | \`${sha256(buf).slice(0, 16)}\` |`);
  }
  console.log("ok", lib.name, lib.version);
}

// Fonts. The page uses Inter (screens), Tinos Bold (the tag) and IBM Plex Mono (SKUs).
// The PDF embeds Tinos Bold and Inter Regular, shipped as base64 JS so it also loads from file://.
const fonts = join(ROOT, "assets/fonts");
const pdfFonts = {};
const tmp = mkdtempSync(join(tmpdir(), "inter-"));
try {
  const zip = join(tmp, "inter.zip");
  writeFileSync(zip, await download(INTER.url));
  const weights = ["Regular", "Medium", "SemiBold", "Bold"];
  execFileSync("tar", ["-xf", zip, "-C", tmp, ...weights.map((w) => `web/Inter-${w}.woff2`), "extras/ttf/Inter-Regular.ttf", "LICENSE.txt"]);
  for (const w of weights) save(join(fonts, `Inter-${w}.woff2`), readFileSync(join(tmp, `web/Inter-${w}.woff2`)));
  save(join(fonts, "LICENSE-Inter.txt"), readFileSync(join(tmp, "LICENSE.txt")));
  pdfFonts["Inter-Regular.ttf"] = readFileSync(join(tmp, "extras/ttf/Inter-Regular.ttf")).toString("base64");
  rows.push(`| Inter | ${INTER.version} | \`../fonts/Inter-*.woff2\` | OFL-1.1 | ${INTER.url} | (from release zip) |`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

// Tinos in all four styles: the tag is bold by default; fields can be set to regular or italic.
for (const style of ["Bold", "Regular", "Italic", "BoldItalic"]) {
  const url = TINOS.url(style), buf = await download(url);
  save(join(fonts, `Tinos-${style}.ttf`), buf);
  pdfFonts[`Tinos-${style}.ttf`] = buf.toString("base64");
  rows.push(`| Tinos ${style} | google/fonts@${TINOS.commit.slice(0, 7)} | \`../fonts/Tinos-${style}.ttf\` | OFL-1.1 | ${url} | \`${sha256(buf).slice(0, 16)}\` |`);
}

const plex = await download(PLEX.url);
save(join(fonts, "IBMPlexMono-Medium.woff2"), plex);
rows.push(`| IBM Plex Mono 500 | ${PLEX.version} | \`../fonts/IBMPlexMono-Medium.woff2\` | OFL-1.1 | ${PLEX.url} | \`${sha256(plex).slice(0, 16)}\` |`);

save(join(fonts, "pdf-fonts.js"),
  "// Generated by tools/vendor.mjs (Tinos and Inter Regular, SIL OFL 1.1). Loaded only for PDF export.\n" +
  "window.TagDesk = window.TagDesk || {};\nTagDesk.pdfFonts = {\n" +
  Object.entries(pdfFonts).map(([k, v]) => `  "${k}": "${v}"`).join(",\n") + "\n};\n");
console.log("ok fonts");

save(join(ROOT, "assets/vendor/VERSIONS.md"), `# Vendored libraries

Pinned, unmodified builds. Do not edit these files: change the version in \`tools/vendor.mjs\`,
run \`node tools/vendor.mjs\`, then re-run the tests and a printer check. Update one library at a time.

| Library | Version | File | Licence | Source | SHA-256 (first 16) |
| --- | --- | --- | --- | --- | --- |
${rows.join("\n")}
`);
console.log("wrote assets/vendor/VERSIONS.md");
