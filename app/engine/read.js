
export function detectDelimiter(text) {
  const head = String(text).split(/\r?\n/).filter((l) => l.trim()).slice(0, 5).join("\n");
  const count = (ch) => head.split(ch).length - 1;
  const tab = count("\t"), semi = count(";"), comma = count(",");
  if (tab && tab >= comma / 2) return "\t";
  if (semi > comma) return ";";
  return ",";
}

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

export function headerRow(grid) {
  for (let h = 0; h < grid.length; h++) {
    const n = filled(grid[h]);
    if (n > 1 || (n === 1 && !grid.slice(h + 1, h + 21).some((r) => filled(r) > 1))) return h;
  }
  return -1;
}

export function looksLikeData(grid, h) {
  const below = grid.slice(h + 1, h + 21).filter(filled);
  return (grid[h] || []).some((c, i) => { const k = kind(c); return k && below.every((r) => !full(r[i]) || kind(r[i]) === k) && (!below.length || below.some((r) => full(r[i]))); });
}

export function toTable(grid, { header, at } = {}) {
  let h = at == null ? headerRow(grid) : Math.min(at, grid.length - 1);
  while (h >= 0 && h < grid.length - 1 && !filled(grid[h])) h++;
  if (h < 0) return { head: [], rows: [], firstRow: 2, named: true, skipped: 0 };
  const named = header ?? !looksLikeData(grid, h), from = h + (named ? 1 : 0);
  let lead = 0; while (grid.slice(h).some((r) => r.length > lead) && grid.slice(h).every((r) => !full(r[lead]))) lead++;
  if (lead) grid = grid.map((r) => r.slice(lead));
  const width = Math.max(...grid.slice(h).map((r) => { let i = r.length; while (i && !full(r[i - 1])) i--; return i; }));
  const seen = new Map();
  const head = Array.from({ length: width }, (_, i) => {
    const n = (named && String(grid[h][i] ?? "").trim()) || `Column ${i + 1}`;
    const k = n.toLowerCase(); const c = (seen.get(k) || 0) + 1; seen.set(k, c);
    return c > 1 ? `${n} (${c})` : n;
  });
  const rows = grid.slice(from).map((r) => Array.from({ length: width }, (_, i) => String(r[i] ?? "")));
  while (rows.length && !filled(rows[rows.length - 1])) rows.pop();
  return { head, rows, firstRow: from + 1, named, skipped: h };
}

export function headNote(t) {
  const n = t.firstRow - (t.named ? 1 : 0), k = t.skipped;
  const above = k ? (k === 1 ? " The row above it was skipped." : ` The ${k} rows above it were skipped.`) : "";
  if (!t.named) return `Row ${n} is read as a row of your list, so it gets a label too. The columns are called Column 1, Column 2 and so on.${above}`;
  return k ? `Column names taken from row ${n}.${above}` : "";
}

export function pickTable(book, { tab = book.tab, header, at } = {}) {
  return Object.assign(toTable(book.grids[tab], { header, at }), { book: { ...book, tab } });
}

export const readText = (text) => pickTable({ tabs: [""], grids: [parseDelimited(text)], tab: 0 });

const td = new TextDecoder();
const XML_ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
export const unxml = (s) => String(s).replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) => e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : XML_ENT[e.toLowerCase()]);

async function inflateRaw(bytes) {
  const ds = new DecompressionStream("deflate-raw");
  const out = new Response(new Blob([bytes]).stream().pipeThrough(ds));
  return new Uint8Array(await out.arrayBuffer());
}

export async function unzip(buf, keep = () => true) {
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
    p += 46 + nl + xl + cl;
    if (!keep(name)) continue;
    if (method === 0) files.set(name, data);
    else if (method === 8) files.set(name, await inflateRaw(data));
  }
  return files;
}

const colIndex = (ref) => { let n = 0; for (const ch of ref.replace(/\d+$/, "")) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
const texts = (xml) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => unxml(m[1])).join("");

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

export async function readXlsx(bytes) {
  const files = await unzip(bytes, (n) => /^xl\/.+\.(xml|rels|bin)$/.test(n));
  if (!files.size) throw new Error("not-a-list");
  if (files.has("xl/workbook.bin")) throw new Error("xlsb");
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
  const counts = grids.map((g, i) => (sheets[i].off ? -1 : g.filter(filled).length));
  return pickTable({ tabs: sheets.map((x) => x.name), grids, tab: counts.indexOf(Math.max(...counts)) });
}

const OTHER_TEXT = /^\s*(%PDF-|%!PS|\{\\rtf|GIF8[79]a|<(\?xml|!doctype|!--|html|head|body|table|svg|meta|style|script|div|plist)\b|\{\s*["}]|\[\s*[[{"\]]|BEGIN:V(CARD|CALENDAR))/i;

function fileText(bytes) {
  const utf16 = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : "";
  if (utf16) return new TextDecoder(utf16).decode(bytes);
  if (bytes.subarray(0, 8000).includes(0)) throw new Error("not-a-list");
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return new TextDecoder("windows-1252").decode(bytes); }
}

export async function readFile(bytes, name = "") {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return readXlsx(bytes);
  const ole = [0xd0, 0xcf, 0x11, 0xe0].every((b, i) => bytes[i] === b);
  if (/\.xls$/i.test(name) || (ole && !name)) throw new Error("old-xls");
  if (ole) throw new Error(/\.xl[st][xmb]$/i.test(name) ? "locked" : "not-a-list");
  const text = fileText(bytes);
  if (OTHER_TEXT.test(text)) throw new Error("not-a-list");
  return readText(text.replace(/\x1a\s*$/, ""));
}
