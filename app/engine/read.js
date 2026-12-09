// Rows in: CSV, TSV or pasted rows (text) and XLSX (bytes). Every cell stays text exactly as written, so a SKU like
// 00123 keeps its zeros. The header row is found, not assumed (headerRow, looksLikeData). Runs the same in the browser and in Node
// (XLSX parts are inflated with DecompressionStream, which both have). Rowrecipe's reader was too tied to its own
// engine and SheetJS (over this product's code budget), so this is a focused reader for label lists.

/** Which separator a pasted or dropped text uses: tab, semicolon or comma, from the first lines. */
export function detectDelimiter(text) {
  const head = String(text).split(/\r?\n/).filter((l) => l.trim()).slice(0, 5).join("\n");
  const count = (ch) => head.split(ch).length - 1;
  const tab = count("\t"), semi = count(";"), comma = count(",");
  if (tab && tab >= comma / 2) return "\t";
  if (semi > comma) return ";";
  return ",";
}

/** Split delimited text into a grid of strings (quotes per RFC 4180, "" inside quotes is one quote). */
export function parseDelimited(text, delim = detectDelimiter(text)) {
  const s = String(text ?? "").replace(/^\uFEFF/, "");
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += ch;
    } else if (ch === '"' && cell === "") q = true;
    else if (ch === delim) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && s[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const full = (c) => !!String(c ?? "").trim();
const filled = (r) => (r || []).filter(full).length;
const kind = (c) => { const s = String(c ?? "").trim(); return /^(https?:\/\/|www\.)\S+$/i.test(s) ? "l" : /^[\d\s.,-]*\d[\d\s.,-]*$/.test(s) ? "n" : ""; };

/** Index of the row that holds the column names, or -1. Blank rows are passed over, and so is a row with one filled
 * cell when a row soon after it is wider: that is a title ("Stock list December 2026"), not column names. */
export function headerRow(grid) {
  for (let h = 0; h < grid.length; h++) {
    const n = filled(grid[h]);
    if (n > 1 || (n === 1 && !grid.slice(h + 1, h + 21).some((r) => filled(r) > 1))) return h;
  }
  return -1;
}

/** True when row h reads like a row of the list, not column names: one of its cells is a number or a link, and so is
 * every filled cell under it in that column (a 13-digit barcode above more barcodes). */
export function looksLikeData(grid, h) {
  const below = grid.slice(h + 1, h + 21).filter(filled);
  return (grid[h] || []).some((c, i) => { const k = kind(c); return k && below.every((r) => !full(r[i]) || kind(r[i]) === k) && (!below.length || below.some((r) => full(r[i]))); });
}

/** A grid to { head, rows, firstRow, named, skipped }: head names (trimmed; blank ones "Column 3", a repeated one
 * "Notes (2)"), rows as arrays of text. header true or false says whether the header row holds column names; left out,
 * looksLikeData decides. named is that answer, skipped the rows passed over above the header row, and firstRow the
 * spreadsheet row number of rows[0], so messages can say "Row 14" the way the buyer's file does. */
export function toTable(grid, { header, at } = {}) {
  let h = at == null ? headerRow(grid) : Math.min(at, grid.length - 1); // at: the row the person picked on the screen
  while (h >= 0 && h < grid.length - 1 && !filled(grid[h])) h++; // a blank row picked: step on to the next filled one
  if (h < 0) return { head: [], rows: [], firstRow: 2, named: true, skipped: 0 };
  const named = header ?? !looksLikeData(grid, h), from = h + (named ? 1 : 0);
  let lead = 0; while (grid.slice(h).some((r) => r.length > lead) && grid.slice(h).every((r) => !full(r[lead]))) lead++; // blank first columns are dropped
  if (lead) grid = grid.map((r) => r.slice(lead));
  const width = Math.max(...grid.slice(h).map((r) => { let i = r.length; while (i && !full(r[i - 1])) i--; return i; })); // an empty, unnamed last column is not a column
  const seen = new Map();
  const head = Array.from({ length: width }, (_, i) => {
    const n = (named && String(grid[h][i] ?? "").trim()) || `Column ${i + 1}`;
    const k = n.toLowerCase(); const c = (seen.get(k) || 0) + 1; seen.set(k, c);
    return c > 1 ? `${n} (${c})` : n;
  });
  const rows = grid.slice(from).map((r) => Array.from({ length: width }, (_, i) => String(r[i] ?? "")));
  while (rows.length && !filled(rows[rows.length - 1])) rows.pop(); // trailing blank lines are not rows
  return { head, rows, firstRow: from + 1, named, skipped: h };
}

/** The quiet line under the count: what was done about the header row. "" when row 1 simply held the column names. */
export function headNote(t) {
  const n = t.firstRow - (t.named ? 1 : 0), k = t.skipped;
  const above = k ? (k === 1 ? " The row above it was skipped." : ` The ${k} rows above it were skipped.`) : "";
  if (!t.named) return `Row ${n} is read as a row of your list, so it gets a label too. The columns are called Column 1, Column 2 and so on.${above}`;
  return k ? `Column names taken from row ${n}.${above}` : "";
}

/** One tab of a book = { tabs: [names], grids, tab } as a table. The table carries the book, so the screen can switch
 * tab or flip "First row is column names" without reading the file again. */
export function pickTable(book, { tab = book.tab, header, at } = {}) {
  return Object.assign(toTable(book.grids[tab], { header, at }), { book: { ...book, tab } });
}

export const readText = (text) => pickTable({ tabs: [""], grids: [parseDelimited(text)], tab: 0 });

// ---- XLSX ----
const td = new TextDecoder();
const XML_ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
export const unxml = (s) => String(s).replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) => e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : XML_ENT[e.toLowerCase()]);

