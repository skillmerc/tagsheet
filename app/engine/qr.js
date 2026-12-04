// QR codes: text to a module grid (qrcode-generator, MIT), the grid to a PNG (1-bit, sharp at any size) or an SVG
// (one path), and every code read back with jsQR (Apache 2.0) the way a phone camera would. Both libraries are
// vendored in src/vendor/qr/ with their licences. Works in the browser and in Node: PNG data is compressed with
// CompressionStream, which both have.
import qrcode from "../../vendor/qr/qrcode.js";
import jsQR from "../../vendor/qr/jsqr.js";

export const ECC = ["L", "M", "Q", "H"];
export const QUIET = 4; // modules of white around the code, as the QR standard asks
export const PNG_SIZES = [512, 1024, 2048];
export const MIN_MODULE_MM = 0.4; // smaller dots than this stop most phone cameras at arm's length

/** Text to a grid: { size, cells: Uint8Array (1 = dark), version }. Throws { code: "too-long" } past QR's limit. */
export function makeMatrix(text, ecc = "M") {
  const q = qrcode(0, ECC.includes(ecc) ? ecc : "M");
  q.addData(String(text), "Byte");
  try { q.make(); } catch { const e = new Error("too-long"); e.code = "too-long"; throw e; }
  const size = q.getModuleCount(), cells = new Uint8Array(size * size);
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) cells[r * size + c] = q.isDark(r, c) ? 1 : 0;
  return { size, cells, version: (size - 17) / 4 };
}

/** Does this text fit a code printed sizeMm wide (quiet zone included) with dots at least MIN_MODULE_MM? */
export function fitsSize(text, sizeMm = 20, ecc = "M") {
  let m; try { m = makeMatrix(text, ecc); } catch { return { ok: false, modules: Infinity, moduleMm: 0 }; }
  const moduleMm = sizeMm / (m.size + 2 * QUIET);
  return { ok: moduleMm >= MIN_MODULE_MM, modules: m.size, moduleMm };
}

/** The grid as grey pixels (0 dark, 255 light), px by px, quiet zone included. Nearest module per pixel. With look
 * { quiet, dots: "rounded", box: { from, to } } it draws the styled code: that quiet zone, dots with cut corners (the
 * same 0.3-module radius the PDF uses) and no dots in the logo square. */
export function toPixels(m, px, dark = 0, light = 255, look = null) {
  if (look) return styledToPixels(m, px, dark, light, look);
  const total = m.size + 2 * QUIET, out = new Uint8Array(px * px).fill(light);
  const map = new Int32Array(px);
  for (let i = 0; i < px; i++) map[i] = Math.floor((i * total) / px) - QUIET;
  for (let y = 0; y < px; y++) {
    const r = map[y]; if (r < 0 || r >= m.size) continue;
    for (let x = 0; x < px; x++) { const c = map[x]; if (c >= 0 && c < m.size && m.cells[r * m.size + c]) out[y * px + x] = dark; }
  }
  return out;
}

export const DOT_RADIUS = 0.3; // rounded dots: corner radius in modules (sheet.js and style.js use the same)
/** The three 7 by 7 finder squares stay square with rounded dots: cut corners there stop cameras finding the code. */
export const isFinder = (size, r, c) => (r < 7 && (c < 7 || c >= size - 7)) || (r >= size - 7 && c < 7);
function styledToPixels(m, px, dark, light, { quiet = QUIET, dots = "square", box = null }) {
  const total = m.size + 2 * quiet, out = new Uint8Array(px * px).fill(light), r = dots === "rounded" ? DOT_RADIUS : 0;
  const pos = new Float64Array(px); for (let i = 0; i < px; i++) pos[i] = ((i + 0.5) * total) / px - quiet;
  for (let y = 0; y < px; y++) {
    const row = Math.floor(pos[y]); if (row < 0 || row >= m.size) continue;
    const fy = pos[y] - row, dy = Math.min(fy, 1 - fy);
    const inBoxRow = box && row >= box.from && row < box.to;
    for (let x = 0; x < px; x++) {
      const col = Math.floor(pos[x]); if (col < 0 || col >= m.size || !m.cells[row * m.size + col]) continue;
      if (inBoxRow && col >= box.from && col < box.to) continue;
      if (r && !isFinder(m.size, row, col)) { const fx = pos[x] - col, dx = Math.min(fx, 1 - fx); if (dx < r && dy < r && (r - dx) ** 2 + (r - dy) ** 2 > r * r) continue; }
      out[y * px + x] = dark;
    }
  }
  return out;
}

