/* TagDesk Lite – the tag: barcode, sections, auto-fit, and the SVG that is previewed, printed and exported.
 *
 * layout() turns a row into a "drawing" (text and bars in mm); toSvg() draws it. The preview, the printed
 * pages and the PDF all use that one SVG, so what staff see is what prints.
 *
 * Sections stack top to bottom (portrait) or in an L and an R column (landscape). The last section sits at
 * the bottom. Each column's text size is the largest that fits, found by binary search, as in the design.
 */
(function (TD) {
  "use strict";

  const NS = "http://www.w3.org/2000/svg";
  /** Tinos in one of its four styles (the tag is bold by default). css is how canvas and CSS name it. */
  const tinos = (bold = true, italic = false) =>
    ({ family: "Tinos", weight: bold ? "bold" : "normal", style: italic ? "italic" : "normal", css: `${italic ? "italic " : ""}${bold ? 700 : 400}` });
  const SERIF = tinos();
  const SANS = { family: "Inter", weight: "normal", style: "normal", css: "400" };
  /** A field's value formatting: bold and/or italic. */
  const formatOf = (f) => ({ font: tinos(f?.bold !== false, !!f?.italic) });
  const MM_PER_PT = 25.4 / 72;
  const LINE = 1.18; // line height (em)
  const GAP = 0.5; // space between sections (em)
  const COL_GAP = 1.4; // mm between the landscape columns
  const FIT = [0.4, 3.2]; // text size search range, mm
  const MAX_MODULE = 0.26; // widest bar unit, mm (≈ 2 dots at 203 dpi, 3 at 300)
  const QUIET = 10; // blank modules needed each side of the bars
  const HRI = { size: 1.6, line: 1.9, gap: 0.3, ls: 0.2 }; // the digits under the bars, mm

  const BLOCKS = {
    barcode: "Barcode (from SKU)", details: "Product details", price: "Price (MRP)", mfr: "Manufactured & packed by",
    mkt: "Marketed by", care: "Customer complaints", site: "Website",
  };
  const TITLES = { mfr: "Manufactured & Packed By:-", mkt: "Marketed By:-", care: "For Customer Complaints" };
  const PRESETS = {
    top: { title: "Barcode at top", sub: "Portrait 30 × 55 mm", orient: "portrait", ids: ["barcode", "details", "price", "mfr", "mkt", "care", "site"] },
    middle: { title: "Barcode in middle", sub: "Portrait 30 × 55 mm", orient: "portrait", ids: ["details", "price", "barcode", "mfr", "mkt", "care", "site"] },
    bottom: { title: "Barcode at bottom", sub: "Portrait 30 × 55 mm", orient: "portrait", ids: ["details", "price", "mfr", "mkt", "care", "site", "barcode"] },
    land: { title: "Two columns", sub: "Landscape 55 × 30 mm", orient: "landscape", ids: ["barcode", "details", "price", "mfr", "mkt", "care", "site"] },
  };
  const LEFT_COLUMN = new Set(["barcode", "details", "price"]);
  const COLUMNS = { P: "Tag", L: "Left column", R: "Right column" };
  const SIZE_RANGE = { min: 2, max: 9, step: 0.25 }; // chosen text sizes, pt (9 pt ≈ the largest auto-fit size)
  const SCALE_RANGE = { min: 0.5, max: 2.5, step: 0.1 }; // a field's or section's size next to the rest of its column
  const nextScale = (now, dir) =>
    Math.round(Math.min(SCALE_RANGE.max, Math.max(SCALE_RANGE.min, (now || 1) + dir * SCALE_RANGE.step)) * 10) / 10;

  // ---- templates -----------------------------------------------------------------------------
  function presetLayout(key) {
    const p = PRESETS[key];
    return {
      preset: key, orient: p.orient,
      blocks: p.ids.map((id) => ({ id, on: true, col: LEFT_COLUMN.has(id) ? "L" : "R", align: id === "barcode" ? "center" : "left" })),
    };
  }

  function defaultTemplate() {
    return { name: "Standard portrait", width: 30, height: 55, pad: 10, barH: 6, minFont: 4, colSize: {}, ...presetLayout("top") };
  }

  function pageSize(t) {
    const short = Math.min(t.width, t.height), long = Math.max(t.width, t.height);
    return t.orient === "landscape" ? [long, short] : [short, long];
  }

  const sizeLabel = (t) => pageSize(t).join(" × ") + " mm";
  const layoutName = (t) =>
    `${t.preset && PRESETS[t.preset] ? PRESETS[t.preset].title : "Custom"} · ${t.orient === "landscape" ? "landscape" : "portrait"}`;

  // ---- barcode -------------------------------------------------------------------------------
  const barCache = new Map();
  const barcode = {
    /** Code 128 bars as [start, width] in modules. JsBarcode picks set C for numeric SKUs and adds the check digit. */
    modules(value) {
      if (!barCache.has(value)) {
        const svg = document.createElementNS(NS, "svg");
        JsBarcode(svg, value, { format: "CODE128", width: 1, height: 1, margin: 0, displayValue: false, background: "" });
        const bars = [];
        for (const g of svg.querySelectorAll("g")) {
          const dx = parseFloat((/translate\(\s*([-\d.]+)/.exec(g.getAttribute("transform") || "") || [])[1] || 0);
          for (const r of g.querySelectorAll("rect")) bars.push([dx + parseFloat(r.getAttribute("x")), parseFloat(r.getAttribute("width"))]);
        }
        bars.sort((a, b) => a[0] - b[0]);
        const last = bars[bars.length - 1];
        barCache.set(value, { bars, width: last[0] + last[1] });
      }
      return barCache.get(value);
    },

    /** The digits under the bars: "199155591041" → "1 991555 91041". */
    text: (sku) => (/^\d{12}$/.test(sku) ? `${sku[0]} ${sku.slice(1, 7)} ${sku.slice(7)}` : sku),
  };

  /** "7999" → "7 999.00"; not a number → "—". */
  function money(v) {
    const n = parseFloat(TD.checks.cleanPrice(String(v)));
    return isNaN(n) ? "—" : n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  }

  // ---- text measurement (the browser's own, with the tag's fonts) -----------------------------
  const ctx = document.createElement("canvas").getContext("2d");
  const emCache = new Map(), metricCache = new Map();

  function em(text, font) {
    const k = font.family + font.css + "|" + text;
    if (!emCache.has(k)) {
      ctx.font = `${font.css} 100px ${font.family}`;
      emCache.set(k, ctx.measureText(text).width / 100);
    }
    return emCache.get(k);
  }

  /** Width in mm, with CSS-style letter spacing after every character. */
  const width = (text, size, font, ls = 0) => em(text, font) * size + ls * [...text].length;

  function metrics(font) {
    if (!metricCache.has(font.family)) {
      ctx.font = `${font.css} 100px ${font.family}`;
      const m = ctx.measureText("Hg");
      metricCache.set(font.family, m.fontBoundingBoxAscent ? { asc: m.fontBoundingBoxAscent / 100, desc: m.fontBoundingBoxDescent / 100 } : { asc: 0.89, desc: 0.22 });
    }
    return metricCache.get(font.family);
  }

  /** Baseline of text of a given size centred in a line box, as CSS does it. */
  function baseline(top, lineH, size, font) {
    const m = metrics(font);
    return top + (lineH - (m.asc + m.desc) * size) / 2 + m.asc * size;
  }

  /** Greedy word wrap, like CSS white-space: pre-line within one line of text. */
  function wrap(text, size, font, maxW) {
    const words = text.trim().split(/\s+/).filter(Boolean);
    if (!words.length) return [""];
    const lines = [];
    let line = words[0];
    for (const word of words.slice(1)) {
      if (width(`${line} ${word}`, size, font) <= maxW) line += ` ${word}`;
      else { lines.push(line); line = word; }
    }
    return [...lines, line];
  }

  // ---- what goes on the tag ------------------------------------------------------------------
  /** Tag content for one row. Empty values are left off. */
  function content(values, fields, company = {}) {
    const bf = fields.find((f) => f.type === "barcode");
    const pf = fields.find((f) => f.type === "price" && f.onTag);
    const details = fields
      .filter((f) => f.onTag && !TD.fields.isSpecial(f) && f.type !== "price")
      .map((f) => ({ k: f.tag || f.name, v: TD.fields.format(f, values[f.key]), scale: f.size || 1, fmt: formatOf(f) }))
      .filter((r) => r.v);
    return {
      sku: bf ? values[bf.key] : "", details, mrp: pf ? values[pf.key] : "", priceLabel: pf ? pf.tag || pf.name : "MRP", priceScale: pf?.size || 1,
      priceFmt: formatOf(pf),
      mfr: company.mfr || "", mkt: company.mkt || "", care: company.care || "", site: company.site || "",
    };
  }

  const line = (text, size, font, lineH, extra = {}) =>
    ({ h: lineH, w: width(text, size, font, extra.ls), base: { size, font }, parts: [{ text, size, font, dx: 0, ls: extra.ls || 0 }], after: 0 });

  /**
   * A text section at size f (the column size × the section's own size), as lines:
   * { h, w, base, parts: [{ text, size, font, dx, ls }], after }. Fields can be bigger or smaller than f.
   */
  function textBlock(id, c, f, colW) {
    if (id === "details") {
      const size = (r) => f * r.scale; // each field's own text size
      const values = c.details.map((r) => valuePart(r.v, size(r), r.fmt, 0));
      const keyW = Math.max(...c.details.map((r) => width(r.k, size(r), SERIF)));
      const valW = Math.max(...values.map(partWidth));
      const gap = 0.8 * f;
      return c.details.map((r, i) => ({
        h: size(r) * LINE, w: keyW + gap + valW, base: { size: size(r), font: SERIF }, after: i < c.details.length - 1 ? 0.06 * f : 0,
        parts: [{ text: r.k, size: size(r), font: SERIF, dx: 0, ls: 0 }, { ...values[i], dx: keyW + gap }],
      }));
    }
    if (id === "price") {
      const p = f * c.priceScale, lines = [];
      if (c.mrp) lines.push(priceLine(c.priceLabel, c.mrp, 1.35 * p, c.priceFmt));
      lines.push(line("(Incl. of all Taxes)", 0.85 * p, SERIF, 0.85 * p * LINE));
      return lines;
    }
    if (id === "site") {
      const S = 0.92 * f;
      return [line(c.site, S, SANS, S * LINE, { ls: 0.1 * S })];
    }
    const S = 0.78 * f; // manufacturer, marketer, customer care: a title, then the typed lines
    return [TITLES[id], ...c[id].split("\n")].flatMap((t) => wrap(t, S, SERIF, colW)).map((t) => line(t, S, SERIF, S * 1.12));
  }

  /** A value in its field's font (bold and/or italic). */
  const valuePart = (text, size, fmt, dx) => ({ text, size, font: fmt.font, dx, ls: 0 });
  const partWidth = (p) => width(p.text, p.size, p.font, p.ls);

  /** "MRP ₹ 7 999.00": a small label, then the amount in the field's formatting. */
  function priceLine(label, value, S, fmt) {
    const text = label ? `${label} ` : "", labelW = width(text, 0.62 * S, SERIF);
    const amount = valuePart(`₹ ${money(value)}`, S, fmt, labelW);
    return { h: S * LINE, w: labelW + partWidth(amount), base: { size: S, font: SERIF }, after: 0,
      parts: [{ text, size: 0.62 * S, font: SERIF, dx: 0, ls: 0 }, amount] };
  }

  const has = {
    barcode: (c) => !!c.sku, details: (c) => c.details.length > 0, price: (c) => !!c.mrp,
    mfr: (c) => !!c.mfr.trim(), mkt: (c) => !!c.mkt.trim(), care: (c) => !!c.care.trim(), site: (c) => !!c.site.trim(),
  };
  const offset = (align, room, w) => (align === "center" ? (room - w) / 2 : align === "right" ? room - w : 0);

  // ---- layout --------------------------------------------------------------------------------
  function layout(c, t, dpi) {
    const [W, H] = pageSize(t);
    const pad = (Math.min(W, H) * t.pad) / 100;
    const d = { width: W, height: H, items: [], issues: [], fontPt: null, columns: [] };
    const shown = t.blocks.filter((b) => b.on && has[b.id]?.(c));
    // Each column has a key for its chosen text size: P (portrait), L and R (landscape).
    const groups = t.orient === "landscape"
      ? [["L", COLUMNS.L, shown.filter((b) => b.col !== "R")], ["R", COLUMNS.R, shown.filter((b) => b.col === "R")]].filter((g) => g[2].length)
      : [["P", COLUMNS.P, shown]];
    const colW = groups.length > 1 ? (W - 2 * pad - COL_GAP) / 2 : W - 2 * pad;
    groups.forEach(([key, label, blocks], i) => column(d, blocks, c, t, dpi, {
      key, label, x: pad + i * (colW + COL_GAP), y: pad, w: colW, h: H - 2 * pad,
      edgeL: i === 0 ? pad : COL_GAP, edgeR: i === groups.length - 1 ? pad : COL_GAP,
    }));
    return d;
  }

  function column(d, blocks, c, t, dpi, col) {
    const barBlock = blocks.find((b) => b.id === "barcode");
    const bars = barBlock ? barcodeBox(d, c.sku, dpi, col, barBlock.align) : null;
    const barH = t.barH + HRI.gap + HRI.line;

    const build = (f) => blocks.map((b) => {
      if (b.id === "barcode") return { bar: true, h: barH, w: bars ? bars.bw : 0 };
      const lines = textBlock(b.id, c, f * (b.scale || 1), col.w);
      return { lines, h: lines.reduce((s, l) => s + l.h + l.after, 0), w: Math.max(...lines.map((l) => l.w)) };
    });
    const fits = (f) => {
      const bs = build(f);
      return bs.reduce((s, b) => s + b.h, 0) + GAP * f * (bs.length - 1) <= col.h + 1e-6 && bs.every((b) => b.w <= col.w + 1e-6);
    };

    let lo = FIT[0], hi = FIT[1];
    if (fits(hi)) lo = hi;
    else for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; }
    const auto = Math.floor(lo * 40) / 40;
    // A size picked in the designer (A− / A+) replaces the automatic one for this column.
    const chosen = t.colSize?.[col.key];
    const f = chosen ? Math.min(FIT[1], Math.max(FIT[0], chosen * MM_PER_PT)) : auto;
    const overflow = !fits(f);
    if (overflow) {
      d.issues.push({
        level: 1, overflow: true, col: col.key,
        message: chosen
          ? `${col.label} text at ${+chosen.toFixed(2)} pt is too big for the tag, so some lines run off it. Make it smaller or set it back to Auto.`
          : "The tag's content doesn't fit even at the smallest text size. Hide a section or reduce the padding.",
      });
    }
    const pt = f / MM_PER_PT;
    d.columns.push({ key: col.key, label: col.label, autoPt: auto / MM_PER_PT, pt, chosen: !!chosen });
    d.fontPt = d.fontPt === null ? pt : Math.min(d.fontPt, pt);
    if (pt < t.minFont) d.issues.push({ level: 1, message: `${col.label} text is ${pt.toFixed(1)} pt, below the ${t.minFont} pt minimum. Hide a section or reduce the padding.` });

    const bs = build(f);
    let y = col.y;
    bs.forEach((b, i) => {
      // the last section sits at the bottom, unless the column is overfull (then it would overlap the others)
      if (i === bs.length - 1 && bs.length > 1 && !overflow) y = col.y + col.h - b.h;
      const align = blocks[i].align || "left";
      if (b.bar) placeBarcode(d, bars, c.sku, y, col, align, t);
      else {
        let ly = y;
        for (const l of b.lines) {
          const x = col.x + offset(align, col.w, l.w), by = baseline(ly, l.h, l.base.size, l.base.font);
          for (const p of l.parts) {
            if (!p.text) continue;
            d.items.push({ t: "text", x: x + p.dx, y: by, size: p.size, text: p.text, font: p.font.family, weight: p.font.weight, style: p.font.style, ls: p.ls });
          }
          ly += l.h + l.after;
        }
      }
      y += b.h + GAP * f;
    });
  }

  /** Bar width in whole printer dots (≈ 0.25 mm at most), narrowed until there is a blank quiet zone each side. */
  function barcodeBox(d, sku, dpi, col, align) {
    let m;
    try {
      m = barcode.modules(sku);
    } catch (e) {
      d.issues.push({ level: 2, message: `Barcode: ${e.message || e}` });
      return null;
    }
    const dot = 25.4 / dpi;
    let fallback = null;
    for (let dots = Math.min(Math.max(1, Math.floor(MAX_MODULE / dot + 1e-9)), Math.floor(col.w / (m.width * dot) + 1e-9)); dots >= 1; dots--) {
      const module = dots * dot, bw = module * m.width;
      const bx = Math.round((col.x + offset(align, col.w, bw)) / dot) * dot;
      const clear = Math.min(bx - col.x + col.edgeL, col.x + col.w - bx - bw + col.edgeR);
      const box = { module, bw, bx, bars: m.bars };
      if (clear >= QUIET * module - 1e-6) return box;
      fallback = box;
    }
    if (fallback) {
      d.issues.push({ level: 1, message: "There isn't much blank space beside the barcode; it may scan poorly. Increase the padding or centre it." });
      return fallback;
    }
    d.issues.push({ level: 2, message: `The barcode is too wide for this tag at ${dpi} dpi.` });
    return null;
  }

  function placeBarcode(d, bars, sku, y, col, align, t) {
    if (bars) d.items.push({ t: "bars", x: bars.bx, y, h: t.barH, module: bars.module, bars: bars.bars });
    const text = barcode.text(sku), top = y + t.barH + HRI.gap;
    d.items.push({
      t: "text", x: col.x + offset(align, col.w, width(text, HRI.size, SERIF, HRI.ls)), y: baseline(top, HRI.line, HRI.size, SERIF),
      size: HRI.size, text, font: SERIF.family, weight: SERIF.weight, style: SERIF.style, ls: HRI.ls,
    });
  }

  // ---- SVG -----------------------------------------------------------------------------------
  const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
  const num = (n) => +n.toFixed(4);
  const FONTS = { Tinos: SERIF, Inter: SANS };

  function svgText(x, y, it, text) {
    const italic = it.style === "italic" ? ' font-style="italic"' : "";
    return `<text x="${num(x)}" y="${num(y)}" font-family="${it.font}" font-weight="${it.weight}"${italic} font-size="${num(it.size)}" fill="#000000">${esc(text)}</text>`;
  }

  /** The tag as an SVG string at real size (width/height in mm). border adds the on-screen card outline. */
  function toSvg(d, { border = false } = {}) {
    const out = [
      `<svg xmlns="${NS}" class="tag" width="${d.width}mm" height="${d.height}mm" viewBox="0 0 ${d.width} ${d.height}">`,
      border
        ? `<rect x="0.05" y="0.05" width="${d.width - 0.1}" height="${d.height - 0.1}" rx="1" fill="#ffffff" stroke="#C9CED6" stroke-width="0.1"/>`
        : `<rect width="${d.width}" height="${d.height}" fill="#ffffff"/>`,
    ];
    for (const it of d.items) {
      if (it.t === "bars") {
        out.push(`<g fill="#000000">${it.bars.map(([s, n]) =>
          `<rect x="${num(it.x + s * it.module)}" y="${num(it.y)}" width="${num(n * it.module)}" height="${num(it.h)}"/>`).join("")}</g>`);
      } else if (it.ls) {
        // letter-spaced text is drawn a character at a time, so every renderer spaces it the same way
        let x = it.x;
        for (const ch of it.text) {
          if (ch !== " ") out.push(svgText(x, it.y, it, ch));
          x += width(ch, it.size, FONTS[it.font], it.ls);
        }
      } else {
        out.push(svgText(it.x, it.y, it, it.text));
      }
    }
    return out.join("") + "</svg>";
  }

  /** The tag scaled to a number of screen pixels per mm (the design shows tags at 10 px/mm). */
  function toScreenSvg(d, pxPerMm) {
    return toSvg(d, { border: true }).replace(`width="${d.width}mm" height="${d.height}mm"`,
      `width="${num(d.width * pxPerMm)}" height="${num(d.height * pxPerMm)}"`);
  }

  TD.barcode = barcode;
  TD.tag = { BLOCKS, PRESETS, COLUMNS, SIZE_RANGE, SCALE_RANGE, nextScale, MM_PER_PT, presetLayout, defaultTemplate, pageSize, sizeLabel, layoutName, money, content, layout, toSvg, toScreenSvg, width, SERIF, SANS };
})(window.TagDesk);