async function inflateRaw(bytes) {
  const ds = new DecompressionStream("deflate-raw");
  const out = new Response(new Blob([bytes]).stream().pipeThrough(ds));
  return new Uint8Array(await out.arrayBuffer());
}

/** All files of a ZIP (stored or deflated) as a Map name -> bytes. */
export async function unzip(buf) {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let e = buf.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error("not a zip");
  const count = v.getUint16(e + 10, true); let p = v.getUint32(e + 16, true);
  const files = new Map();
  for (let i = 0; i < count; i++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error("bad zip");
    const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true);
    const nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
    const name = td.decode(buf.subarray(p + 46, p + 46 + nl));
    const ln = v.getUint16(off + 26, true), lx = v.getUint16(off + 28, true);
    const data = buf.subarray(off + 30 + ln + lx, off + 30 + ln + lx + csize);
    if (method === 0) files.set(name, data);
    else if (method === 8) files.set(name, await inflateRaw(data));
    p += 46 + nl + xl + cl;
  }
  return files;
}

const colIndex = (ref) => { let n = 0; for (const ch of ref.replace(/\d+$/, "")) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
const texts = (xml) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => unxml(m[1])).join("");

/** Per cell style, from styles.xml: pad is the width of a zero-padding format ("00000"), date is 1 for a date format
 * (built-in ids 14 to 22 and 45 to 47, or a custom code with d, m, y, h or s outside quotes and brackets), 2 when it
 * also shows a time. */
