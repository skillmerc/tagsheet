// The label sheet PDF, written here (no PDF library): A4 and Letter pages, 8 built-in layouts measured from the
// maker's published template data, a custom grid, code plus 1 or 2 text lines shrunk to fit, start at label N,
// an X and Y offset in 0.1 mm on every label, and a calibration test page with a ruler and corner crosses.
// Codes are vector rectangles (or rounded dots), never pictures, so they print sharp on any printer.
// Every measure is in mm from the top left of the paper; the PDF itself uses points from the bottom left.
import { makeMatrix, isFinder } from "./qr.js";
import { effectiveStyle, logoBox, parseHex } from "./style.js";

export const PAPER = Object.freeze({ A4: [210, 297], Letter: [215.9, 279.4] });
const IN = 25.4, PT = 72 / 25.4;

// Sources: the Avery product and template pages (label size, labels across and down, top and side margin, pitch).
// A4: avery.co.uk/template-l7160, /template-l7159, /template-l7654, /template-l7651 (Herma 4677 has the same label size and count as L7160, but its gaps differ slightly, so print a test page).
// Letter: avery.com/templates/5160, /5161, /5163, /5167 (inch values, converted at 25.4 mm an inch).
// Cross-checked against the gLabels template files (github.com/jimevins/glabels-qt/templates/avery-*-templates.xml).
// Margins are symmetric on every sheet: left + (cols - 1) * hp + w + left = paper width, the same top to bottom.
const L = (id, name, paper, cols, rows, w, h, left, top, hp, vp, source) => Object.freeze({ id, name, paper, cols, rows, w, h, left, top, hp, vp, source, perSheet: cols * rows });
export const LAYOUTS = Object.freeze([
  L("a4-21", "A4, 21 a sheet, 63.5 x 38.1 mm (Avery L7160)", "A4", 3, 7, 63.5, 38.1, 7.21, 15.15, 66.04, 38.1, "https://www.avery.co.uk/template-l7160"),
  L("a4-24", "A4, 24 a sheet, 63.5 x 33.9 mm (Avery L7159)", "A4", 3, 8, 63.5, 33.9, 7.21, 12.9, 66.04, 33.9, "https://www.avery.co.uk/template-l7159"),
  L("a4-40", "A4, 40 a sheet, 45.7 x 25.4 mm (Avery L7654)", "A4", 4, 10, 45.7, 25.4, 9.7, 21.5, 48.3, 25.4, "https://www.avery.co.uk/template-l7654"),
  L("a4-65", "A4, 65 a sheet, 38.1 x 21.2 mm (Avery L7651)", "A4", 5, 13, 38.1, 21.2, 4.75, 10.7, 40.6, 21.2, "https://www.avery.co.uk/template-l7651"),
  L("letter-30", "Letter, 30 a sheet, 2.625 x 1 in (Avery 5160)", "Letter", 3, 10, 2.625 * IN, 1 * IN, 0.1875 * IN, 0.5 * IN, 2.75 * IN, 1 * IN, "https://www.avery.com/templates/5160"),
  L("letter-20", "Letter, 20 a sheet, 4 x 1 in (Avery 5161)", "Letter", 2, 10, 4 * IN, 1 * IN, 0.15625 * IN, 0.5 * IN, 4.1875 * IN, 1 * IN, "https://www.avery.com/templates/5161"),
  L("letter-10", "Letter, 10 a sheet, 4 x 2 in (Avery 5163)", "Letter", 2, 5, 4 * IN, 2 * IN, 0.15625 * IN, 0.5 * IN, 4.1875 * IN, 2 * IN, "https://www.avery.com/templates/5163"),
  L("letter-80", "Letter, 80 a sheet, 1.75 x 0.5 in (Avery 5167)", "Letter", 4, 20, 1.75 * IN, 0.5 * IN, 0.28125 * IN, 0.5 * IN, 2.0625 * IN, 0.5 * IN, "https://www.avery.com/templates/5167"),
]);
export const layoutById = (id) => LAYOUTS.find((l) => l.id === id) || null;

