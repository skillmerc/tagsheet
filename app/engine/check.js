// The row checker: before any label is made, each row is read the way the code will be, and anything that would print
// a bad label is said in plain words with the row number from the buyer's own file.
import { payloadFor, isLink, FIELDS } from "./payload.js";
import { fitsSize } from "./qr.js";

export const WORDS = {
  empty: (n, what) => `Row ${n}: no ${what} in this row, so it gets no label.`,
  emptyCol: (n, col) => `Row ${n}: ${/^Column \d+$/.test(col) ? col : `the "${col}" column`} is empty, so it gets no label.`,
  blank: (n) => `${n} blank row${n === 1 ? "" : "s"} skipped.`,
  summary: ({ total, ok }) => `${ok} of ${total} rows ready for a label.` + (total > ok ? ` ${total - ok} need${total - ok === 1 ? "s" : ""} a look.` : " Every row checked."),
  duplicate: (n, first) => `Row ${n}: the same code as row ${first}. Two labels would scan the same.`,
  tooLong: (n, what, mm) => `Row ${n}: this ${what} is too long for a ${mm} mm code. Make the code bigger or the ${what} shorter.`,
  notLink: (n) => `Row ${n}: this is not a link. A link starts with https:// and has no spaces.`,
  missing: (names) => `No column called ${names.map((x) => `"${x}"`).join(", ")}. Pick a column or fix the pattern.`,
};
const WHAT = { link: "link", text: "text", wifi: "network name", vcard: "name", email: "email address", phone: "phone number" };

/** Check every row. Returns { rows: [{ index, row (file row number), data, ok, problems: [{ kind, text }] }], counts,
 * missing }. A fully blank row is skipped: it is in counts.blank, not in rows and not in counts.total. sizeMm is the printed code width; ecc the error correction level. */
export function checkRows(table, spec, { sizeMm = 20, ecc = "M" } = {}) {
  const { head, rows, firstRow = 2 } = table, seen = new Map(), out = [];
  const what = WHAT[spec.type] || "text"; let missing = [];
  const fitCache = new Map();
  // the column the code is taken from, by its real name, so an empty cell can be named ("the SKU column is empty")
  const src = String(spec.fields?.[(FIELDS[spec.type] || FIELDS.link)[0]] ?? "");
  const names = (src.includes("{") ? [...src.matchAll(/\{([^{}]+)\}/g)].map((m) => m[1]) : [src]).map((x) => x.trim().toLowerCase());
  const col = head.find((h) => names.includes(h.trim().toLowerCase()));
  let blank = 0;
  rows.forEach((r, i) => {
    if (r.every((c) => !String(c ?? "").trim())) { blank++; return; }
    const n = firstRow + i, p = payloadFor(spec, head, r), problems = [], notes = [];
    if (p.missing.length) missing = p.missing;
    if (!p.main.trim()) problems.push({ kind: "empty", text: col ? WORDS.emptyCol(n, col) : WORDS.empty(n, what) });
    else {
      if (spec.type === "link" && !isLink(p.data)) problems.push({ kind: "notLink", text: WORDS.notLink(n) });
      const k = p.data;
      // Wi-Fi cards for one network are often printed several times (one per table), so a repeat there is a note, not a stop.
      if (seen.has(k)) (spec.type === "wifi" ? notes : problems).push({ kind: "duplicate", text: WORDS.duplicate(n, seen.get(k)) }); else seen.set(k, n);
      const len = new TextEncoder().encode(p.data).length;
      let fit = fitCache.get(len); // same byte length, same version in byte mode
      if (!fit) { fit = fitsSize(p.data, sizeMm, ecc); fitCache.set(len, fit); }
      if (!fit.ok) problems.push({ kind: "tooLong", text: WORDS.tooLong(n, what, sizeMm) });
    }
    out.push({ index: i, row: n, data: p.data, ok: !problems.length, problems, notes });
  });
  const counts = { total: out.length, ok: out.filter((x) => x.ok).length, blank };
  counts.problems = counts.total - counts.ok;
  return { rows: out, counts, missing: missing.length ? WORDS.missing(missing) : "" };
}
