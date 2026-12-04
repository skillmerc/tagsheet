// The row checker: before any label is made, each row is read the way the code will be, and anything that would print
// a bad label is said in plain words with the row number from the buyer's own file.
import { payloadFor, isLink } from "./payload.js";
import { fitsSize } from "./qr.js";

export const WORDS = {
  empty: (n, what) => `Row ${n}: no ${what} in this row, so it gets no label.`,
  duplicate: (n, first) => `Row ${n}: the same code as row ${first}. Two labels would scan the same.`,
  tooLong: (n, what, mm) => `Row ${n}: this ${what} is too long for a ${mm} mm code. Make the code bigger or the ${what} shorter.`,
  notLink: (n) => `Row ${n}: this is not a link. A link starts with https:// and has no spaces.`,
  missing: (names) => `No column called ${names.map((x) => `"${x}"`).join(", ")}. Pick a column or fix the pattern.`,
};
const WHAT = { link: "link", text: "text", wifi: "network name", vcard: "name", email: "email address", phone: "phone number" };

/** Check every row. Returns { rows: [{ index, row (file row number), data, ok, problems: [{ kind, text }] }], counts,
 * missing }. sizeMm is the printed code width; ecc the error correction level. */
export function checkRows(table, spec, { sizeMm = 20, ecc = "M" } = {}) {
  const { head, rows, firstRow = 2 } = table, seen = new Map(), out = [];
  const what = WHAT[spec.type] || "text"; let missing = [];
  const fitCache = new Map();
  rows.forEach((r, i) => {
    const n = firstRow + i, p = payloadFor(spec, head, r), problems = [], notes = [];
    if (p.missing.length) missing = p.missing;
    if (!p.main.trim()) problems.push({ kind: "empty", text: WORDS.empty(n, what) });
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
  const counts = { total: out.length, ok: out.filter((x) => x.ok).length };
  counts.problems = counts.total - counts.ok;
  return { rows: out, counts, missing: missing.length ? WORDS.missing(missing) : "" };
}
