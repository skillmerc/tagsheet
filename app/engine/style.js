import { makeMatrix, readPixels, ECC, isFinder } from "./qr.js";

export const DEFAULT_STYLE = Object.freeze({ dark: "#000000", light: "#ffffff", ecc: "M", quiet: 4, dots: "square", logo: false });
export const MIN_CONTRAST = 4;
export const LOGO_SHARE = 0.22;

export function parseHex(s) {
  const m = String(s || "").trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i); if (!m) return null;
  const h = m[1].length === 3 ? m[1].replace(/./g, "$&$&") : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}
const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
export const luminance = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
export function contrastRatio(a, b) {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export function effectiveStyle(style = {}) {
  const s = { ...DEFAULT_STYLE, ...style };
  s.ecc = s.logo ? "H" : (ECC.includes(s.ecc) ? s.ecc : "M");
  s.quiet = Math.max(0, Math.min(10, Math.round(Number(s.quiet) || 0)));
  s.dots = s.dots === "rounded" ? "rounded" : "square";
  return s;
}

export function checkStyle(style = {}) {
  const s = effectiveStyle(style), d = parseHex(s.dark), l = parseHex(s.light);
  if (!d || !l) return { ok: false, ratio: 0, error: "Use colours like #1a1a2e. One of these is not a colour Tagsheet knows." };
  const ratio = contrastRatio(d, l);
  if (luminance(d) >= luminance(l)) return { ok: false, ratio, error: "The code colour needs to be darker than the background. Most phone cameras cannot read light dots on a dark label." };
  if (ratio < MIN_CONTRAST) return { ok: false, ratio, error: `These two colours are too close for a phone camera (${ratio.toFixed(1)} to 1, it needs ${MIN_CONTRAST} to 1). Pick a darker code colour or a lighter background.` };
  if (s.quiet < 2) return { ok: true, ratio, warning: "A quiet zone under 2 dots can stop some phones reading the code on a busy label." };
  return { ok: true, ratio };
}

export function logoBox(size, s) {
  if (!s.logo) return null;
  let n = Math.round(size * LOGO_SHARE); if ((size - n) % 2) n++;
  const from = (size - n) / 2; return { from, to: from + n };
}

const grey = (rgb) => Math.round(0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]);

export function styledPixels(m, style = {}, scale = 6) {
  const s = effectiveStyle(style), total = m.size + 2 * s.quiet, px = total * scale;
  const dark = grey(parseHex(s.dark) || [0, 0, 0]), light = grey(parseHex(s.light) || [255, 255, 255]);
  const out = new Uint8Array(px * px).fill(light), box = logoBox(m.size, s), r = s.dots === "rounded" ? scale * 0.3 : 0;
  for (let row = 0; row < m.size; row++) for (let col = 0; col < m.size; col++) {
    if (!m.cells[row * m.size + col]) continue;
    if (box && row >= box.from && row < box.to && col >= box.from && col < box.to) continue;
    const x0 = (col + s.quiet) * scale, y0 = (row + s.quiet) * scale;
    for (let y = 0; y < scale; y++) for (let x = 0; x < scale; x++) {
      if (r && !isFinder(m.size, row, col)) { const cx = Math.min(x + 0.5, scale - x - 0.5), cy = Math.min(y + 0.5, scale - y - 0.5); if (cx < r && cy < r && (r - cx) ** 2 + (r - cy) ** 2 > r * r) continue; }
      out[(y0 + y) * px + x0 + x] = dark;
    }
  }
  return { grey: out, px };
}

export function makeStyled(text, style = {}) {
  const s = effectiveStyle(style), matrix = makeMatrix(text, s.ecc);
  const { grey: g, px } = styledPixels(matrix, s, 8);
  const decoded = readPixels(g, px, px);
  return { matrix, ecc: s.ecc, decoded, pass: decoded === String(text) };
}