/** A custom grid. Throws a plain-words error when the labels run off the paper. */
export function customLayout({ paper = "A4", cols, rows, w, h, left = 0, top = 0, hp, vp }) {
  const [pw, ph] = PAPER[paper] || PAPER.A4, n = (v) => Number(v);
  cols = Math.round(n(cols)); rows = Math.round(n(rows)); w = n(w); h = n(h); left = n(left); top = n(top);
  hp = hp == null || hp === "" ? w : n(hp); vp = vp == null || vp === "" ? h : n(vp);
  if (![cols, rows, w, h, left, top, hp, vp].every(Number.isFinite) || cols < 1 || rows < 1 || w <= 0 || h <= 0) throw new Error("Fill in labels across, labels down, and the label width and height in mm.");
  if (hp < w || vp < h) throw new Error("The pitch (one label's edge to the next) cannot be less than the label size.");
  if (left + (cols - 1) * hp + w > pw + 0.05 || top + (rows - 1) * vp + h > ph + 0.05) throw new Error(`These labels run off the ${paper} page. Check the margins, pitch and counts.`);
  return Object.freeze({ id: "custom", name: `Custom, ${cols * rows} a sheet`, paper: PAPER[paper] ? paper : "A4", cols, rows, w, h, left, top, hp, vp, source: "", perSheet: cols * rows });
}

/** Where label `i` (0-based on its sheet) sits, in mm from the top left, offset included. */
export function labelRect(layout, i, offset = {}) {
  const col = i % layout.cols, row = Math.floor(i / layout.cols);
  return { x: layout.left + col * layout.hp + (Number(offset.x) || 0), y: layout.top + row * layout.vp + (Number(offset.y) || 0), w: layout.w, h: layout.h };
}

/** Offset in 0.1 mm steps, kept within 10 mm either way. */
export const clampOffset = (v) => Math.max(-10, Math.min(10, Math.round((Number(v) || 0) * 10) / 10));

/** How many sheets a batch takes when it starts at label `startAt` (1-based) of the first sheet. */
export const sheetsFor = (count, layout, startAt = 1) => Math.max(1, Math.ceil((Math.max(1, startAt) - 1 + count) / layout.perSheet));

// ---- Sequential numbering without a file ----
/** TAG-0001 to TAG-0500: a one-column grid ready for the table (header "Tag"). */
export function sequence({ prefix = "TAG-", start = 1, count = 500, pad = 4, suffix = "" } = {}) {
  start = Math.round(Number(start) || 0); count = Math.max(0, Math.min(5000, Math.round(Number(count) || 0))); pad = Math.max(0, Math.min(10, Math.round(Number(pad) || 0)));
  const rows = [["Tag"]];
  for (let i = 0; i < count; i++) rows.push([`${prefix}${String(start + i).padStart(pad, "0")}${suffix}`]);
  return rows;
}

// ---- Text: Helvetica widths (1/1000 em), close enough to shrink a line until it fits ----
const NARROW = "il.,:;'|!`Ijtf[]() ", WIDE = "mwMW@%", CAPS = /[A-Z&]/;
export function textWidthMm(s, sizePt) {
  let u = 0;
  for (const ch of String(s)) u += NARROW.includes(ch) ? 278 : WIDE.includes(ch) ? 860 : CAPS.test(ch) ? 680 : ch === "r" ? 333 : 556;
  return (u / 1000) * sizePt / PT;
}
/** The largest size (pt, max `max`, min 4.5) that fits `widthMm`; a line that still does not fit is cut with "...". */
export function fitText(s, widthMm, max = 11) {
  s = String(s ?? "").replace(/\s+/g, " ").trim();
  let size = Math.max(4.5, max); while (size > 4.5 && textWidthMm(s, size) > widthMm) size -= 0.25;
  if (textWidthMm(s, size) <= widthMm) return { text: s, size };
  let t = s; while (t.length > 1 && textWidthMm(t + "...", size) > widthMm) t = t.slice(0, -1);
  return { text: t.trimEnd() + "...", size };
}

// ---- PDF writing ----
const f = (v) => { const r = Math.round(v * 1000) / 1000; return Object.is(r, -0) ? "0" : String(r); };
const rgb = (hex, fallback) => (parseHex(hex) || fallback).map((c) => f(c / 255)).join(" ");
const pdfStr = (s) => "(" + String(s).replace(/[^\x20-\x7e\xa0-\xff]/g, "?").replace(/[\\()]/g, "\\$&") + ")";
const latin1 = (s) => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xff; return b; };
async function deflate(bytes) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
}

