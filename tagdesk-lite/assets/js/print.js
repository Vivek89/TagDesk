/* TagDesk Lite – printing through the browser at exact label size, and PDF export of the same SVGs. */
(function (TD) {
  "use strict";

  const CHUNK = 500; // tags per print dialog, to keep the browser fast

  const nextPaint = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const expand = (jobs) => jobs.flatMap((j) => Array(j.copies).fill(j.svg));

  function setPageSize(w, h) {
    let style = document.getElementById("page-size");
    if (!style) {
      style = Object.assign(document.createElement("style"), { id: "page-size", media: "print" });
      document.head.append(style);
    }
    style.textContent = `@page { size: ${w}mm ${h}mm; margin: 0; } .tag-page { width: ${w}mm; height: ${h}mm; }`;
  }

  /** Fill the hidden print area with one page per tag. Returns the page count. */
  function prepare(pages, w, h) {
    setPageSize(w, h);
    document.getElementById("print-area").innerHTML = pages.map((svg) => `<div class="tag-page">${svg}</div>`).join("");
    return pages.length;
  }

  /** jobs: [{ svg, copies }]. Opens the print dialog once per chunk. Returns the number of tags sent. */
  async function printJobs(jobs, w, h) {
    const pages = expand(jobs);
    let sent = 0;
    for (let i = 0; i < pages.length; i += CHUNK) {
      if (i && !confirm(`Sent ${i} of ${pages.length} tags. Print the next ${Math.min(CHUNK, pages.length - i)}?`)) break;
      sent += prepare(pages.slice(i, i + CHUNK), w, h);
      await nextPaint();
      window.print();
    }
    document.getElementById("print-area").innerHTML = "";
    return sent;
  }

  let fonts;
  /** The PDF fonts are large, so they load only when a PDF is first exported. */
  function loadPdfFonts() {
    fonts ||= new Promise((resolve, reject) => {
      if (TD.pdfFonts) return resolve();
      const s = Object.assign(document.createElement("script"), { src: "assets/fonts/pdf-fonts.js" });
      s.onload = resolve;
      s.onerror = () => reject(new Error("Couldn't load the PDF fonts"));
      document.head.append(s);
    });
    return fonts;
  }

  /** A vector PDF, one page per tag copy at exact size, fonts embedded. Returns the jsPDF document. */
  async function buildPdf(jobs, w, h) {
    await loadPdfFonts();
    const orientation = w > h ? "landscape" : "portrait";
    const doc = new window.jspdf.jsPDF({ unit: "mm", format: [w, h], orientation, compress: true });
    for (const [file, data] of Object.entries(TD.pdfFonts)) doc.addFileToVFS(file, data);
    doc.addFont("Tinos-Bold.ttf", "Tinos", "bold"); // tag text (bold by default; fields can change it)
    doc.addFont("Tinos-Regular.ttf", "Tinos", "normal");
    doc.addFont("Tinos-Italic.ttf", "Tinos", "italic");
    doc.addFont("Tinos-BoldItalic.ttf", "Tinos", "bolditalic");
    doc.addFont("Inter-Regular.ttf", "Inter", "normal"); // website line
    const host = Object.assign(document.createElement("div"), { className: "pdf-host" });
    document.body.append(host);
    try {
      let page = 0;
      for (const job of jobs) {
        host.innerHTML = job.svg;
        for (let c = 0; c < job.copies; c++) {
          if (page++) doc.addPage([w, h], orientation);
          await doc.svg(host.firstElementChild, { x: 0, y: 0, width: w, height: h });
        }
      }
    } finally {
      host.remove();
    }
    return doc;
  }

  async function exportPdf(jobs, w, h, filename) {
    (await buildPdf(jobs, w, h)).save(filename);
  }

  TD.print = { CHUNK, prepare, printJobs, buildPdf, exportPdf };
})(window.TagDesk);
