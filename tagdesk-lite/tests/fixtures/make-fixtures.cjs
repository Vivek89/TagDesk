// Builds the fixture sheets used by the tests:  npm run fixtures
// Columns follow the default column set (A SKU … J Qty), with real-world problems mixed in.
const fs = require("fs");
const path = require("path");
const XLSX = require("../../assets/vendor/sheetjs/xlsx.full.min.js");

const here = __dirname;
const HEAD = ["SKU", "Style", "Colour", "Gender", "Product", "MFD", "Size", "Chest", "MRP", "Qty"];

// CSV: byte-order mark, a blank row (sheet row 4), a leading zero, and one row of each problem.
const csv = [
  HEAD.join(","),
  "199155591034,4RE200G501,Passion Plum,Mens,Sweat Shirt,12/2025,S,1.06,7999,6", // row 2: ready
  "199155591041,4RE200G501,Passion Plum,Mens,Sweat Shirt,12/2025,M,1.11,7999,8", // row 3: ready
  ",,,,,,,,,", // row 4: blank, skipped
  "199155591065,4RE200G501,Passion Plum,Mens,Sweat Shirt,12/2025,XL,1.21,,4", // row 5: MRP empty (amber)
  "099155592017,4RE200G502,Black,Mens,Sweat Shirt,13/2025,M,1.11,7999,10", // row 6: month 13 (red)
  ",4RE200G502,Black,Mens,Sweat Shirt,12/2025,L,1.16,7999,10", // row 7: no SKU (red)
].join("\r\n");
fs.writeFileSync(path.join(here, "products.csv"), "﻿" + csv + "\r\n");

// XLSX: SKUs stored as numbers, a zero-padded number format, month/year date cells, a blank row,
// headers in a different order and spelling, and a second sheet.
const serial = (y, m, d) => (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000;
const ws = XLSX.utils.aoa_to_sheet([
  ["Barcode", "Product", "Article", "Color", "Gender", "MFD", "Code", "Chest", "MRP", "Copies"],
  [199155591034, "Sweat Shirt", "4RE200G501", "Passion Plum", "Mens", null, "S", 1.06, 7999, 2],
  [],
  [null, "Sweat Shirt", "4RE200G502", "Black", "Mens", null, "M", 1.11, 7999, 1],
]);
ws.A4 = { t: "n", v: 17, z: "000000000000" };
ws.F2 = { t: "n", v: serial(2025, 12, 1), z: "mm/yyyy" };
ws.F4 = { t: "n", v: serial(2025, 11, 1), z: "mm/yyyy" };
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, ws, "Dispatch");
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([HEAD, ["555555555555", "X1", "Red", "Kids", "Tee", "01/2026", "S", 0.9, 499, 1]]), "Other");
fs.writeFileSync(path.join(here, "products.xlsx"), XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));

console.log("wrote products.csv and products.xlsx");