/** Read a code back from grey pixels with jsQR. Returns the text or null. */
export function readPixels(grey, w, h) {
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0, j = 0; i < grey.length; i++, j += 4) { rgba[j] = rgba[j + 1] = rgba[j + 2] = grey[i]; rgba[j + 3] = 255; }
  const r = jsQR(rgba, w, h, { inversionAttempts: "dontInvert" });
  return r ? r.data : null;
}

/** Make a code and read it straight back: { matrix, decoded, pass }. A pass means a camera reads exactly `text`. */
export function makeChecked(text, ecc = "M") {
  const matrix = makeMatrix(text, ecc);
  const px = (matrix.size + 2 * QUIET) * 4;
  const decoded = readPixels(toPixels(matrix, px), px, px);
  return { matrix, decoded, pass: decoded === String(text) };
}

// ---- SVG ----
/** The grid as an SVG: a white square and one dark path, one unit per module, crisp at any print size. */
export function toSvg(m, { dark = "#000000", light = "#ffffff", title = "", quiet = QUIET, dots = "square", box = null, logo = null } = {}) {
  const total = m.size + 2 * quiet, rd = DOT_RADIUS, side = 1 - 2 * rd; let d = "";
  const skip = (r, c) => box && r >= box.from && r < box.to && c >= box.from && c < box.to;
  for (let r = 0; r < m.size; r++) {
    let c = 0;
    while (c < m.size) {
      if (!m.cells[r * m.size + c] || skip(r, c)) { c++; continue; }
      if (dots === "rounded" && isFinder(m.size, r, c)) { d += `M${c + quiet} ${r + quiet}h1v1h-1z`; c++; continue; } // finder squares stay square
      if (dots === "rounded") { // one rounded square per dot, corners cut the same as the PDF
        d += `M${c + quiet + rd} ${r + quiet}h${side}a${rd} ${rd} 0 0 1 ${rd} ${rd}v${side}a${rd} ${rd} 0 0 1 -${rd} ${rd}h-${side}a${rd} ${rd} 0 0 1 -${rd} -${rd}v-${side}a${rd} ${rd} 0 0 1 ${rd} -${rd}z`; c++; continue;
      }
      let run = 1; while (c + run < m.size && m.cells[r * m.size + c + run] && !skip(r, c + run)) run++;
      d += `M${c + quiet} ${r + quiet}h${run}v1h-${run}z`; c += run;
    }
  }
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  let pic = "";
  if (box && logo?.jpeg) { // the logo picture, inside the cleared square with a small margin, as in the PDF
    const n = box.to - box.from, pad = n * 0.08; let bin = ""; for (let i = 0; i < logo.jpeg.length; i += 0x8000) bin += String.fromCharCode(...logo.jpeg.subarray(i, i + 0x8000));
    pic = `<image x="${box.from + quiet + pad}" y="${box.from + quiet + pad}" width="${n - 2 * pad}" height="${n - 2 * pad}" href="data:image/jpeg;base64,${btoa(bin)}"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${total * 10}" height="${total * 10}" data-quiet="${quiet}" data-dots="${dots}"${dots === "rounded" ? "" : ' shape-rendering="crispEdges"'}>${title ? `<title>${esc(title)}</title>` : ""}<rect width="${total}" height="${total}" fill="${esc(light)}"/><path fill="${esc(dark)}" d="${d}"/>${pic}</svg>`;
}

/** Read the grid back out of an SVG this module wrote (tests prove the SVG holds the same code). */
export function svgToMatrix(svg) {
  const quiet = Number((svg.match(/data-quiet="(\d+)"/) || [])[1] ?? QUIET), dots = (svg.match(/data-dots="(\w+)"/) || [])[1] || "square";
  const total = Number((svg.match(/viewBox="0 0 (\d+) /) || [])[1]); const size = total - 2 * quiet;
  const cells = new Uint8Array(size * size);
  const d = (svg.match(/<path [^>]*d="([^"]*)"/) || [])[1] || "";
  if (dots === "rounded") for (const m of d.matchAll(/M([\d.]+) (\d+)h/g)) cells[(Number(m[2]) - quiet) * size + Math.floor(Number(m[1])) - quiet] = 1;
  else for (const m of d.matchAll(/M(\d+) (\d+)h(\d+)/g)) {
    const c0 = Number(m[1]) - quiet, r = Number(m[2]) - quiet, run = Number(m[3]);
    for (let c = c0; c < c0 + run; c++) cells[r * size + c] = 1;
  }
  const fill = (re) => (svg.match(re) || [])[1];
  return { size, cells, quiet, dots, dark: fill(/<path fill="([^"]+)"/), light: fill(/<rect [^>]*fill="([^"]+)"/) };
}

// ---- PNG (1-bit greyscale) ----
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc(bytes) { let c = 0xffffffff; for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
async function zlib(bytes, mode) {
  const s = mode === "in" ? new DecompressionStream("deflate") : new CompressionStream("deflate");
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(s)).arrayBuffer());
}
function chunk(type, data) {
  const out = new Uint8Array(12 + data.length), v = new DataView(out.buffer);
  v.setUint32(0, data.length); for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8); v.setUint32(8 + data.length, crc(out.subarray(4, 8 + data.length)));
  return out;
}
const SIG = [137, 80, 78, 71, 13, 10, 26, 10];

const hexRgb = (h) => { const m = String(h || "").match(/^#?([0-9a-f]{6})$/i); return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : null; };

/** The grid as a 1-bit PNG, px by px, quiet zone included. Black on white, or with look { dark, light, quiet, dots,
 * box } a two-colour palette PNG (still 1 bit a pixel) in the code's own colours and shape. */
export async function toPng(m, px = 512, look = null) {
  const grey = look ? toPixels(m, px, 0, 255, look) : toPixels(m, px), stride = Math.ceil(px / 8), raw = new Uint8Array((stride + 1) * px);
  for (let y = 0; y < px; y++) {
    const o = y * (stride + 1); raw[o] = 0; // filter: none
    for (let x = 0; x < px; x++) if (grey[y * px + x]) raw[o + 1 + (x >> 3)] |= 0x80 >> (x & 7);
  }
  const ihdr = new Uint8Array(13), v = new DataView(ihdr.buffer);
  const dk = look && hexRgb(look.dark), lt = look && hexRgb(look.light), palette = dk && lt && (dk.join() !== "0,0,0" || lt.join() !== "255,255,255");
  v.setUint32(0, px); v.setUint32(4, px); ihdr[8] = 1; ihdr[9] = palette ? 3 : 0; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const parts = [new Uint8Array(SIG), chunk("IHDR", ihdr)];
  if (palette) parts.push(chunk("PLTE", new Uint8Array([...dk, ...lt]))); // index 0 = code colour, 1 = background
  parts.push(chunk("IDAT", await zlib(raw, "out")), chunk("IEND", new Uint8Array(0)));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/** Read a PNG this module wrote back to grey pixels (1-bit greyscale or two-colour palette, filter none):
 * { w, h, grey, palette }. Palette colours become grey the way a camera sees them. */
export async function readPng(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let p = 8, w = 0, h = 0, pal = null; const idat = [];
  while (p < bytes.length) {
    const len = v.getUint32(p), type = String.fromCharCode(...bytes.subarray(p + 4, p + 8));
    if (type === "IHDR") { w = v.getUint32(p + 8); h = v.getUint32(p + 12); }
    else if (type === "PLTE") pal = [...bytes.subarray(p + 8, p + 8 + len)];
    else if (type === "IDAT") idat.push(bytes.subarray(p + 8, p + 8 + len));
    p += 12 + len;
  }
  const raw = await zlib(idat.length === 1 ? idat[0] : new Uint8Array(idat.flatMap((a) => [...a])), "in");
  const stride = Math.ceil(w / 8), grey = new Uint8Array(w * h);
  const g = (i) => pal ? Math.round(0.299 * pal[i * 3] + 0.587 * pal[i * 3 + 1] + 0.114 * pal[i * 3 + 2]) : (i ? 255 : 0), g0 = g(0), g1 = g(1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) grey[y * w + x] = raw[y * (stride + 1) + 1 + (x >> 3)] & (0x80 >> (x & 7)) ? g1 : g0;
  return { w, h, grey, palette: pal };
}
