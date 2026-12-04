// Rows in: CSV, TSV or pasted rows (text) and XLSX (bytes). Every cell stays text exactly as written, so a SKU like
// 00123 keeps its zeros. The first row with anything in it is the header row. Runs the same in the browser and in Node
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

/** A grid to { head, rows, firstRow }: head names (blank or repeated names made unique), rows as arrays of text.
 * firstRow is the spreadsheet row number of rows[0], so messages can say "Row 14" the way the buyer's file does. */
export function toTable(grid) {
  let h = 0; while (h < grid.length && !grid[h].some((c) => String(c ?? "").trim())) h++;
  if (h >= grid.length) return { head: [], rows: [], firstRow: 2 };
  const width = Math.max(...grid.slice(h).map((r) => r.length));
  const seen = new Map();
  const head = Array.from({ length: width }, (_, i) => {
    let n = String(grid[h][i] ?? "").trim() || `Column ${i + 1}`;
    const k = n.toLowerCase(); const c = (seen.get(k) || 0) + 1; seen.set(k, c);
    return c > 1 ? `${n} ${c}` : n;
  });
  let rows = grid.slice(h + 1).map((r) => Array.from({ length: width }, (_, i) => String(r[i] ?? "")));
  while (rows.length && rows[rows.length - 1].every((c) => !c.trim())) rows.pop(); // trailing blank lines are not rows
  return { head, rows, firstRow: h + 2 };
}

export const readText = (text) => toTable(parseDelimited(text));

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

/** Number formats that pad with zeros (custom "00000"): style index -> width. */
function zeroPadStyles(stylesXml) {
  if (!stylesXml) return [];
  const fmts = new Map([...stylesXml.matchAll(/<numFmt\s[^>]*numFmtId="(\d+)"[^>]*formatCode="([^"]*)"/g)].map((m) => [m[1], unxml(m[2])]));
  const xfs = (stylesXml.match(/<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/) || [])[1] || "";
  return [...xfs.matchAll(/<xf\s([^>]*?)\/?>/g)].map((m) => {
    const id = (m[1].match(/numFmtId="(\d+)"/) || [])[1]; const code = fmts.get(id) || "";
    return /^0+$/.test(code) ? code.length : 0;
  });
}

/** The first worksheet of an XLSX as a table. Text cells as written (zeros kept), numbers as Excel stores them,
 * numbers shown with a zero-padding format ("00000") padded the same way. */
export async function readXlsx(bytes) {
  const files = await unzip(bytes);
  const get = (n) => (files.has(n) ? td.decode(files.get(n)) : "");
  const wb = get("xl/workbook.xml"), rels = get("xl/_rels/workbook.xml.rels");
  const firstSheet = (wb.match(/<sheet\s[^>]*r:id="([^"]+)"/) || [])[1];
  let target = firstSheet && (rels.match(new RegExp(`<Relationship[^>]*Id="${firstSheet}"[^>]*Target="([^"]+)"`)) || rels.match(new RegExp(`<Relationship[^>]*Target="([^"]+)"[^>]*Id="${firstSheet}"`)) || [])[1];
  if (target) target = target.startsWith("/") ? target.slice(1) : "xl/" + target.replace(/^\.\//, "");
  if (!target || !files.has(target)) target = [...files.keys()].filter((n) => /^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort()[0];
  if (!target) throw new Error("no sheet");
  const shared = [...get("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1]));
  const pads = zeroPadStyles(get("xl/styles.xml"));
  const grid = [];
  for (const rm of get(target).matchAll(/<row\s([^>]*)>([\s\S]*?)<\/row>|<row\s([^>]*)\/>/g)) {
    const r = Number(((rm[1] || rm[3]).match(/\br="(\d+)"/) || [])[1]) - 1;
    const row = (grid[r] = []);
    for (const cm of (rm[2] || "").matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1], inner = cm[2] || "";
      const ref = (attrs.match(/\br="([A-Z]+\d+)"/) || [])[1]; if (!ref) continue;
      const t = (attrs.match(/\bt="(\w+)"/) || [])[1], s = Number((attrs.match(/\bs="(\d+)"/) || [])[1] || 0);
      const v = unxml((inner.match(/<v>([\s\S]*?)<\/v>/) || [])[1] ?? "");
      let val = "";
      if (t === "s") val = shared[Number(v)] ?? "";
      else if (t === "inlineStr") val = texts(inner);
      else if (t === "b") val = v === "1" ? "TRUE" : "FALSE";
      else { val = v; if (!t && pads[s] && /^\d+$/.test(v)) val = v.padStart(pads[s], "0"); }
      row[colIndex(ref)] = val;
    }
  }
  for (let i = 0; i < grid.length; i++) grid[i] ??= [];
  return toTable(grid);
}

/** Bytes of a dropped file to a table: XLSX by its first bytes, else text (UTF-8, or Windows-1252 when not UTF-8). */
export async function readFile(bytes, name = "") {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return readXlsx(bytes);
  if (/\.xls$/i.test(name) || (bytes[0] === 0xd0 && bytes[1] === 0xcf)) throw new Error("old-xls");
  let text;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { text = new TextDecoder("windows-1252").decode(bytes); }
  return readText(text);
}