/** Join objects into a PDF file. objs[i] is object i + 1: a string, or { dict, stream: Uint8Array }. */
function writePdf(objs) {
  const parts = [latin1("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")], offsets = []; let at = parts[0].length;
  objs.forEach((o, i) => {
    offsets.push(at);
    const chunk = typeof o === "string" ? [latin1(`${i + 1} 0 obj\n${o}\nendobj\n`)]
      : [latin1(`${i + 1} 0 obj\n<<${o.dict} /Length ${o.stream.length}>>\nstream\n`), o.stream, latin1("\nendstream\nendobj\n")];
    for (const c of chunk) { parts.push(c); at += c.length; }
  });
  let xref = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) xref += String(o).padStart(10, "0") + " 00000 n \n";
  parts.push(latin1(xref + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 2 0 R >>\nstartxref\n${at}\n%%EOF\n`));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let p = 0;
  for (const c of parts) { out.set(c, p); p += c.length; }
  return out;
}

/** Pages of content (strings, PDF operators in points) to a PDF. Catalog 1, Info 2, Pages 3, Font 4, [logo 5]. */
async function pagesToPdf(contents, paper, { compress = true, title = "Tagsheet labels", logo = null } = {}) {
  const [pw, ph] = PAPER[paper] || PAPER.A4, first = logo ? 6 : 5;
  const objs = ["<< /Type /Catalog /Pages 3 0 R >>", `<< /Title ${pdfStr(title)} /Producer (Tagsheet, made by SKILLMERC) >>`,
    `<< /Type /Pages /Count ${contents.length} /Kids [${contents.map((_, i) => `${first + i * 2} 0 R`).join(" ")}] >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"];
  if (logo) objs.push({ dict: ` /Type /XObject /Subtype /Image /Width ${logo.width} /Height ${logo.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`, stream: logo.jpeg });
  for (let i = 0; i < contents.length; i++) {
    const res = `/Font << /F1 4 0 R >>${logo ? " /XObject << /Im1 5 0 R >>" : ""}`;
    objs.push(`<< /Type /Page /Parent 3 0 R /MediaBox [0 0 ${f(pw * PT)} ${f(ph * PT)}] /Resources << ${res} >> /Contents ${first + i * 2 + 1} 0 R >>`);
    const raw = latin1(contents[i]);
    objs.push(compress ? { dict: " /Filter /FlateDecode", stream: await deflate(raw) } : { dict: "", stream: raw });
  }
  return writePdf(objs);
}

/** PDF operators drawing one code (module grid) with its top left at (x, y) mm on a page `ph` mm tall, `side` mm wide. */
function codeOps(m, s, x, y, side, ph) {
  const total = m.size + 2 * s.quiet, u = side / total, box = logoBox(m.size, s);
  let ops = `${rgb(s.light, [255, 255, 255])} rg ${f(x * PT)} ${f((ph - y - side) * PT)} ${f(side * PT)} ${f(side * PT)} re f\n${rgb(s.dark, [0, 0, 0])} rg\n`;
  const P = (mmx, mmy) => `${f(mmx * PT)} ${f((ph - mmy) * PT)}`;
  const inLogo = (r, c) => box && r >= box.from && r < box.to && c >= box.from && c < box.to;
  for (let r = 0; r < m.size; r++) {
    let c = 0;
    while (c < m.size) {
      if (!m.cells[r * m.size + c] || inLogo(r, c)) { c++; continue; }
      const mx = x + (c + s.quiet) * u, my = y + (r + s.quiet) * u;
      if (s.dots === "rounded" && !isFinder(m.size, r, c)) { // finder squares stay square so cameras find the code
        const k = u * 0.3, q = k * 0.4477; // corner radius 0.3 of a dot; bezier handles at 0.5523 of the radius
        ops += `${P(mx + k, my)} m ${P(mx + u - k, my)} l ${P(mx + u - q, my)} ${P(mx + u, my + q)} ${P(mx + u, my + k)} c ${P(mx + u, my + u - k)} l ${P(mx + u, my + u - q)} ${P(mx + u - q, my + u)} ${P(mx + u - k, my + u)} c ${P(mx + k, my + u)} l ${P(mx + q, my + u)} ${P(mx, my + u - q)} ${P(mx, my + u - k)} c ${P(mx, my + k)} l ${P(mx, my + q)} ${P(mx + q, my)} ${P(mx + k, my)} c h\n`;
        c++;
      } else {
        let run = 1; if (s.dots !== "rounded") while (c + run < m.size && m.cells[r * m.size + c + run] && !inLogo(r, c + run)) run++;
        ops += `${f(mx * PT)} ${f((ph - my - u) * PT)} ${f(run * u * PT)} ${f(u * PT)} re\n`; c += run;
      }
    }
  }
  ops += "f\n";
  if (box) {
    const lx = x + (box.from + s.quiet) * u, ly = y + (box.from + s.quiet) * u, ls = (box.to - box.from) * u;
    ops += `${rgb(s.light, [255, 255, 255])} rg ${f(lx * PT)} ${f((ph - ly - ls) * PT)} ${f(ls * PT)} ${f(ls * PT)} re f\n`;
    if (s.logoImage) { const pad = ls * 0.08; ops += `q ${f((ls - 2 * pad) * PT)} 0 0 ${f((ls - 2 * pad) * PT)} ${f((lx + pad) * PT)} ${f((ph - ly - ls + pad) * PT)} cm /Im1 Do Q\n`; }
  }
  return ops;
}

/** Where the code and the text go inside a label (mm, relative to the label's top left). */
export function labelParts(layout, lineCount) {
  const pad = Math.min(2, layout.h * 0.08, layout.w * 0.06);
  if (!lineCount) { const side = Math.min(layout.w, layout.h) - 2 * pad; return { code: { x: (layout.w - side) / 2, y: (layout.h - side) / 2, side }, text: null }; }
  const tall = layout.h > layout.w * 0.8;
  if (tall) { // code on top, lines under it
    const textH = Math.min(layout.h * 0.3, 12), side = Math.min(layout.w - 2 * pad, layout.h - 2 * pad - textH);
    return { code: { x: (layout.w - side) / 2, y: pad, side }, text: { x: pad, y: pad + side, w: layout.w - 2 * pad, h: layout.h - 2 * pad - side, centre: true } };
  }
  const side = Math.min(layout.h - 2 * pad, layout.w * 0.5);
  return { code: { x: pad, y: (layout.h - side) / 2, side }, text: { x: pad * 2 + side, y: pad, w: layout.w - 3 * pad - side, h: layout.h - 2 * pad, centre: false } };
}

function textOps(lines, t, x, y, ph, colour) {
  const sizes = lines.map((ln, i) => fitText(ln, t.w, Math.min(i === 0 ? 11 : 9, (t.h / Math.max(1, lines.length)) * PT * 0.8)));
  const total = sizes.reduce((n, l) => n + l.size * 1.2, 0) / PT; let cy = y + t.y + Math.max(0, (t.h - total) / 2), ops = `${colour} rg\n`;
  for (const l of sizes) {
    cy += l.size / PT; const w = textWidthMm(l.text, l.size), tx = x + t.x + (t.centre ? (t.w - w) / 2 : 0);
    ops += `BT /F1 ${f(l.size)} Tf ${f(tx * PT)} ${f((ph - cy) * PT)} Td ${pdfStr(l.text)} Tj ET\n`; cy += (l.size / PT) * 0.2;
  }
  return ops;
}

/**
 * The label sheet PDF. labels: [{ data, lines: [up to 2 strings], matrix? }]. Options: layout, offset {x, y} mm,
 * startAt (1-based label of the first sheet; earlier labels stay blank, for a used sheet), style (style.js; with a
 * logo, logoImage { jpeg, width, height } draws a picture in the logo square), compress, onProgress(done, total), signal.
 * Returns { bytes, pages, placed: [{ page, index, x, y, w, h, codeMm }] } with every label's rectangle in mm.
 * Each label's drawing starts with a "% label N at X Y" comment (mm) so a test can read positions from the file.
 */
export async function makeSheetPdf(labels, { layout = LAYOUTS[1], offset = {}, startAt = 1, style = {}, compress = true, onProgress, signal } = {}) {
  const s = effectiveStyle(style), ph = PAPER[layout.paper][1], first = Math.max(1, Math.min(layout.perSheet, Math.round(startAt) || 1)) - 1;
  const off = { x: clampOffset(offset.x), y: clampOffset(offset.y) }, contents = [], placed = [];
  const lineCount = Math.min(2, Math.max(0, ...labels.map((l) => (l.lines || []).filter((x) => String(x ?? "").trim()).length)));
  const parts = labelParts(layout, lineCount), dark = rgb(s.dark, [0, 0, 0]);
  let page = "", slot = first;
  for (let i = 0; i < labels.length; i++) {
    if (signal?.aborted) throw Object.assign(new Error("stopped"), { code: "stopped" });
    const r = labelRect(layout, slot, off), m = labels[i].matrix || makeMatrix(labels[i].data, s.ecc);
    page += `q\n% label ${i + 1} at ${f(r.x)} ${f(r.y)}\n`;
    page += codeOps(m, s, r.x + parts.code.x, r.y + parts.code.y, parts.code.side, ph);
    const lines = (labels[i].lines || []).map((x) => String(x ?? "").trim()).filter(Boolean).slice(0, 2);
    if (parts.text && lines.length) page += textOps(lines, parts.text, r.x, r.y, ph, dark);
    page += "Q\n";
    placed.push({ page: contents.length, index: slot, ...r, codeMm: parts.code.side });
    slot++;
    if (slot === layout.perSheet || i === labels.length - 1) { contents.push(page); page = ""; slot = 0; onProgress?.(i + 1, labels.length); }
  }
  if (!contents.length) contents.push("");
  const bytes = await pagesToPdf(contents, layout.paper, { compress, logo: s.logo && s.logoImage ? s.logoImage : null });
  return { bytes, pages: contents.length, placed };
}

/** Calibration test page: rulers along the top and left edges (mm ticks, a number each 10 mm), a cross at every
 * label corner with the offset applied, and a short how-to. Print on plain paper, hold it to a label sheet. */
export async function makeTestPagePdf({ layout = LAYOUTS[1], offset = {}, compress = true } = {}) {
  const [pw, ph] = PAPER[layout.paper], off = { x: clampOffset(offset.x), y: clampOffset(offset.y) };
  const P = (x, y) => `${f(x * PT)} ${f((ph - y) * PT)}`; let o = "0 0 0 RG 0.3 w\n";
  for (let mm = 0; mm <= pw; mm++) { const t = mm % 10 === 0 ? 6 : mm % 5 === 0 ? 4 : 2; o += `${P(mm, 0)} m ${P(mm, t)} l S\n`; }
  for (let mm = 0; mm <= ph; mm++) { const t = mm % 10 === 0 ? 6 : mm % 5 === 0 ? 4 : 2; o += `${P(0, mm)} m ${P(t, mm)} l S\n`; }
  o += "0 0 0 rg\n";
  for (let mm = 10; mm < pw; mm += 10) o += `BT /F1 6 Tf ${P(mm + 0.6, 9)} Td (${mm}) Tj ET\n`;
  for (let mm = 10; mm < ph; mm += 10) o += `BT /F1 6 Tf ${P(7, mm + 2.2)} Td (${mm}) Tj ET\n`;
  o += "0.2 w\n";
  for (let i = 0; i < layout.perSheet; i++) {
    const r = labelRect(layout, i, off);
    for (const [cx, cy] of [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]]) o += `${P(cx - 1.5, cy)} m ${P(cx + 1.5, cy)} l S ${P(cx, cy - 1.5)} m ${P(cx, cy + 1.5)} l S\n`;
  }
  const words = [`Tagsheet test page: ${layout.name}`, `Offset X ${off.x.toFixed(1)} mm, Y ${off.y.toFixed(1)} mm. Print at 100% (Actual size), not Fit to page.`,
    "Hold this page against a label sheet up to the light. Each cross should sit on a label corner.", "Crosses too far right or down: lower X or Y. Too far left or up: raise it."];
  words.forEach((w, i) => { o += `BT /F1 8 Tf ${P(20, ph / 2 - 12 + i * 5)} Td ${pdfStr(w)} Tj ET\n`; });
  return { bytes: await pagesToPdf([o], layout.paper, { compress, title: "Tagsheet test page" }), pages: 1 };
}

// ---- Calibration saved per printer name (Pro: gate "calibration"), in this browser only ----
const CAL_KEY = "tagsheet.calibration";
export function loadCalibration(store = globalThis.localStorage) {
  try { return JSON.parse(store?.getItem(CAL_KEY) || "{}") || {}; } catch { return {}; }
}
export function saveCalibration(printer, offset, store = globalThis.localStorage) {
  const all = loadCalibration(store), name = String(printer || "").trim().slice(0, 60); if (!name) return all;
  all[name] = { x: clampOffset(offset.x), y: clampOffset(offset.y) };
  store?.setItem(CAL_KEY, JSON.stringify(all)); return all;
}