function cellStyles(stylesXml) {
  if (!stylesXml) return [];
  const fmts = new Map([...stylesXml.matchAll(/<numFmt\s[^>]*numFmtId="(\d+)"[^>]*formatCode="([^"]*)"/g)].map((m) => [m[1], unxml(m[2])]));
  const xfs = (stylesXml.match(/<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/) || [])[1] || "";
  return [...xfs.matchAll(/<xf\s([^>]*?)\/?>/g)].map((m) => {
    const id = (m[1].match(/numFmtId="(\d+)"/) || [])[1], n = Number(id), code = fmts.get(id) || "";
    const bare = code.replace(/"[^"]*"|\[[^\]]*\]|\\.|general/gi, "");
    const date = (n >= 14 && n <= 17) || /[dmy]/i.test(bare) ? (n === 22 || /h/i.test(bare) ? 2 : 1) : (n >= 18 && n <= 22) || (n >= 45 && n <= 47) || /[hs]/i.test(bare) ? 2 : 0;
    return { pad: /^0+$/.test(code) ? code.length : 0, date };
  });
}

/** An Excel date serial as text: 45800 is 2025-05-23, 45800.5 with a time format 2025-05-23 12:00, 0.25 is 06:00. */
export function dateText(v, clock) {
  const iso = new Date(Math.round((v - 25569) * 864e5)).toISOString(), t = iso.slice(11, 16);
  return v < 1 ? t : iso.slice(0, 10) + (clock && v % 1 ? " " + t : "");
}

function sheetGrid(xml, shared, styles, epoch) {
  const grid = [];
  for (const rm of xml.matchAll(/<row\s([^>]*)>([\s\S]*?)<\/row>|<row\s([^>]*)\/>/g)) {
    const r = Number(((rm[1] || rm[3]).match(/\br="(\d+)"/) || [])[1]) - 1;
    const row = (grid[r] = []);
    for (const cm of (rm[2] || "").matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1], inner = cm[2] || "";
      const ref = (attrs.match(/\br="([A-Z]+\d+)"/) || [])[1]; if (!ref) continue;
      const t = (attrs.match(/\bt="(\w+)"/) || [])[1], st = styles[Number((attrs.match(/\bs="(\d+)"/) || [])[1] || 0)];
      const v = unxml((inner.match(/<v>([\s\S]*?)<\/v>/) || [])[1] ?? "");
      let val = "";
      if (t === "s") val = shared[Number(v)] ?? "";
      else if (t === "inlineStr") val = texts(inner);
      else if (t === "b") val = v === "1" ? "TRUE" : "FALSE";
      else {
        val = v;
        if (!t && st?.pad && /^\d+$/.test(v)) val = v.padStart(st.pad, "0");
        else if ((!t || t === "n") && st?.date && /^\d+(\.\d+)?$/.test(v) && v < 2958466) val = dateText(Number(v) + epoch, st.date > 1);
      }
      row[colIndex(ref)] = val;
    }
  }
  for (let i = 0; i < grid.length; i++) grid[i] ??= [];
  return grid;
}

/** An XLSX as a table. Every tab is read and the one with the most filled rows is the table (table.book has the tab
 * names and the other tabs for pickTable). Text cells as written (zeros kept), numbers as Excel stores them, numbers
 * shown with a zero-padding format ("00000") padded the same way, date cells as YYYY-MM-DD. */
export async function readXlsx(bytes) {
  const files = await unzip(bytes);
  const get = (n) => (files.has(n) ? td.decode(files.get(n)) : "");
  const wb = get("xl/workbook.xml");
  const attr = (tag, name) => unxml((tag.match(new RegExp(`\\s${name}="([^"]*)"`)) || [])[1] ?? "");
  const targets = new Map([...get("xl/_rels/workbook.xml.rels").matchAll(/<Relationship\s[^>]*>/g)].map((m) => [attr(m[0], "Id"), attr(m[0], "Target")]));
  let sheets = [...wb.matchAll(/<sheet\s[^>]*>/g)].map((m) => {
    const t = targets.get(attr(m[0], "r:id")) || "";
    return { name: attr(m[0], "name"), off: !!attr(m[0], "state"), file: t.startsWith("/") ? t.slice(1) : "xl/" + t.replace(/^\.\//, "") };
  }).filter((x) => files.has(x.file));
  if (!sheets.length) sheets = [...files.keys()].filter((n) => /^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort().slice(0, 1).map((file) => ({ name: "", file }));
  if (!sheets.length) throw new Error("no sheet");
  const shared = [...get("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1]));
  const styles = cellStyles(get("xl/styles.xml")), epoch = /date1904="(1|true)"/.test(wb) ? 1462 : 0;
  const grids = sheets.map((x) => sheetGrid(get(x.file), shared, styles, epoch));
  const counts = grids.map((g, i) => (sheets[i].off ? -1 : g.filter(filled).length)); // a hidden tab is listed but never opens first
  return pickTable({ tabs: sheets.map((x) => x.name), grids, tab: counts.indexOf(Math.max(...counts)) });
}

/** Bytes of a dropped file to a table: XLSX by its first bytes, else text (UTF-8, or Windows-1252 when not UTF-8). */
export async function readFile(bytes, name = "") {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return readXlsx(bytes);
  if (/\.xls$/i.test(name) || (bytes[0] === 0xd0 && bytes[1] === 0xcf)) throw new Error("old-xls");
  let text;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { text = new TextDecoder("windows-1252").decode(bytes); }
  return readText(text);
}
