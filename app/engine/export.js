// Rows to one ZIP: a PNG (512, 1024 or 2048 px) and an SVG per row, named from a column pattern with a zero-padded row
// number in front so the files sort in sheet order, plus codes.csv mapping each file to its row and what its code
// holds. Every code is read back before it goes in; codes.csv says pass or fail for each. Free makes the first 50 rows;
// Pro has no row limit (the browser cap is 5,000 a batch, said on screen) and may sort files into folders by a column
// and colour codes per row. The files carry the same code style as the label PDF (style.js): colours, error
// correction, quiet zone, square or rounded dots and the centre logo (Pro), and each code is read back in that style.
import { createZip } from "./zip.js";
import { payloadFor, fillPattern } from "./payload.js";
import { toPng, toSvg, toPixels, PNG_SIZES } from "./qr.js";
import { effectiveStyle, makeStyled, logoBox, checkStyle } from "./style.js";
import { FREE_LIMIT, allowed } from "../gate.js";

export const BATCH_CAP = 5000;

/** A file-safe name: letters, digits, dot, dash and underscore; spaces become dashes; at most 60 characters. */
export function safeName(s) {
  return String(s ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").trim().replace(/[\s/\\]+/g, "-")
    .replace(/[^A-Za-z0-9._-]/g, "").replace(/-{2,}/g, "-").replace(/^[-.]+|[-.]+$/g, "").slice(0, 60);
}

/** File base names for rows: "0001-SKU-00123". Width of the number fits the batch (at least 3 digits). Repeats get -2. */
export function fileNames(table, pattern, idxs) {
  const width = Math.max(3, String(table.firstRow + table.rows.length).length), used = new Map();
  return idxs.map((i) => {
    const n = table.firstRow + i;
    const part = pattern ? safeName(fillPattern(pattern, table.head, table.rows[i]).value) : "";
    let base = String(n).padStart(width, "0") + (part ? "-" + part : "");
    const c = (used.get(base.toLowerCase()) || 0) + 1; used.set(base.toLowerCase(), c);
    if (c > 1) base += "-" + c;
    return base;
  });
}

const csvCell = (s) => { const t = String(s ?? ""); return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
const HEX = /^#?[0-9a-f]{6}$/i;

/** Which rows a run makes: rows that pass the checker, Free capped at FREE_LIMIT. { idxs, leftOut } */
export function rowsToMake(checked, pro) {
  const good = checked.rows.filter((r) => r.ok).map((r) => r.index);
  const cap = pro ? BATCH_CAP : FREE_LIMIT;
  return { idxs: good.slice(0, cap), leftOut: Math.max(0, good.length - cap) };
}

/** A PNG with the logo picture drawn in its cleared square (browser only: needs OffscreenCanvas). Without a canvas
 * the square stays clear, which is the same code a phone reads. */
async function pngWithLogo(m, px, look, logo) {
  if (typeof OffscreenCanvas === "undefined" || typeof createImageBitmap === "undefined") return toPng(m, px, look);
  const grey = toPixels(m, px, 0, 255, look);
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const dk = hex(look.dark), lt = hex(look.light), c = new OffscreenCanvas(px, px), x = c.getContext("2d"), img = x.createImageData(px, px);
  for (let i = 0, j = 0; i < grey.length; i++, j += 4) { const v = grey[i] ? lt : dk; img.data[j] = v[0]; img.data[j + 1] = v[1]; img.data[j + 2] = v[2]; img.data[j + 3] = 255; }
  x.putImageData(img, 0, 0);
  const total = m.size + 2 * look.quiet, u = px / total, n = (look.box.to - look.box.from) * u, pad = n * 0.08;
  const bmp = await createImageBitmap(new Blob([logo.jpeg], { type: "image/jpeg" }));
  x.drawImage(bmp, (look.box.from + look.quiet) * u + pad, (look.box.from + look.quiet) * u + pad, n - 2 * pad, n - 2 * pad);
  return new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer());
}

/**
 * Build the ZIP. opts: { spec, idxs, pro, png: 512 | 1024 | 2048 | 0, svg: true, style (style.js: dark, light, ecc,
 * quiet, dots, logo, logoImage { jpeg, width, height }; the logo only with Pro), ecc (when no style), namePattern,
 * folderBy (Pro: a column), colourBy (Pro: a column of #rrggbb), onProgress(done, total), signal }.
 * Returns { parts (Uint8Array list for a Blob), results: [{ file, row, data, pass }], passed, failed }.
 */
export async function exportZip(table, opts) {
  const { spec, idxs, pro = false, png = 512, svg = true, ecc = "M", namePattern = "", onProgress, signal } = opts;
  const base = effectiveStyle({ ecc, ...(opts.style || {}), ...(allowed(pro, "logo") ? {} : { logo: false, logoImage: null }) });
  if (png && !PNG_SIZES.includes(png)) throw new Error("PNG size must be 512, 1024 or 2048");
  const folderBy = allowed(pro, "folders") ? opts.folderBy : "";
  const colourBy = allowed(pro, "rowColour") ? opts.colourBy : "";
  const names = fileNames(table, namePattern, idxs);
  const zip = createZip(), results = [];
  const lines = ["file,row,data,check"];
  for (let k = 0; k < idxs.length; k++) {
    if (signal?.aborted) throw Object.assign(new Error("stopped"), { code: "stopped" });
    const i = idxs[k], row = table.rows[i], n = table.firstRow + i;
    const { data } = payloadFor(spec, table.head, row);
    let rowStyle = base;
    let dir = "";
    if (folderBy) { const f = safeName(fillPattern(folderBy, table.head, row).value); dir = (f || "no-folder") + "/"; }
    if (colourBy) { // a row colour is used only when a camera can still read it on this background
      const v = fillPattern(colourBy, table.head, row).value;
      if (HEX.test(v)) { const d = v.startsWith("#") ? v : "#" + v; if (checkStyle({ ...base, dark: d }).ok) rowStyle = { ...base, dark: d }; }
    }
    const c = makeStyled(data, rowStyle), box = logoBox(c.matrix.size, rowStyle);
    const look = { dark: rowStyle.dark, light: rowStyle.light, quiet: rowStyle.quiet, dots: rowStyle.dots, box };
    const files = [];
    if (png) { const f = `${dir}${names[k]}.png`; zip.add(f, box && rowStyle.logoImage ? await pngWithLogo(c.matrix, png, look, rowStyle.logoImage) : await toPng(c.matrix, png, look)); files.push(f); }
    if (svg) { const f = `${dir}${names[k]}.svg`; zip.add(f, new TextEncoder().encode(toSvg(c.matrix, { ...look, logo: rowStyle.logoImage }))); files.push(f); }
    for (const f of files) lines.push([f, n, data, c.pass ? "pass" : "fail"].map(csvCell).join(","));
    results.push({ file: files[0], files, row: n, data, pass: c.pass });
    if (onProgress && (k % 10 === 9 || k === idxs.length - 1)) { onProgress(k + 1, idxs.length); await new Promise((r) => setTimeout(r, 0)); }
  }
  zip.add("codes.csv", new TextEncoder().encode("\uFEFF" + lines.join("\r\n") + "\r\n"));
  const passed = results.filter((r) => r.pass).length;
  return { parts: zip.finish(), results, passed, failed: results.length - passed };
}
